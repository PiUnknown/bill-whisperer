import { extractionSchemaJson } from "@/lib/bill/schema";
import { requestSarvamJson, submitSarvamJson } from "./http";

export interface DocAiSubmission { job_id: string; status: string; run_id?: string }
export interface DocAiStatus { job_id: string; status: string }

const SUBMIT_TIMEOUT_MS = 20_000;
const STATUS_TIMEOUT_MS = 8_000;
const RESULTS_TIMEOUT_MS = 15_000;

export async function submitExtract(file: File, idempotencyKey: string): Promise<DocAiSubmission> {
  const form = new FormData();
  form.append("file", file, file.name || "bill.jpg");
  form.append("schema", extractionSchemaJson);
  form.append("model", "sarvam-vision-v1");
  form.append("mode", "basic");
  form.append("language", "en-IN");
  form.append("output_format", "json");

  const response = await submitSarvamJson<unknown>(
    "/doc-ai/v1/job/extract",
    { method: "POST", body: form },
    idempotencyKey,
    SUBMIT_TIMEOUT_MS,
  );
  if (typeof response !== "object" || response === null) throw new Error("Invalid DocAI submission response");
  const job = response as Record<string, unknown>;
  if (typeof job.job_id !== "string" || typeof job.status !== "string") {
    throw new Error("Invalid DocAI submission response");
  }
  return { job_id: job.job_id, status: job.status, ...(typeof job.run_id === "string" ? { run_id: job.run_id } : {}) };
}

export async function submitParse(file: File, idempotencyKey: string): Promise<DocAiSubmission> {
  const form = new FormData();
  form.append("file", file, file.name || "bill.jpg");
  form.append("model", "sarvam-vision-v1");
  form.append("content_type", "printed");
  form.append("language", "en-IN");
  form.append("output_format", "md");

  const response = await submitSarvamJson<unknown>(
    "/doc-ai/v1/job/parse",
    { method: "POST", body: form },
    idempotencyKey,
    SUBMIT_TIMEOUT_MS,
  );
  if (typeof response !== "object" || response === null) throw new Error("Invalid DocAI Parse submission response");
  const job = response as Record<string, unknown>;
  if (typeof job.job_id !== "string" || typeof job.status !== "string") {
    throw new Error("Invalid DocAI Parse submission response");
  }
  return { job_id: job.job_id, status: job.status, ...(typeof job.run_id === "string" ? { run_id: job.run_id } : {}) };
}

export async function getDocAiStatus(jobId: string): Promise<DocAiStatus> {
  const response = await requestSarvamJson<unknown>(
    `/doc-ai/v1/job/${encodeURIComponent(jobId)}/status`,
    { method: "GET" },
    STATUS_TIMEOUT_MS,
  );
  if (typeof response !== "object" || response === null) throw new Error("Invalid DocAI status response");
  const job = response as Record<string, unknown>;
  if (typeof job.job_id !== "string" || typeof job.status !== "string") {
    throw new Error("Invalid DocAI status response");
  }
  return { job_id: job.job_id, status: job.status };
}

export function getDocAiResults(jobId: string): Promise<unknown> {
  return requestSarvamJson(
    `/doc-ai/v1/job/${encodeURIComponent(jobId)}/results`,
    { method: "GET" },
    RESULTS_TIMEOUT_MS,
  );
}
