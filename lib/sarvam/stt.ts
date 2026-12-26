import type { Lang } from "@/lib/contract";
import { requestSarvamJson } from "./http";

const STT_TIMEOUT_MS = 20_000;

export async function speechToText(file: File, language: Lang): Promise<string> {
  const form = new FormData();
  form.append("file", file, file.name || "question.webm");
  form.append("model", "saaras:v4");
  form.append("mode", "transcribe");
  form.append("language_code", language);

  const response = await requestSarvamJson<unknown>(
    "/speech-to-text",
    { method: "POST", body: form },
    STT_TIMEOUT_MS,
  );
  if (typeof response !== "object" || response === null || typeof (response as Record<string, unknown>).transcript !== "string") {
    throw new Error("Invalid Sarvam STT response");
  }
  return (response as Record<string, string>).transcript;
}
