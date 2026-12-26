import type { Finding, Lang } from "@/lib/contract";
import { formatPaise } from "@/lib/money";

const templates: Record<Lang, Record<Finding["check"], string>> = {
  "en-IN": {
    sum: "Please recheck the bill total. The listed charges differ by {DISPUTED}.",
    duplicate: "Please check this repeated charge. It appears {COUNT} times, with a difference of {DISPUTED}.",
    quantity_rate: "Please recheck this charge. The quantity and rate come to {EXPECTED}, while the bill shows {PRINTED}; the difference is {DISPUTED}.",
    percentage_base: "Please recheck this duty. The printed base and rate give {EXPECTED}, while the bill shows {PRINTED}; the difference is {DISPUTED}.",
  },
  "hi-IN": {
    sum: "कृपया बिल का कुल जोड़ दोबारा जाँचें। सूचीबद्ध राशियों में {DISPUTED} का अंतर है।",
    duplicate: "कृपया इस दोहराई गई मद को जाँचें। यह {COUNT} बार दिख रही है; अंतर {DISPUTED} है।",
    quantity_rate: "कृपया इस शुल्क को दोबारा जाँचें। मात्रा और दर से {EXPECTED} बनता है, जबकि बिल में {PRINTED} है; अंतर {DISPUTED} है।",
    percentage_base: "कृपया इस शुल्क को दोबारा जाँचें। छपी हुई दर और आधार से {EXPECTED} बनता है, जबकि बिल में {PRINTED} है; अंतर {DISPUTED} है।",
  },
};

const explanationTemplates: Record<Lang, Record<Finding["check"], string>> = {
  "en-IN": {
    sum: "The printed total differs from the listed charges by {DISPUTED}.",
    duplicate: "The check found matching repeated rows with a disputed amount of {DISPUTED}.",
    quantity_rate: "The printed amount differs from the quantity and rate calculation by {DISPUTED}.",
    percentage_base: "The printed amount differs from the percentage calculation by {DISPUTED}.",
  },
  "hi-IN": {
    sum: "छपे हुए कुल और सूचीबद्ध राशियों में {DISPUTED} का अंतर है।",
    duplicate: "जाँच में एक जैसी दोहराई गई मदें मिलीं; विवादित राशि {DISPUTED} है।",
    quantity_rate: "छपी हुई राशि और मात्रा-दर की गणना में {DISPUTED} का अंतर है।",
    percentage_base: "छपी हुई राशि और प्रतिशत की गणना में {DISPUTED} का अंतर है।",
  },
};

export function templateFor(finding: Finding, language: Lang): string {
  if (finding.check === "duplicate" && finding.count === null) {
    return language === "hi-IN"
      ? "कृपया इस दोहराई गई मद को जाँचें। इसमें {DISPUTED} का अंतर है।"
      : "Please check this repeated charge. The difference is {DISPUTED}.";
  }
  return templates[language][finding.check];
}

export function explanationTemplateFor(finding: Finding, language: Lang): string {
  return explanationTemplates[language][finding.check];
}

export function substituteWording(text: string, finding: Finding): string | null {
  if (text.includes("{COUNT}") && (!Number.isSafeInteger(finding.count) || finding.count === null)) return null;
  const replacements: Record<string, string> = {
    PRINTED: formatPaise(finding.printedPaise),
    EXPECTED: formatPaise(finding.expectedPaise),
    DISPUTED: formatPaise(finding.disputedPaise),
  };
  if (finding.count !== null) replacements.COUNT = String(finding.count);
  const filled = text.replace(/\{(PRINTED|EXPECTED|DISPUTED|COUNT)\}/gu, (_placeholder, name: string) => replacements[name] ?? "");
  return /\{[^{}]*\}/u.test(filled) ? null : filled;
}
