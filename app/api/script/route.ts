import type { ErrorCode, Finding, ParsedBill, Read, ScriptResponse } from "@/lib/contract";
import { runChecks } from "@/lib/checks";
import { chatCompletion } from "@/lib/sarvam/chat";
import { textToSpeech } from "@/lib/sarvam/tts";
import { isLang } from "@/lib/words/languages";
import { scriptPrompt } from "@/lib/words/prompt";
import { substituteWording, templateFor } from "@/lib/words/templates";
import { validateWording } from "@/lib/words/validate";

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBox(value: unknown): boolean {
  return value === null || (isRecord(value) && [value.x1, value.y1, value.x2, value.y2].every((n) => typeof n === "number" && Number.isFinite(n)));
}

function isRead<T>(value: unknown, validValue: (input: unknown) => input is T): value is Read<T> {
  if (!isRecord(value)) return false;
  return validValue(value.value)
    && typeof value.raw === "string"
    && typeof value.confidence === "number" && Number.isFinite(value.confidence) && value.confidence >= 0 && value.confidence <= 1
    && isBox(value.box);
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function isParsedBill(value: unknown): value is ParsedBill {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.currency !== "INR"
    || (value.source !== "extract" && value.source !== "parse_fallback")
    || !isRead(value.printedTotal, isSafeInteger)
    || !Array.isArray(value.lines) || !Array.isArray(value.taxes)
    || !Array.isArray(value.unreadableRows) || !value.unreadableRows.every((row) => typeof row === "string")) return false;

  const validLine = (row: unknown): boolean => isRecord(row)
    && typeof row.id === "string"
    && isRead(row.label, (input): input is string => typeof input === "string")
    && isRead(row.amount, isSafeInteger)
    && (row.quantityMilli === null || isRead(row.quantityMilli, isSafeInteger))
    && (row.rateE4 === null || isRead(row.rateE4, isSafeInteger));
  const validTax = (row: unknown): boolean => isRecord(row)
    && typeof row.id === "string"
    && isRead(row.label, (input): input is string => typeof input === "string")
    && isRead(row.amount, isSafeInteger)
    && (row.percentE4 === null || isRead(row.percentE4, isSafeInteger))
    && (row.base === null || isRead(row.base, isSafeInteger));
  return value.lines.every(validLine) && value.taxes.every(validTax);
}

function error(code: ErrorCode, status: number): Response {
  return Response.json({ code }, { status });
}

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return error("not_a_bill", 400);
  }
  if (!isRecord(payload) || !isParsedBill(payload.bill) || typeof payload.findingId !== "string"
    || !isLang(payload.language) || typeof payload.confirmed !== "boolean") {
    return error("not_a_bill", 400);
  }

  const report = runChecks(payload.bill);
  const finding = report.findings.find((item) => item.id === payload.findingId);
  if (!finding) return error("upstream", 404);
  if (finding.direction !== "over") return error("upstream", 422);
  if (finding.status === "confirm" && !payload.confirmed) return error("needs_confirmation", 409);

  let candidate: string | null = null;
  try {
    candidate = validateWording(await chatCompletion(scriptPrompt(finding, payload.language)));
  } catch {
    candidate = null;
  }

  let usedTemplate = candidate === null;
  let wording = candidate ?? templateFor(finding, payload.language);
  let text = substituteWording(wording, finding);
  if (text === null) {
    usedTemplate = true;
    wording = templateFor(finding, payload.language);
    text = substituteWording(wording, finding);
  }
  if (text === null) return error("upstream", 500);

  let audioBase64: string | null = null;
  try {
    audioBase64 = await textToSpeech(text, payload.language);
  } catch {
    audioBase64 = null;
  }

  const response: ScriptResponse = { text, audioBase64, usedTemplate };
  return Response.json(response);
}
