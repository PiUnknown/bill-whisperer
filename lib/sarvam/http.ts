import type { ErrorCode } from "@/lib/contract";

const SARVAM_BASE_URL = "https://api.sarvam.ai";

export class SarvamHttpError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number | null = null,
    readonly retryAfter: string | null = null,
    readonly networkFailure = false,
  ) {
    super("Sarvam request failed");
    this.name = "SarvamHttpError";
  }
}

function codeForStatus(status: number): ErrorCode {
  if (status === 402) return "credits";
  if (status === 408 || status === 504) return "timeout";
  if (status === 413) return "bad_image";
  if (status === 429 || status === 503) return "busy";
  return "upstream";
}

export function statusForError(error: SarvamHttpError): number {
  if (error.code === "credits") return 402;
  if (error.code === "busy") return error.status === 429 ? 429 : 503;
  if (error.code === "timeout") return 504;
  if (error.code === "bad_image") return 400;
  return 502;
}

export async function requestSarvamJson<T>(path: string, init: RequestInit, timeoutMs: number): Promise<T> {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) throw new SarvamHttpError("upstream");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init.headers);
  headers.set("api-subscription-key", apiKey);
  headers.set("accept", "application/json");

  try {
    const response = await fetch(`${SARVAM_BASE_URL}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new SarvamHttpError(codeForStatus(response.status), response.status, response.headers.get("retry-after"));
    }
    try {
      return await response.json() as T;
    } catch {
      if (controller.signal.aborted) throw new SarvamHttpError("timeout");
      throw new SarvamHttpError("upstream", 502);
    }
  } catch (error) {
    if (error instanceof SarvamHttpError) throw error;
    if (controller.signal.aborted) throw new SarvamHttpError("timeout");
    throw new SarvamHttpError("upstream", null, null, true);
  } finally {
    clearTimeout(timeout);
  }
}

function retryDelayMs(retryAfter: string | null): number {
  if (retryAfter === null) return 0;
  if (/^\d+$/.test(retryAfter.trim())) return Number(retryAfter.trim()) * 1000;
  const timestamp = Date.parse(retryAfter);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - Date.now()) : 0;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function submitSarvamJson<T>(
  path: string,
  init: RequestInit,
  idempotencyKey: string,
  timeoutMs: number,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Idempotency-Key", idempotencyKey);
  const request = { ...init, headers };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await requestSarvamJson<T>(path, request, timeoutMs);
    } catch (error) {
      if (!(error instanceof SarvamHttpError) || attempt > 0) throw error;
      const retryableStatus = error.status === 429 || error.status === 503;
      if (!retryableStatus && !error.networkFailure) throw error;
      await wait(retryDelayMs(error.retryAfter));
    }
  }
  throw new SarvamHttpError("upstream");
}
