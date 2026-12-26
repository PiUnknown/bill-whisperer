import type { Box, CheckRun, Finding, Paise, ParsedBill, Read } from "@/lib/contract";

interface SumOutcome { run: CheckRun; findings: Finding[] }

const MAX_SAFE_PAISE = BigInt(Number.MAX_SAFE_INTEGER);

function isNumberRead(value: unknown): value is Read<number> {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Read<number>;
  return Number.isSafeInteger(candidate.value) && typeof candidate.raw === "string" && candidate.raw.trim().length > 0;
}

function confidence(read: Read<unknown>): number {
  return Number.isFinite(read.confidence) && read.confidence >= 0 && read.confidence <= 1 ? read.confidence : 0;
}

function boxOf(read: Read<unknown>): Box[] {
  return read.box === null ? [] : [read.box];
}

function skipped(reason: string): SumOutcome {
  return {
    run: { check: "sum", state: "skipped", rowsChecked: 0, reason },
    findings: [],
  };
}

export function checkSum(bill: ParsedBill): SumOutcome {
  const printedTotal = bill?.printedTotal;
  if (!isNumberRead(printedTotal)) return skipped("The printed total is missing or unreadable.");
  if (Array.isArray(bill.unreadableRows) && bill.unreadableRows.length > 0) {
    return skipped("Unparseable rows prevent a complete sum check.");
  }

  const lines = Array.isArray(bill.lines) ? bill.lines : [];
  const taxes = Array.isArray(bill.taxes) ? bill.taxes : [];
  const rows = [...lines, ...taxes];
  if (rows.length === 0) return skipped("No readable line or tax amounts are available.");

  const amounts = rows.map((row) => row?.amount);
  if (!amounts.every(isNumberRead)) return skipped("One or more line or tax amounts are missing or unreadable.");

  const rowTotal = amounts.reduce((sum, amount) => sum + BigInt(amount.value), 0n);
  if (rowTotal > MAX_SAFE_PAISE || rowTotal < -MAX_SAFE_PAISE) {
    return skipped("The combined row amount exceeds the safe integer range.");
  }

  const printed = BigInt(printedTotal.value);
  const diff = rowTotal >= printed ? rowTotal - printed : printed - rowTotal;
  const failed = diff > 100n && diff * 1000n > (printed < 0n ? -printed : printed);
  const rowsChecked = rows.length;
  if (!failed) {
    return { run: { check: "sum", state: "passed", rowsChecked, reason: null }, findings: [] };
  }
  if (diff > MAX_SAFE_PAISE) return skipped("The total difference exceeds the safe integer range.");

  const expectedPaise = Number(rowTotal) as Paise;
  const printedPaise = printedTotal.value as Paise;
  const disputedPaise = Number(diff) as Paise;
  const reads = [printedTotal, ...amounts];
  const minConfidence = Math.min(...reads.map(confidence));
  const rowIds = rows.map((row) => row.id);
  const boxes = reads.flatMap(boxOf);
  const finding: Finding = {
    id: "sum:total",
    check: "sum",
    status: "confirm",
    direction: printed > rowTotal ? "over" : "under",
    label: "Bill total",
    rowIds,
    printedPaise,
    expectedPaise,
    disputedPaise,
    count: null,
    boxes,
    minConfidence,
  };
  return { run: { check: "sum", state: "failed", rowsChecked, reason: null }, findings: [finding] };
}
