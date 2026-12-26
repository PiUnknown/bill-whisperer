import type { Lang } from "@/lib/contract";

export interface LanguageInfo {
  code: Lang;
  name: string;
  speaker: string;
}

export const LANGUAGES: Record<Lang, LanguageInfo> = {
  "hi-IN": { code: "hi-IN", name: "Hindi", speaker: "ritu_hi_customer_warm" },
  "en-IN": { code: "en-IN", name: "English", speaker: "simran_en_customer" },
};

export function isLang(value: unknown): value is Lang {
  return value === "hi-IN" || value === "en-IN";
}
