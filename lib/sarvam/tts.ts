import type { Lang } from "@/lib/contract";
import { LANGUAGES } from "@/lib/words/languages";
import { requestSarvamJson } from "./http";

const TTS_TIMEOUT_MS = 15_000;

export async function textToSpeech(text: string, language: Lang): Promise<string> {
  const response = await requestSarvamJson<unknown>(
    "/text-to-speech",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text,
        language_code: language,
        model: "bulbul:v4-flash",
        speaker: LANGUAGES[language].speaker,
        output_audio_codec: "mp3",
      }),
    },
    TTS_TIMEOUT_MS,
  );
  if (typeof response !== "object" || response === null) throw new Error("Invalid Sarvam TTS response");
  const audios = (response as Record<string, unknown>).audios;
  if (!Array.isArray(audios) || typeof audios[0] !== "string" || audios[0].length === 0) {
    throw new Error("Invalid Sarvam TTS response");
  }
  return audios[0];
}
