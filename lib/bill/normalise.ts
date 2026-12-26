import type { Box, ParsedBill, Read } from "@/lib/contract";
import { parsePaise } from "@/lib/money";

type RecordValue = Record<string, unknown>;
interface ReadMetadata { confidence: number; box: Box | null }

export class NotABillError extends Error {
  readonly code = "not_a_bill" as const;

  constructor(reason: string) {
    super(reason);
    this.name = "NotABillError";
  }
}

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function metadata(annotation: unknown): ReadMetadata {
  if (!isRecord(annotation)) return { confidence: 0, box: null };
  const candidateConfidence = annotation.confidence;
  const confidence = typeof candidateConfidence === "number" && Number.isFinite(candidateConfidence) && candidateConfidence >= 0 && candidateConfidence <= 1
    ? candidateConfidence
    : 0;
  const sources = Array.isArray(annotation.sources) ? annotation.sources : [];
  for (const source of sources) {
    if (!isRecord(source) || !Array.isArray(source.bbox_norm) || source.bbox_norm.length !== 4) continue;
    const [x1, y1, x2, y2] = source.bbox_norm;
    if ([x1, y1, x2, y2].every((value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1)
      && typeof x1 === "number" && typeof y1 === "number" && typeof x2 === "number" && typeof y2 === "number"
      && x2 >= x1 && y2 >= y1) {
      return { confidence, box: { x1, y1, x2, y2 } };
    }
  }
  return { confidence, box: null };
}

function readString(value: unknown, annotation: unknown): Read<string> | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  return { value, raw: value, ...metadata(annotation) };
}

function readPaise(value: unknown, annotation: unknown): Read<number> | null {
  if (typeof value !== "string") return null;
  const parsed = parsePaise(value);
  return parsed === null ? null : { value: parsed, raw: value, ...metadata(annotation) };
}

function parseScaledInteger(raw: string, decimals: number, allowPercent: boolean): number | null {
  let input = raw.normalize("NFKC").trim();
  if (input.length === 0) return null;

  const opensBracket = input.startsWith("(");
  const closesBracket = input.endsWith(")");
  if (opensBracket !== closesBracket) return null;
  const bracketNegative = opensBracket && closesBracket;
  if (bracketNegative) input = input.slice(1, -1).trim();

  const creditNegative = /CR\s*$/i.test(input);
  if (creditNegative) input = input.replace(/CR\s*$/i, "").trim();
  if (allowPercent && /%\s*$/.test(input)) input = input.replace(/%\s*$/, "").trim();
  input = input.replace(/₹/g, "").replace(/Rs\.?/gi, "").replace(/,/g, "").replace(/\s+/g, "");

  const minusNegative = input.startsWith("-");
  if (minusNegative) input = input.slice(1);
  const pattern = new RegExp(`^(?:\\d+(?:\\.\\d{1,${decimals}})?|\\.\\d{1,${decimals}})$`);
  if (!pattern.test(input)) return null;

  const [whole = "0", fraction = ""] = input.split(".");
  const multiplier = 10n ** BigInt(decimals);
  const scaled = BigInt(whole || "0") * multiplier + BigInt(fraction.padEnd(decimals, "0") || "0");
  if (scaled > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const negative = bracketNegative || creditNegative || minusNegative;
  const result = Number(scaled);
  return negative ? -result : result;
}

function readScaled(value: unknown, annotation: unknown, decimals: number, allowPercent = false): Read<number> | null {
  if (typeof value !== "string") return null;
  const parsed = parseScaledInteger(value, decimals, allowPercent);
  return parsed === null ? null : { value: parsed, raw: value, ...metadata(annotation) };
}

function fieldAnnotation(annotation: unknown, key: string): unknown {
  return isRecord(annotation) ? annotation[key] : undefined;
}

function rowAnnotation(annotations: RecordValue, collection: "lines" | "taxes", index: number): unknown {
  const values = annotations[collection];
  return Array.isArray(values) ? values[index] : undefined;
}

function textRows(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isSummaryRow(value: unknown): boolean {
  if (!isRecord(value) || typeof value.label !== "string") return false;
  const label = value.label.normalize("NFKC").toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return label === "total" || label === "subtotal" || label === "net payable";
}

export function normalise(response: unknown): ParsedBill {
  if (!isRecord(response) || !isRecord(response.result)) throw new NotABillError("DocAI returned no structured bill result.");
  const result = response.result;
  const annotations = isRecord(response.annotations) ? response.annotations : {};
  const printedTotal = readPaise(result.printed_total, fieldAnnotation(annotations, "printed_total"));
  if (printedTotal === null) throw new NotABillError("The printed current bill total could not be read.");

  const rawLines = textRows(result.lines).map((value, index) => ({ value, index })).filter(({ value }) => !isSummaryRow(value));
  const rawTaxes = textRows(result.taxes).map((value, index) => ({ value, index })).filter(({ value }) => !isSummaryRow(value));
  if (rawLines.length + rawTaxes.length < 2) throw new NotABillError("Fewer than two bill rows were found.");

  const lines: ParsedBill["lines"] = [];
  const taxes: ParsedBill["taxes"] = [];
  const unreadableRows: string[] = [];

  rawLines.forEach(({ value: rawRow, index }) => {
    const id = `L${index + 1}`;
    if (!isRecord(rawRow)) {
      unreadableRows.push(`Line row ${index + 1} could not be read.`);
      return;
    }
    const rowAnnotations = rowAnnotation(annotations, "lines", index);
    const label = readString(rawRow.label, fieldAnnotation(rowAnnotations, "label"));
    const amount = readPaise(rawRow.amount, fieldAnnotation(rowAnnotations, "amount"));
    if (label === null || amount === null) {
      unreadableRows.push(`Line row ${index + 1} is missing a readable label or amount.`);
      return;
    }
    lines.push({
      id,
      label,
      amount,
      quantityMilli: readScaled(rawRow.quantity, fieldAnnotation(rowAnnotations, "quantity"), 3),
      rateE4: readScaled(rawRow.rate, fieldAnnotation(rowAnnotations, "rate"), 4),
    });
  });

  rawTaxes.forEach(({ value: rawRow, index }) => {
    const id = `T${index + 1}`;
    if (!isRecord(rawRow)) {
      unreadableRows.push(`Tax row ${index + 1} could not be read.`);
      return;
    }
    const rowAnnotations = rowAnnotation(annotations, "taxes", index);
    const label = readString(rawRow.label, fieldAnnotation(rowAnnotations, "label"));
    const amount = readPaise(rawRow.amount, fieldAnnotation(rowAnnotations, "amount"));
    if (label === null || amount === null) {
      unreadableRows.push(`Tax row ${index + 1} is missing a readable label or amount.`);
      return;
    }
    taxes.push({
      id,
      label,
      amount,
      percentE4: readScaled(rawRow.percent, fieldAnnotation(rowAnnotations, "percent"), 4, true),
      base: readPaise(rawRow.base, fieldAnnotation(rowAnnotations, "base")),
    });
  });

  return {
    schemaVersion: 1,
    source: "extract",
    currency: "INR",
    printedTotal,
    lines,
    taxes,
    unreadableRows,
  };
}
