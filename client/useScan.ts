// Lane: G — Scan workflow state machine (2.5s polling, 90s timeout, single parse fallback) and React hook.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ErrorCode,
  Report,
  ScanStatusResponse,
  ScanSubmitResponse,
} from "@/lib/contract";
import { ApiError, getScanStatus, submitScan } from "@/client/api";
import { fetchSampleBillBlob, processBillImage } from "@/client/image";

export const POLL_INTERVAL_MS = 2500;
export const SCAN_TIMEOUT_MS = 90_000;

export type ScanMode = "extract" | "parse";

export type ScanState =
  | { status: "idle" }
  | { status: "preparing"; isSample: boolean }
  | {
      status: "submitting";
      mode: ScanMode;
      previewUrl: string;
      isSample: boolean;
      elapsedMs: number;
    }
  | {
      status: "polling";
      mode: ScanMode;
      previewUrl: string;
      isSample: boolean;
      elapsedMs: number;
    }
  | {
      status: "done";
      mode: ScanMode;
      report: Report;
      previewUrl: string;
      isSample: boolean;
    }
  | {
      status: "error";
      code: ErrorCode;
      previewUrl: string | null;
      isSample: boolean;
    };

export interface ScanWorkflowDeps {
  submitScan: (
    image: Blob,
    mode: ScanMode,
    idempotencyKey: string,
    signal?: AbortSignal,
  ) => Promise<ScanSubmitResponse>;
  getScanStatus: (
    jobId: string,
    mode: ScanMode,
    signal?: AbortSignal,
  ) => Promise<ScanStatusResponse>;
  createIdempotencyKey: () => string;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  now: () => number;
  pollIntervalMs?: number;
  timeoutMs?: number;
}

export function createUuid(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

const DEFAULT_DEPS: ScanWorkflowDeps = {
  submitScan,
  getScanStatus,
  createIdempotencyKey: createUuid,
  sleep: abortableSleep,
  now: () => Date.now(),
  pollIntervalMs: POLL_INTERVAL_MS,
  timeoutMs: SCAN_TIMEOUT_MS,
};

function toErrorCode(error: unknown): ErrorCode {
  if (error instanceof ApiError) return error.code;
  return "upstream";
}

function isAbort(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  return error instanceof DOMException && error.name === "AbortError";
}

export async function runScanWorkflow(
  params: {
    imageBlob: Blob;
    previewUrl: string;
    isSample: boolean;
    signal?: AbortSignal;
    onState: (state: ScanState) => void;
  },
  deps: ScanWorkflowDeps = DEFAULT_DEPS,
): Promise<void> {
  const { imageBlob, previewUrl, isSample, signal, onState } = params;
  const pollIntervalMs = deps.pollIntervalMs ?? POLL_INTERVAL_MS;
  const timeoutMs = deps.timeoutMs ?? SCAN_TIMEOUT_MS;
  const startedAt = deps.now();

  let mode: ScanMode = "extract";
  let hasRetriedParse = false;

  try {
    onState({
      status: "submitting",
      mode,
      previewUrl,
      isSample,
      elapsedMs: 0,
    });

    let submission = await deps.submitScan(
      imageBlob,
      mode,
      deps.createIdempotencyKey(),
      signal,
    );
    if (signal?.aborted) return;

    mode = submission.mode;
    onState({
      status: "polling",
      mode,
      previewUrl,
      isSample,
      elapsedMs: deps.now() - startedAt,
    });

    while (true) {
      const elapsedBeforeWait = deps.now() - startedAt;
      const remaining = timeoutMs - elapsedBeforeWait;
      if (remaining <= 0) {
        onState({ status: "error", code: "timeout", previewUrl, isSample });
        return;
      }

      await deps.sleep(Math.min(pollIntervalMs, remaining), signal);
      if (signal?.aborted) return;

      const elapsedAfterWait = deps.now() - startedAt;
      if (elapsedAfterWait >= timeoutMs) {
        onState({ status: "error", code: "timeout", previewUrl, isSample });
        return;
      }

      onState({
        status: "polling",
        mode,
        previewUrl,
        isSample,
        elapsedMs: elapsedAfterWait,
      });

      const poll = await deps.getScanStatus(submission.jobId, mode, signal);
      if (signal?.aborted) return;

      if (poll.state === "done") {
        onState({
          status: "done",
          mode,
          report: poll.report,
          previewUrl,
          isSample,
        });
        return;
      }

      if (poll.state === "failed") {
        onState({ status: "error", code: poll.code, previewUrl, isSample });
        return;
      }

      if (poll.state === "extract_failed") {
        if (hasRetriedParse) {
          onState({ status: "error", code: "upstream", previewUrl, isSample });
          return;
        }
        hasRetriedParse = true;
        mode = "parse";
        onState({
          status: "submitting",
          mode,
          previewUrl,
          isSample,
          elapsedMs: deps.now() - startedAt,
        });

        submission = await deps.submitScan(
          imageBlob,
          mode,
          deps.createIdempotencyKey(),
          signal,
        );
        if (signal?.aborted) return;

        mode = submission.mode;
        onState({
          status: "polling",
          mode,
          previewUrl,
          isSample,
          elapsedMs: deps.now() - startedAt,
        });
      }
    }
  } catch (error) {
    if (isAbort(error, signal)) return;
    onState({
      status: "error",
      code: toErrorCode(error),
      previewUrl,
      isSample,
    });
  }
}

export function useScan() {
  const [state, setState] = useState<ScanState>({ status: "idle" });
  const abortRef = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const revokePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const cancelInFlight = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelInFlight();
      revokePreview();
    };
  }, [cancelInFlight, revokePreview]);

  const startBlobScan = useCallback(
    async (sourceBlob: Blob, isSample: boolean) => {
      cancelInFlight();
      revokePreview();

      const controller = new AbortController();
      abortRef.current = controller;

      setState({ status: "preparing", isSample });

      try {
        const processed = await processBillImage(sourceBlob);
        if (controller.signal.aborted) {
          URL.revokeObjectURL(processed.previewUrl);
          return;
        }
        previewUrlRef.current = processed.previewUrl;

        await runScanWorkflow({
          imageBlob: processed.blob,
          previewUrl: processed.previewUrl,
          isSample,
          signal: controller.signal,
          onState: (next) => {
            if (!controller.signal.aborted) {
              setState(next);
            }
          },
        });
      } catch (error) {
        if (isAbort(error, controller.signal)) return;
        setState({
          status: "error",
          code: toErrorCode(error),
          previewUrl: previewUrlRef.current,
          isSample,
        });
      }
    },
    [cancelInFlight, revokePreview],
  );

  const startFileScan = useCallback(
    async (file: File) => {
      await startBlobScan(file, false);
    },
    [startBlobScan],
  );

  const startSampleScan = useCallback(async () => {
    cancelInFlight();
    revokePreview();

    const controller = new AbortController();
    abortRef.current = controller;
    setState({ status: "preparing", isSample: true });

    try {
      const sampleBlob = await fetchSampleBillBlob(controller.signal);
      if (controller.signal.aborted) return;

      const processed = await processBillImage(sampleBlob);
      if (controller.signal.aborted) {
        URL.revokeObjectURL(processed.previewUrl);
        return;
      }
      previewUrlRef.current = processed.previewUrl;

      await runScanWorkflow({
        imageBlob: processed.blob,
        previewUrl: processed.previewUrl,
        isSample: true,
        signal: controller.signal,
        onState: (next) => {
          if (!controller.signal.aborted) {
            setState(next);
          }
        },
      });
    } catch (error) {
      if (isAbort(error, controller.signal)) return;
      setState({
        status: "error",
        code: toErrorCode(error),
        previewUrl: previewUrlRef.current,
        isSample: true,
      });
    }
  }, [cancelInFlight, revokePreview]);

  const reset = useCallback(() => {
    cancelInFlight();
    revokePreview();
    setState({ status: "idle" });
  }, [cancelInFlight, revokePreview]);

  return {
    state,
    startFileScan,
    startSampleScan,
    reset,
  };
}
