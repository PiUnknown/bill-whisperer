import type { Paise } from "./contract";

const MAX_SAFE_PAISE = BigInt(Number.MAX_SAFE_INTEGER);

export function parsePaise(raw: string): Paise | null {
  let input = raw.normalize("NFKC").trim();
  if (input.length === 0) return null;

  const opensBracket = input.startsWith("(");
  const closesBracket = input.endsWith(")");
  if (opensBracket !== closesBracket) return null;

  const bracketNegative = opensBracket && closesBracket;
  if (bracketNegative) input = input.slice(1, -1).trim();

  const creditNegative = /CR\s*$/i.test(input);
  if (creditNegative) input = input.replace(/CR\s*$/i, "").trim();

  input = input.replace(/₹/g, "").replace(/Rs\.?/gi, "").replace(/,/g, "").replace(/\s+/g, "");

  let minusNegative = false;
  if (input.startsWith("-")) {
    minusNegative = true;
    input = input.slice(1);
  }

  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(input)) return null;

  const [whole = "0", fraction = ""] = input.split(".");
  const rupees = BigInt(whole || "0");
  const paise = rupees * 100n + BigInt(fraction.padEnd(2, "0") || "0");
  if (paise > MAX_SAFE_PAISE) return null;

  const negative = bracketNegative || creditNegative || minusNegative;
  const value = Number(paise);
  return negative ? -value : value;
}

function formatIndianRupees(rupees: string): string {
  if (rupees.length <= 3) return rupees;

  const lastThree = rupees.slice(-3);
  const leading = rupees.slice(0, -3);
  const groupedLeading: string[] = [];
  for (let end = leading.length; end > 0; end -= 2) {
    groupedLeading.unshift(leading.slice(Math.max(0, end - 2), end));
  }
  return `${groupedLeading.join(",")},${lastThree}`;
}

export function formatPaise(p: Paise): string {
  if (!Number.isSafeInteger(p)) throw new RangeError("Paise must be a safe integer");

  const amount = BigInt(p);
  const negative = amount < 0n;
  const absolute = negative ? -amount : amount;
  const rupees = (absolute / 100n).toString();
  const paise = (absolute % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}₹${formatIndianRupees(rupees)}.${paise}`;
}
