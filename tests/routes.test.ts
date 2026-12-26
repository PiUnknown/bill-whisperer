import { afterEach, describe, expect, it, vi } from "vitest";
import mockExtractResponse from "@/fixtures/extract-response.json";
import mockParseResponse from "@/fixtures/parse-response.json";
import { GET as scanStatus } from "@/app/api/scan/[jobId]/route";
import { POST as submitScan } from "@/app/api/scan/route";
import { POST as script } from "@/app/api/script/route";
import { POST as ask } from "@/app/api/ask/route";
import findingsReport from "@/fixtures/report.findings.json";
import cleanReport from "@/fixtures/report.clean.json";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function jsonResponse(value: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(value), { status, headers });
}

function scriptRequest(bill: unknown, findingId: string, confirmed = false, language = "en-IN"): Request {
  return new Request("http://localhost/api/script", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ bill, findingId, language, confirmed }),
  });
}

function askRequest(bill: unknown, language = "en-IN"): Request {
  const form = new FormData();
  form.append("audio", new File(["mock audio"], "question.webm", { type: "audio/webm" }));
  form.append("bill", JSON.stringify(bill));
  form.append("language", language);
  return new Request("http://localhost/api/ask", { method: "POST", body: form });
}

describe("routes", () => {
  it("submits one JPEG and retries a 503 with the same idempotency key", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ code: "temporary" }, 503, { "Retry-After": "0" }))
      .mockResolvedValueOnce(jsonResponse({ job_id: "job-123", status: "pending", run_id: "run-123" }, 201));
    vi.stubGlobal("fetch", fetchMock);

    const form = new FormData();
    form.append("image", new File(["mock image"], "bill.jpg", { type: "image/jpeg" }));
    form.append("mode", "extract");

    const response = await submitScan(new Request("http://localhost/api/scan", {
      method: "POST",
      headers: { "Idempotency-Key": "test-key-123" },
      body: form,
    }));

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ jobId: "job-123", mode: "extract" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, init] of fetchMock.mock.calls) {
      expect(new Headers(init.headers).get("api-subscription-key")).toBe("test-key");
      expect(new Headers(init.headers).get("Idempotency-Key")).toBe("test-key-123");
      expect((init.body as FormData).get("schema")).toContain("printed_total");
    }
  });

  it("submits parse fallback to the currently documented DocAI Parse endpoint", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ job_id: "parse-123", status: "pending", run_id: "run-parse-123" }, 201));
    vi.stubGlobal("fetch", fetchMock);
    const form = new FormData();
    form.append("image", new File(["mock image"], "bill.jpg", { type: "image/jpeg" }));
    form.append("mode", "parse");

    const response = await submitScan(new Request("http://localhost/api/scan", {
      method: "POST",
      headers: { "Idempotency-Key": "parse-key-123", "x-forwarded-for": "198.51.100.23" },
      body: form,
    }));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ jobId: "parse-123", mode: "parse" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.sarvam.ai/doc-ai/v1/job/parse");
    const sent = fetchMock.mock.calls[0][1].body as FormData;
    expect(sent.get("output_format")).toBe("md");
    expect(sent.get("content_type")).toBe("printed");
    expect(sent.get("language")).toBe("en-IN");
    expect(sent.get("mode")).toBeNull();
  });

  it("disables scan submission and rejects non-multipart requests before parsing", async () => {
    vi.stubEnv("SCAN_ENABLED", "false");
    const disabled = await submitScan(new Request("http://localhost/api/scan", { method: "POST" }));
    expect(disabled.status).toBe(503);
    expect(await disabled.json()).toEqual({ code: "disabled" });

    vi.stubEnv("SCAN_ENABLED", "true");
    const invalid = await submitScan(new Request("http://localhost/api/scan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ image: "not multipart" }),
    }));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ code: "bad_image" });
  });

  it("rejects an oversized multipart body while reading it", async () => {
    vi.stubEnv("SCAN_ENABLED", "true");
    const form = new FormData();
    form.append("image", new File(["mock image"], "bill.jpg", { type: "image/jpeg" }));
    form.append("mode", "extract");
    form.append("extra", "x".repeat(3 * 1024 * 1024 + 64 * 1024));
    const response = await submitScan(new Request("http://localhost/api/scan", {
      method: "POST",
      headers: { "Idempotency-Key": "oversize-key", "x-forwarded-for": "198.51.100.24" },
      body: form,
    }));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: "bad_image" });
  });

  it("limits scan submissions to ten per IP in a rolling hour", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    vi.stubEnv("SCAN_ENABLED", "true");
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ job_id: "limited-job", status: "pending" }, 201));
    vi.stubGlobal("fetch", fetchMock);
    const statuses: number[] = [];

    for (let index = 0; index < 11; index += 1) {
      const form = new FormData();
      form.append("image", new File(["mock image"], "bill.jpg", { type: "image/jpeg" }));
      form.append("mode", "extract");
      const response = await submitScan(new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Idempotency-Key": `limit-key-${index}`, "x-forwarded-for": "198.51.100.91" },
        body: form,
      }));
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(202));
    expect(statuses[10]).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

  it("returns processing while DocAI is still running", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ job_id: "job-123", status: "running" }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await scanStatus(new Request("http://localhost/api/scan/job-123?mode=extract"), {
      params: Promise.resolve({ jobId: "job-123" }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: "processing" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("normalises completed DocAI results and returns deterministic findings", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ job_id: "job-123", status: "completed" }))
      .mockResolvedValueOnce(jsonResponse(mockExtractResponse));
    vi.stubGlobal("fetch", fetchMock);

    const response = await scanStatus(new Request("http://localhost/api/scan/job-123?mode=extract"), {
      params: Promise.resolve({ jobId: "job-123" }),
    });
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.state).toBe("done");
    expect(body.report.findings.map((finding: { id: string }) => finding.id)).toEqual([
      "duplicate:L2:L3",
      "quantity_rate:L4",
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("normalises completed Parse blocks and marks all findings for confirmation", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ job_id: "parse-123", status: "partially_completed" }))
      .mockResolvedValueOnce(jsonResponse(mockParseResponse));
    vi.stubGlobal("fetch", fetchMock);

    const response = await scanStatus(new Request("http://localhost/api/scan/parse-123?mode=parse"), {
      params: Promise.resolve({ jobId: "parse-123" }),
    });
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.state).toBe("done");
    expect(body.report.bill.source).toBe("parse_fallback");
    expect(body.report.findings.map((finding: { id: string; status: string }) => [finding.id, finding.status])).toEqual([
      ["duplicate:L2:L3", "confirm"],
      ["quantity_rate:L4", "confirm"],
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rechecks a finding, validates placeholder wording, substitutes amounts, and synthesizes audio", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ choices: [{ message: { content: "Please check this repeated charge. The difference is {DISPUTED}." } }] }))
      .mockResolvedValueOnce(jsonResponse({ audios: ["bW9jay1tcDM="] }));
    vi.stubGlobal("fetch", fetchMock);

    const report = structuredClone(findingsReport);
    const response = await script(scriptRequest(report.bill, "duplicate:L2:L3"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toEqual({
      text: "Please check this repeated charge. The difference is ₹12.00.",
      audioBase64: "bW9jay1tcDM=",
      usedTemplate: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const chatBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(chatBody).toMatchObject({ model: "sarvam-105b", reasoning_effort: null, temperature: 0.2, max_tokens: 400 });
    expect(chatBody.messages[1].content).toContain("{DISPUTED}");
    expect(chatBody.messages[1].content).not.toContain("1200");
    const ttsBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(ttsBody).toMatchObject({ model: "bulbul:v4-flash", speaker: "simran_en_customer", output_audio_codec: "mp3" });
  });

  it("requires confirmation before wording a confirm finding", async () => {
    const report = structuredClone(findingsReport);
    report.bill.printedTotal.value = 16_000;
    const response = await script(scriptRequest(report.bill, "sum:total"));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: "needs_confirmation" });
  });

  it("does not produce a script for an under finding", async () => {
    const report = structuredClone(findingsReport);
    const line = report.bill.lines.find((item) => item.id === "L4");
    if (!line) throw new Error("fixture line missing");
    line.amount.value = 2_000;
    const response = await script(scriptRequest(report.bill, "quantity_rate:L4"));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ code: "upstream" });
  });

  it("uses a template when chat wording is rejected and still answers when TTS fails", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ choices: [{ message: { content: "The difference is 1200." } }] }))
      .mockResolvedValueOnce(jsonResponse({ code: "temporary" }, 503));
    vi.stubGlobal("fetch", fetchMock);

    const report = structuredClone(findingsReport);
    const response = await script(scriptRequest(report.bill, "duplicate:L2:L3"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.usedTemplate).toBe(true);
    expect(body.audioBase64).toBeNull();
    expect(body.text).toBe("Please check this repeated charge. It appears 2 times, with a difference of ₹12.00.");
  });

  it("transcribes a question and answers from only the first deterministic finding", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ transcript: "Why does this repeated charge appear?" }))
      .mockResolvedValueOnce(jsonResponse({ choices: [{ message: { content: "The check found matching repeated rows. The disputed amount is {DISPUTED}." } }] }))
      .mockResolvedValueOnce(jsonResponse({ audios: ["bW9jay1tcDM="] }));
    vi.stubGlobal("fetch", fetchMock);

    const report = structuredClone(findingsReport);
    const response = await ask(askRequest(report.bill));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toEqual({
      transcript: "Why does this repeated charge appear?",
      answer: "The check found matching repeated rows. The disputed amount is ₹12.00.",
      audioBase64: "bW9jay1tcDM=",
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const sttForm = fetchMock.mock.calls[0][1].body as FormData;
    expect(sttForm.get("file")).toBeInstanceOf(File);
    expect(sttForm.get("model")).toBe("saaras:v4");
    expect(sttForm.get("mode")).toBe("transcribe");
    expect(sttForm.get("language_code")).toBe("en-IN");
    const chatBody = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(chatBody.messages[1].content).toContain("{DISPUTED}");
    expect(chatBody.messages[1].content).not.toContain("1200");
    const ttsBody = JSON.parse(fetchMock.mock.calls[2][1].body as string);
    expect(ttsBody).toMatchObject({ language_code: "en-IN", speaker: "simran_en_customer" });
  });

  it("uses the explanation template when ask wording is rejected", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ transcript: "Why?" }))
      .mockResolvedValueOnce(jsonResponse({ choices: [{ message: { content: "The mismatch is 1200 rupees." } }] }))
      .mockResolvedValueOnce(jsonResponse({ audios: ["bW9jay1tcDM="] }));
    vi.stubGlobal("fetch", fetchMock);

    const report = structuredClone(findingsReport);
    const response = await ask(askRequest(report.bill));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.answer).toBe("The check found matching repeated rows with a disputed amount of ₹12.00.");
    expect(body.audioBase64).toBe("bW9jay1tcDM=");
  });

  it("returns fixed text when no finding exists and does not call chat", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ transcript: "What should I check?" }))
      .mockResolvedValueOnce(jsonResponse({ audios: ["bW9jay1tcDM="] }));
    vi.stubGlobal("fetch", fetchMock);

    const report = structuredClone(cleanReport);
    const response = await ask(askRequest(report.bill));
    const body = await response.json();
    expect(body.answer).toBe("The arithmetic checks did not find a discrepancy to explain.");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("maps STT failures to typed API errors", async () => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(jsonResponse({ code: "temporary" }, 503)));
    const report = structuredClone(findingsReport);
    const response = await ask(askRequest(report.bill));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: "busy" });
  });
});
