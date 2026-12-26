import type { Box, CheckRun, Finding, LineItem, ParsedBill, Read } from "@/lib/contract";

interface QuantityRateOutcome { run: CheckRun; findings: Finding[] }
interface QuantityRateRow { line: LineItem; amount: Read<number>; quantity: Read<number>; rate: Read<number> }

const MAX_SAFE_PAISE = BigInt(Number.MAX_SAFE_INTEGER);
const DENOMINATOR = 100_000n;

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

function skipped(reason: string, rowsChecked = 0): QuantityRateOutcome {
  return { run: { check: "quantity_rate", state: "skipped", rowsChecked, reason }, findings: [] };
}

export function checkQuantityRate(bill: ParsedBill): QuantityRateOutcome {
  const lines = Array.isArray(bill?.lines) ? bill.lines : [];
  const eligible: QuantityRateRow[] = [];
  for (const line of lines) {
    if (!line || !isNumberRead(line.amount) || !isNumberRead(line.quantityMilli) || !isNumberRead(line.rateE4)) continue;
    eligible.push({ line, amount: line.amount, quantity: line.quantityMilli, rate: line.rateE4 });
  }
  if (eligible.length === 0) return skipped("No line has a readable amount, quantity, and rate.");

  const findings: Finding[] = [];
  for (const row of eligible) {
    const { line, amount, quantity, rate } = row;
    const expectedBig = roundHalfAwayFromZero(BigInt(quantity.value) * BigInt(rate.value));
    if (expectedBig > MAX_SAFE_PAISE || expectedBig < -MAX_SAFE_PAISE) {
      return skipped("A quantity and rate result exceeds the safe integer range.", eligible.length);
    }

    const printedBig = BigInt(amount.value);
    const diff = printedBig >= expectedBig ? printedBig - expectedBig : expectedBig - printedBig;
    if (diff <= 100n || diff * 100n <= (printedBig < 0n ? -printedBig : printedBig)) continue;

    const labelRead = line.label;
    const reads: Array<Read<number> | Read<string>> = [amount, quantity, rate, ...(labelRead ? [labelRead] : [])];
    const minConfidence = Math.min(...reads.map(confidence));
    findings.push({
      id: `quantity_rate:${line.id}`,
      check: "quantity_rate",
      status: minConfidence < 0.8 || bill.source === "parse_fallback" ? "confirm" : "ready",
      direction: printedBig > expectedBig ? "over" : "under",
      label: labelRead && typeof labelRead.value === "string" ? labelRead.value : "Line item",
      rowIds: [line.id],
      printedPaise: amount.value,
      expectedPaise: Number(expectedBig),
      disputedPaise: Number(diff),
      count: null,
      boxes: boxesOf(reads),
      minConfidence,
    });
  }

  return {
    run: { check: "quantity_rate", state: findings.length > 0 ? "failed" : "passed", rowsChecked: eligible.length, reason: null },
    findings,
  };
}
