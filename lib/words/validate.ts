const ALLOWED_PLACEHOLDERS = new Set(["PRINTED", "EXPECTED", "DISPUTED", "COUNT"]);
const FORBIDDEN_NUMBER_WORD = /(?:^|[^\p{L}])(?:hundred|thousand|lakh|crore|सौ|हज़ार|हजार|लाख|करोड़)(?=$|[^\p{L}])/iu;
const MARKDOWN = /```|`|\*|_|~~|\[[^\]]+\]\([^)]+\)|(?:^|\n)\s{0,3}(?:#{1,6}\s|>|[-+*]\s)/u;

export function validateWording(candidate: unknown): string | null {
  if (typeof candidate !== "string") return null;
  const text = candidate.trim();
  if (text.length === 0 || text.length > 300) return null;
  if (/\p{N}/u.test(text) || FORBIDDEN_NUMBER_WORD.test(text) || MARKDOWN.test(text)) return null;

  const placeholders = [...text.matchAll(/\{([^{}]*)\}/gu)];
  if (/[{}]/u.test(text.replace(/\{[^{}]*\}/gu, ""))) return null;
  if (placeholders.some((match) => !ALLOWED_PLACEHOLDERS.has(match[1]))) return null;
  if (!placeholders.some((match) => match[1] === "DISPUTED")) return null;

  const sentenceEnds = text.match(/[.!?।]+/gu) ?? [];
  if (sentenceEnds.length > 2) return null;
  return text;
}
