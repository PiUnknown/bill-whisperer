import { requestSarvamJson } from "./http";
import type { ChatMessage } from "@/lib/words/prompt";

const CHAT_TIMEOUT_MS = 12_000;

export async function chatCompletion(messages: ChatMessage[]): Promise<string> {
  const response = await requestSarvamJson<unknown>(
    "/v1/chat/completions",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: "sarvam-105b",
        messages,
        reasoning_effort: null,
        temperature: 0.2,
        max_tokens: 400,
      }),
    },
    CHAT_TIMEOUT_MS,
  );
  if (typeof response !== "object" || response === null || !Array.isArray((response as Record<string, unknown>).choices)) {
    throw new Error("Invalid Sarvam chat response");
  }
  const firstChoice = ((response as Record<string, unknown>).choices as unknown[])[0];
  if (typeof firstChoice !== "object" || firstChoice === null) throw new Error("Invalid Sarvam chat response");
  const message = (firstChoice as Record<string, unknown>).message;
  if (typeof message !== "object" || message === null || typeof (message as Record<string, unknown>).content !== "string") {
    throw new Error("Invalid Sarvam chat response");
  }
  return (message as Record<string, string>).content;
}
