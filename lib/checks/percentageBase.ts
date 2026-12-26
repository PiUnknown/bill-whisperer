import type { Box, CheckRun, Finding, ParsedBill, Read, Tax } from "@/lib/contract";

interface PercentageBaseOutcome { run: CheckRun; findings: Finding[] }
interface PercentageBaseRow { tax: Tax; amount: Read<number>; base: Read<number>; percent: Read<number> }

const MAX_SAFE_PAISE = BigInt(Number.MAX_SAFE_INTEGER);
const DENOMINATOR = 1_000_000n;

function isNumberRead(value: unknown): value is Read<number> {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Read<number>;
  return Number.isSafeInteger(candidate.value) && typeof candidate.raw === "string" && candidate.raw.trim().length > 0;
}

function confidence(read: Read<number> | Read<string>): number {
  return Number.isFinite(read.confidence) && read.confidence >= 0 && read.confidence <= 1 ? read.confidence : 0;
}

function roundHalfAwayFromZero(numerator: bigint): bigint {
  const magnitude = numerator < 0n ? -numerator : numerator;
  const rounded = (magnitude + DENOMINATOR / 2n) / DENOMINATOR;
  return numerator < 0n ? -rounded : rounded;
}

function boxesOf(reads: Array<Read<number> | Read<string>>): Box[] {
  return reads.flatMap((read) => read.box === null ? [] : [read.box]);
}

function skipped(reason: string, rowsChecked = 0): PercentageBaseOutcome {
  return { run: { check: "percentage_base", state: "skipped", rowsChecked, reason }, findings: [] };
}

export function checkPercentageBase(bill: ParsedBill): PercentageBaseOutcome {
  const taxes = Array.isArray(bill?.taxes) ? bill.taxes : [];
  const eligible: PercentageBaseRow[] = [];
  for (const tax of taxes) {
    if (!tax || !isNumberRead(tax.amount) || !isNumberRead(tax.percentE4) || !isNumberRead(tax.base)) continue;
    eligible.push({ tax, amount: tax.amount, base: tax.base, percent: tax.percentE4 });
  }
  if (eligible.length === 0) return skipped("No tax row has a readable amount, printed base, and printed percentage.");

  const findings: Finding[] = [];
  for (const row of eligible) {
    const { tax, amount, base, percent } = row;
    const expectedBig = roundHalfAwayFromZero(BigInt(base.value) * BigInt(percent.value));
    if (expectedBig > MAX_SAFE_PAISE || expectedBig < -MAX_SAFE_PAISE) {
      return skipped("A percentage and base result exceeds the safe integer range.", eligible.length);
    }

    const printedBig = BigInt(amount.value);
    const diff = printedBig >= expectedBig ? printedBig - expectedBig : expectedBig - printedBig;
    if (diff <= 100n) continue;

    const reads: Array<Read<number> | Read<string>> = [amount, base, percent, ...(tax.label ? [tax.label] : [])];
    const minConfidence = Math.min(...reads.map(confidence));
    findings.push({
      id: `percentage_base:${tax.id}`,
      check: "percentage_base",
      status: minConfidence < 0.8 || bill.source === "parse_fallback" ? "confirm" : "ready",
      direction: printedBig > expectedBig ? "over" : "under",
      label: tax.label && typeof tax.label.value === "string" ? tax.label.value : "Tax or duty",
      rowIds: [tax.id],
      printedPaise: amount.value,
      expectedPaise: Number(expectedBig),
      disputedPaise: Number(diff),
      count: null,
      boxes: boxesOf(reads),
      minConfidence,
    });
  }

  return {
    run: { check: "percentage_base", state: findings.length > 0 ? "failed" : "passed", rowsChecked: eligible.length, reason: null },
    findings,
  };
}
