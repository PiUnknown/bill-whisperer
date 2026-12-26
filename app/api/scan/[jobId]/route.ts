import type { ScanStatusResponse } from "@/lib/contract";
import { fallbackMarkdown } from "@/lib/bill/fallbackMarkdown";
import { NotABillError, normalise } from "@/lib/bill/normalise";
import { runChecks } from "@/lib/checks";
import { getDocAiResults, getDocAiStatus } from "@/lib/sarvam/docai";
import { SarvamHttpError, statusForError } from "@/lib/sarvam/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
): Promise<Response> {
  const { jobId } = await context.params;
  const mode = new URL(request.url).searchParams.get("mode");
  if (mode !== "extract" && mode !== "parse") {
    return Response.json({ state: "failed", code: "upstream" } satisfies ScanStatusResponse, { status: 400 });
  }

  try {
    const job = await getDocAiStatus(jobId);
    if (job.status === "pending" || job.status === "running") {
      return Response.json({ state: "processing" } satisfies ScanStatusResponse);
    }
    if (job.status === "failed" || job.status === "rejected") {
      return Response.json({ state: "extract_failed" } satisfies ScanStatusResponse);
    }
    if (job.status !== "completed" && job.status !== "partially_completed") {
      return Response.json({ state: "failed", code: "upstream" } satisfies ScanStatusResponse, { status: 502 });
    }

    const results = await getDocAiResults(jobId);
    const bill = mode === "extract" ? normalise(results) : fallbackMarkdown(results);
    return Response.json({ state: "done", report: runChecks(bill) } satisfies ScanStatusResponse);
  } catch (error) {
    if (error instanceof NotABillError) {
      return Response.json({ state: "failed", code: "not_a_bill" } satisfies ScanStatusResponse, { status: 422 });
    }
    if (error instanceof SarvamHttpError) {
      return Response.json({ state: "failed", code: error.code } satisfies ScanStatusResponse, { status: statusForError(error) });
    }
    return Response.json({ state: "failed", code: "upstream" } satisfies ScanStatusResponse, { status: 502 });
  }
}
