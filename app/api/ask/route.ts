import type { AskResponse, ErrorCode, Finding, Lang, ParsedBill, Read } from "@/lib/contract";
import { runChecks } from "@/lib/checks";
import { speechToText } from "@/lib/sarvam/stt";
import { chatCompletion } from "@/lib/sarvam/chat";
import { textToSpeech } from "@/lib/sarvam/tts";
import { isLang } from "@/lib/words/languages";
import { askPrompt } from "@/lib/words/prompt";
import { explanationTemplateFor, substituteWording } from "@/lib/words/templates";
import { validateWording } from "@/lib/words/validate";
import { statusForError, SarvamHttpError } from "@/lib/sarvam/http";

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRead<T>(value: unknown, validValue: (input: unknown) => input is T): value is Read<T> {
  if (!isRecord(value)) return false;
  const box = value.box;
  const validBox = box === null || (isRecord(box)
    && [box.x1, box.y1, box.x2, box.y2].every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate)));
  return validBox && validValue(value.value) && typeof value.raw === "string"
    && typeof value.confidence === "number" && Number.isFinite(value.confidence)
    && value.confidence >= 0 && value.confidence <= 1;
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
  const isStringRead = (read: unknown): boolean => isRead(read, (item): item is string => typeof item === "string");
  const validLine = (row: unknown): boolean => isRecord(row) && typeof row.id === "string"
    && isStringRead(row.label) && isRead(row.amount, isSafeInteger)
    && (row.quantityMilli === null || isRead(row.quantityMilli, isSafeInteger))
    && (row.rateE4 === null || isRead(row.rateE4, isSafeInteger));
  const validTax = (row: unknown): boolean => isRecord(row) && typeof row.id === "string"
    && isStringRead(row.label) && isRead(row.amount, isSafeInteger)
    && (row.percentE4 === null || isRead(row.percentE4, isSafeInteger))
    && (row.base === null || isRead(row.base, isSafeInteger));
  return value.lines.every(validLine) && value.taxes.every(validTax);
}

function apiError(code: ErrorCode, status: number): Response {
  return Response.json({ code }, { status });
}

async function optionalAudio(text: string, language: Lang): Promise<string | null> {
  try {
    return await textToSpeech(text, language);
  } catch {
    return null;
  }
}

function staticAnswer(language: Lang, noQuestion: boolean): string {
  if (noQuestion) {
    return language === "hi-IN"
      ? "साफ़ सवाल सुनाई नहीं दिया। कृपया फिर से पूछें।"
      : "I could not hear a clear question. Please try again.";
  }
  return language === "hi-IN"
    ? "अंकगणित की जाँच में समझाने योग्य कोई अंतर नहीं मिला।"
    : "The arithmetic checks did not find a discrepancy to explain.";
}

export async function POST(request: Request): Promise<Response> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return apiError("upstream", 400);
  }

  const audioEntries = form.getAll("audio");
  const billEntries = form.getAll("bill");
  const languageEntries = form.getAll("language");
  const audio = audioEntries[0];
  if (audioEntries.length !== 1 || !(audio instanceof File) || audio.size === 0
    || !(audio.type.startsWith("audio/") || audio.type === "video/webm" || audio.type === "video/mp4")
    || billEntries.length !== 1 || typeof billEntries[0] !== "string"
    || languageEntries.length !== 1 || !isLang(languageEntries[0])) {
    return apiError("upstream", 400);
  }
  const language = languageEntries[0] as Lang;

  let billValue: unknown;
  try {
    billValue = JSON.parse(billEntries[0]);
  } catch {
    return apiError("not_a_bill", 400);
  }
  if (!isParsedBill(billValue)) return apiError("not_a_bill", 422);

  let transcript: string;
  try {
    transcript = await speechToText(audio, language);
  } catch (error) {
    if (error instanceof SarvamHttpError) return errorResponse(error);
    return apiError("upstream", 502);
  }

  const findings = runChecks(billValue).findings;
  const finding: Finding | undefined = findings[0];
  if (transcript.trim().length === 0 || finding === undefined) {
    const answer = staticAnswer(language, transcript.trim().length === 0);
    const response: AskResponse = { transcript, answer, audioBase64: await optionalAudio(answer, language) };
    return Response.json(response);
  }

  let wording: string | null = null;
  try {
    wording = validateWording(await chatCompletion(askPrompt(transcript, finding, language)));
  } catch {
    wording = null;
  }
  const checkedWording = wording ?? validateWording(explanationTemplateFor(finding, language));
  const answer = checkedWording === null ? staticAnswer(language, false) : substituteWording(checkedWording, finding);
  const finalAnswer = answer ?? staticAnswer(language, false);
  const response: AskResponse = {
    transcript,
    answer: finalAnswer,
    audioBase64: await optionalAudio(finalAnswer, language),
  };
  return Response.json(response);
}

function errorResponse(error: SarvamHttpError): Response {
  return Response.json({ code: error.code } satisfies { code: ErrorCode }, { status: statusForError(error) });
}
