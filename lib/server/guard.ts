import type { ErrorCode } from "@/lib/contract";

export interface ScanGuardFailure { code: ErrorCode; status: number }

const MAX_SCAN_REQUEST_BYTES = 3 * 1024 * 1024 + 64 * 1024;
const SCAN_WINDOW_MS = 60 * 60 * 1000;
const SCANS_PER_WINDOW = 10;

const scanBuckets = new Map<string, number[]>();

export function checkScanRequest(request: Request): ScanGuardFailure | null {
  if (process.env.SCAN_ENABLED?.trim().toLowerCase() === "false") {
    return { code: "disabled", status: 503 };
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data(?:\s*;|$)/i.test(contentType)) {
    return { code: "bad_image", status: 400 };
  }
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && /^\d+$/.test(contentLength) && Number(contentLength) > MAX_SCAN_REQUEST_BYTES) {
    return { code: "bad_image", status: 413 };
  }
  return null;
}

export function consumeScanSlot(request: Request, now = Date.now()): boolean {
  const cutoff = now - SCAN_WINDOW_MS;
  for (const [key, timestamps] of scanBuckets) {
    const active = timestamps.filter((timestamp) => timestamp > cutoff);
    if (active.length === 0) scanBuckets.delete(key);
    else scanBuckets.set(key, active);
  }

  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwardedFor || request.headers.get("x-real-ip")?.trim() || "unknown";
  const timestamps = scanBuckets.get(ip) ?? [];
  if (timestamps.length >= SCANS_PER_WINDOW) return false;
  timestamps.push(now);
  scanBuckets.set(ip, timestamps);
  return true;
}

export async function readScanFormData(request: Request): Promise<{ form: FormData } | { failure: ScanGuardFailure }> {
  if (!request.body) return { failure: { code: "bad_image", status: 400 } };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      totalBytes += part.value.byteLength;
      if (totalBytes > MAX_SCAN_REQUEST_BYTES) {
        await reader.cancel();
        return { failure: { code: "bad_image", status: 413 } };
      }
      chunks.push(part.value);
    }
  } catch {
    return { failure: { code: "bad_image", status: 400 } };
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  try {
    const buffered = new Request(request.url, { method: "POST", headers, body: bytes });
    return { form: await buffered.formData() };
  } catch {
    return { failure: { code: "bad_image", status: 400 } };
  }
}
