// Lane: G — Unit tests for useScan polling, 90s timeout, parse fallback, UUID idempotency keys, and error states.
import { describe, expect, it, vi } from "vitest";
import cleanFixture from "@/fixtures/report.clean.json";
import findingsFixture from "@/fixtures/report.findings.json";
import type { Report, ScanStatusResponse, ScanSubmitResponse } from "@/lib/contract";
import { ApiError } from "@/client/api";
import {
  POLL_INTERVAL_MS,
  SCAN_TIMEOUT_MS,
  runScanWorkflow,
  type ScanMode,
  type ScanState,
  type ScanWorkflowDeps,
} from "@/client/useScan";

function createTestHarness(overrides: {
  submitResults?: Array<ScanSubmitResponse | Error>;
  pollResults?: Array<ScanStatusResponse | Error>;
}) {
  let clockMs = 0;
  let uuidCounter = 0;
  const states: ScanState[] = [];
  const submitCalls: Array<{ mode: ScanMode; key: string }> = [];
  const pollCalls: Array<{ jobId: string; mode: ScanMode; atMs: number }> = [];
  const sleepDurations: number[] = [];

  const submitQueue = [...(overrides.submitResults ?? [{ jobId: "job-1", mode: "extract" }])];
  const pollQueue = [...(overrides.pollResults ?? [])];

  const deps: ScanWorkflowDeps = {
    submitScan: vi.fn(async (_blob, mode, key) => {
      submitCalls.push({ mode, key });
      const next = submitQueue.shift();
      if (next instanceof Error) throw next;
      if (next) return next;
      return { jobId: `job-${submitCalls.length}`, mode };
    }),
    getScanStatus: vi.fn(async (jobId, mode): Promise<ScanStatusResponse> => {
      pollCalls.push({ jobId, mode, atMs: clockMs });
      const next = pollQueue.shift();
      if (next instanceof Error) throw next;
      return next ?? { state: "processing" };
    }),
    createIdempotencyKey: () => `00000000-0000-4000-8000-00000000000${++uuidCounter}`,
    sleep: async (ms, signal) => {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      sleepDurations.push(ms);
      clockMs += ms;
    },
    now: () => clockMs,
  };

  return {
    deps,
    states,
    submitCalls,
    pollCalls,
    sleepDurations,
    advanceClockTo: (ms: number) => {
      clockMs = ms;
    },
  };
}

describe("useScan workflow", () => {
  it("transitions from submitting to polling every 2.5s to done", async () => {
    const report = findingsFixture as Report;
    const h = createTestHarness({
      submitResults: [{ jobId: "job-extract", mode: "extract" }],
      pollResults: [
        { state: "processing" },
        { state: "done", report },
      ],
    });

    await runScanWorkflow(
      {
        imageBlob: new Blob(["jpeg"], { type: "image/jpeg" }),
        previewUrl: "blob:preview-1",
        isSample: false,
        onState: (s) => h.states.push(s),
      },
      h.deps,
    );

    expect(h.submitCalls).toEqual([
      { mode: "extract", key: "00000000-0000-4000-8000-000000000001" },
    ]);
    expect(h.sleepDurations).toEqual([POLL_INTERVAL_MS, POLL_INTERVAL_MS]);
    expect(h.pollCalls).toEqual([
      { jobId: "job-extract", mode: "extract", atMs: 2500 },
      { jobId: "job-extract", mode: "extract", atMs: 5000 },
    ]);
    expect(h.states.map((s) => s.status)).toEqual([
      "submitting",
      "polling",
      "polling",
      "polling",
      "done",
    ]);
    const finalState = h.states[h.states.length - 1];
    expect(finalState).toEqual({
      status: "done",
      mode: "extract",
      report,
      previewUrl: "blob:preview-1",
      isSample: false,
    });
  });

  it("resubmits once with mode=parse and a new Idempotency-Key on extract_failed", async () => {
    const report = cleanFixture as Report;
    const h = createTestHarness({
      submitResults: [
        { jobId: "job-extract", mode: "extract" },
        { jobId: "job-parse", mode: "parse" },
      ],
      pollResults: [
        { state: "extract_failed" },
        { state: "processing" },
        { state: "done", report },
      ],
    });

    await runScanWorkflow(
      {
        imageBlob: new Blob(["jpeg"], { type: "image/jpeg" }),
        previewUrl: "blob:preview-2",
        isSample: true,
        onState: (s) => h.states.push(s),
      },
      h.deps,
    );

    expect(h.submitCalls).toEqual([
      { mode: "extract", key: "00000000-0000-4000-8000-000000000001" },
      { mode: "parse", key: "00000000-0000-4000-8000-000000000002" },
    ]);
    expect(h.submitCalls[0].key).not.toBe(h.submitCalls[1].key);
    expect(h.pollCalls.map((c) => `${c.jobId}:${c.mode}`)).toEqual([
      "job-extract:extract",
      "job-parse:parse",
      "job-parse:parse",
    ]);
    expect(h.states[h.states.length - 1]).toEqual({
      status: "done",
      mode: "parse",
      report,
      previewUrl: "blob:preview-2",
      isSample: true,
    });
  });

  it("does not retry extract_failed more than once", async () => {
    const h = createTestHarness({
      submitResults: [
        { jobId: "job-extract", mode: "extract" },
        { jobId: "job-parse", mode: "parse" },
      ],
      pollResults: [
        { state: "extract_failed" },
        { state: "extract_failed" },
      ],
    });

    await runScanWorkflow(
      {
        imageBlob: new Blob(["jpeg"], { type: "image/jpeg" }),
        previewUrl: "blob:preview-3",
        isSample: false,
        onState: (s) => h.states.push(s),
      },
      h.deps,
    );

    expect(h.submitCalls).toHaveLength(2);
    expect(h.states[h.states.length - 1]).toEqual({
      status: "error",
      code: "upstream",
      previewUrl: "blob:preview-3",
      isSample: false,
    });
  });

  it("stops polling at 90s and emits timeout error", async () => {
    const h = createTestHarness({
      submitResults: [{ jobId: "job-slow", mode: "extract" }],
    });

    await runScanWorkflow(
      {
        imageBlob: new Blob(["jpeg"], { type: "image/jpeg" }),
        previewUrl: "blob:preview-4",
        isSample: false,
        onState: (s) => h.states.push(s),
      },
      h.deps,
    );

    const totalSlept = h.sleepDurations.reduce((a, b) => a + b, 0);
    expect(totalSlept).toBe(SCAN_TIMEOUT_MS);
    expect(h.states[h.states.length - 1]).toEqual({
      status: "error",
      code: "timeout",
      previewUrl: "blob:preview-4",
      isSample: false,
    });
  });

  it("surfaces backend failed state codes and API error codes", async () => {
    const h1 = createTestHarness({
      pollResults: [{ state: "failed", code: "not_a_bill" }],
    });

    await runScanWorkflow(
      {
        imageBlob: new Blob(["jpeg"], { type: "image/jpeg" }),
        previewUrl: "blob:preview-5",
        isSample: false,
        onState: (s) => h1.states.push(s),
      },
      h1.deps,
    );

    expect(h1.states[h1.states.length - 1]).toEqual({
      status: "error",
      code: "not_a_bill",
      previewUrl: "blob:preview-5",
      isSample: false,
    });

    const h2 = createTestHarness({
      submitResults: [new ApiError("credits", 402)],
    });

    await runScanWorkflow(
      {
        imageBlob: new Blob(["jpeg"], { type: "image/jpeg" }),
        previewUrl: "blob:preview-6",
        isSample: false,
        onState: (s) => h2.states.push(s),
      },
      h2.deps,
    );

    expect(h2.states[h2.states.length - 1]).toEqual({
      status: "error",
      code: "credits",
      previewUrl: "blob:preview-6",
      isSample: false,
    });
  });

  it("stops cleanly when aborted mid-scan", async () => {
    const controller = new AbortController();
    const h = createTestHarness({
      pollResults: [{ state: "processing" }, { state: "processing" }],
    });
    const origGetStatus = h.deps.getScanStatus;
    h.deps.getScanStatus = vi.fn(async (jobId, mode, signal) => {
      const res = await origGetStatus(jobId, mode, signal);
      controller.abort();
      return res;
    });

    await runScanWorkflow(
      {
        imageBlob: new Blob(["jpeg"], { type: "image/jpeg" }),
        previewUrl: "blob:preview-7",
        isSample: false,
        signal: controller.signal,
        onState: (s) => h.states.push(s),
      },
      h.deps,
    );

    expect(h.states.some((s) => s.status === "error")).toBe(false);
    expect(h.states[h.states.length - 1]?.status).toBe("polling");
  });
});
