// Lane: G — Typed browser API wrappers for /api/scan, /api/script, and /api/ask.
import type {
  AskResponse,
  ErrorCode,
  Lang,
  ParsedBill,
  ScanStatusResponse,
  ScanSubmitResponse,
  ScriptResponse,
} from "@/lib/contract";

const ERROR_CODES: ReadonlySet<string> = new Set<ErrorCode>([
  "bad_image",
  "not_a_bill",
  "busy",
  "credits",
  "timeout",
  "upstream",
  "needs_confirmation",
  "disabled",
]);

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && ERROR_CODES.has(value);
}

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status?: number;

  constructor(code: ErrorCode, status?: number, message?: string) {
    super(message ?? code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

async function readJsonSafely(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function extractErrorCode(body: unknown, status: number): ErrorCode {
  if (
    body &&
    typeof body === "object" &&
    "code" in body &&
    isErrorCode((body as { code: unknown }).code)
  ) {
    return (body as { code: ErrorCode }).code;
  }
  if (status === 408 || status === 504) return "timeout";
  if (status === 429 || status === 503) return "busy";
  if (status === 400) return "bad_image";
  if (status === 402) return "credits";
  return "upstream";
}

function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  return error instanceof DOMException && error.name === "AbortError";
}

export async function submitScan(
  image: Blob,
  mode: "extract" | "parse",
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<ScanSubmitResponse> {
  const form = new FormData();
  form.append("image", image, "bill.jpg");
  form.append("mode", mode);

  let response: Response;
  try {
    response = await fetch("/api/scan", {
      method: "POST",
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
      body: form,
      signal,
    });
  } catch (error) {
    if (isAbortError(error, signal)) throw error;
    throw new ApiError("upstream", undefined, "Network failure submitting bill.");
  }

  const body = await readJsonSafely(response);
  if (!response.ok) {
    throw new ApiError(extractErrorCode(body, response.status), response.status);
  }

  if (
    !body ||
    typeof body !== "object" ||
    typeof (body as { jobId?: unknown }).jobId !== "string" ||
    ((body as { mode?: unknown }).mode !== "extract" &&
      (body as { mode?: unknown }).mode !== "parse")
  ) {
    throw new ApiError("upstream", response.status, "Invalid scan submission response.");
  }

  return body as ScanSubmitResponse;
}

export async function getScanStatus(
  jobId: string,
  mode: "extract" | "parse",
  signal?: AbortSignal,
): Promise<ScanStatusResponse> {
  const url = `/api/scan/${encodeURIComponent(jobId)}?mode=${encodeURIComponent(mode)}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      signal,
    });
  } catch (error) {
    if (isAbortError(error, signal)) throw error;
    throw new ApiError("upstream", undefined, "Network failure checking scan status.");
  }

  const body = await readJsonSafely(response);
  if (
    body &&
    typeof body === "object" &&
    (body as { state?: unknown }).state === "failed" &&
    isErrorCode((body as { code?: unknown }).code)
  ) {
    return {
      state: "failed",
      code: (body as { code: ErrorCode }).code,
    };
  }

  if (!response.ok) {
    throw new ApiError(extractErrorCode(body, response.status), response.status);
  }

  if (!body || typeof body !== "object" || !("state" in body)) {
    throw new ApiError("upstream", response.status, "Invalid scan status response.");
  }

  return body as ScanStatusResponse;
}

export async function requestScript(
  params: {
    bill: ParsedBill;
    findingId: string;
    language: Lang;
    confirmed: boolean;
  },
  signal?: AbortSignal,
): Promise<ScriptResponse> {
  let response: Response;
  try {
    response = await fetch("/api/script", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(params),
      signal,
    });
  } catch (error) {
    if (isAbortError(error, signal)) throw error;
    throw new ApiError("upstream", undefined, "Network failure requesting script.");
  }

  const body = await readJsonSafely(response);
  if (!response.ok) {
    throw new ApiError(extractErrorCode(body, response.status), response.status);
  }

  if (!body || typeof body !== "object" || typeof (body as { text?: unknown }).text !== "string") {
    throw new ApiError("upstream", response.status, "Invalid script response.");
  }

  return body as ScriptResponse;
}

export async function askQuestion(
  params: {
    audio: Blob;
    bill: ParsedBill;
    language: Lang;
  },
  signal?: AbortSignal,
): Promise<AskResponse> {
  const form = new FormData();
  const ext = params.audio.type.includes("mp4") ? "mp4" : "webm";
  form.append("audio", params.audio, `question.${ext}`);
  form.append("bill", JSON.stringify(params.bill));
  form.append("language", params.language);

  let response: Response;
  try {
    response = await fetch("/api/ask", {
      method: "POST",
      body: form,
      signal,
    });
  } catch (error) {
    if (isAbortError(error, signal)) throw error;
    throw new ApiError("upstream", undefined, "Network failure sending question.");
  }

  const body = await readJsonSafely(response);
  if (!response.ok) {
    throw new ApiError(extractErrorCode(body, response.status), response.status);
  }

  if (
    !body ||
    typeof body !== "object" ||
    typeof (body as { answer?: unknown }).answer !== "string"
  ) {
    throw new ApiError("upstream", response.status, "Invalid ask response.");
  }

  return body as AskResponse;
}

export function base64ToAudioUrl(base64: string): string | null {
  try {
    const clean = base64.replace(/^data:audio\/[^;]+;base64,/, "").trim();
    if (!clean) return null;
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const isWav =
      bytes.length >= 4 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46;
    const mime = isWav ? "audio/wav" : "audio/mpeg";
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  } catch {
    return null;
  }
}
