import type { Box, CheckRun, Finding, ParsedBill, Read } from "@/lib/contract";

interface DuplicateRow { id: string; label: Read<string>; amount: Read<number> }
interface DuplicateOutcome { run: CheckRun; findings: Finding[] }

const MAX_SAFE_PAISE = BigInt(Number.MAX_SAFE_INTEGER);

function isStringRead(value: unknown): value is Read<string> {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Read<string>;
  return typeof candidate.value === "string" && typeof candidate.raw === "string" && candidate.raw.trim().length > 0;
}

function isNumberRead(value: unknown): value is Read<number> {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Read<number>;
  return Number.isSafeInteger(candidate.value) && typeof candidate.raw === "string" && candidate.raw.trim().length > 0;
}

function confidence(read: Read<unknown>): number {
  return Number.isFinite(read.confidence) && read.confidence >= 0 && read.confidence <= 1 ? read.confidence : 0;
}

function boxesOf(reads: Read<unknown>[]): Box[] {
  return reads.flatMap((read) => read.box === null ? [] : [read.box]);
}

function normalizedLabel(label: string): string {
  return label.normalize("NFKC").toLowerCase().replace(/\p{P}/gu, "").replace(/\s+/g, " ").trim();
}

function skipped(reason: string, rowsChecked = 0): DuplicateOutcome {
  return { run: { check: "duplicate", state: "skipped", rowsChecked, reason }, findings: [] };
}

export function checkDuplicate(bill: ParsedBill): DuplicateOutcome {
  const lines = Array.isArray(bill?.lines) ? bill.lines : [];
  const taxes = Array.isArray(bill?.taxes) ? bill.taxes : [];
  const eligible: DuplicateRow[] = [];
  for (const row of [...lines, ...taxes]) {
    if (!row || !isStringRead(row.label) || !isNumberRead(row.amount)) continue;
    const label = normalizedLabel(row.label.value);
    if (label.length === 0 || row.amount.value <= 0) continue;
    eligible.push({ id: row.id, label: row.label, amount: row.amount });
  }
  if (eligible.length === 0) return skipped("No positive rows with readable labels and amounts are available.");

  const groups = new Map<string, DuplicateRow[]>();
  for (const row of eligible) {
    const key = JSON.stringify([normalizedLabel(row.label.value), row.amount.value]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  const findings: Finding[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const amount = BigInt(group[0].amount.value);
    const printed = amount * BigInt(group.length);
    const disputed = amount * BigInt(group.length - 1);
    if (printed > MAX_SAFE_PAISE || disputed > MAX_SAFE_PAISE) {
      return skipped("A duplicate group total exceeds the safe integer range.", eligible.length);
    }

    const reads = group.flatMap((row) => [row.label, row.amount]);
    const minConfidence = Math.min(...reads.map(confidence));
    findings.push({
      id: `duplicate:${group.map((row) => row.id).join(":")}`,
      check: "duplicate",
      status: minConfidence < 0.8 || bill.source === "parse_fallback" ? "confirm" : "ready",
      direction: "over",
      label: group[0].label.value,
      rowIds: group.map((row) => row.id),
      printedPaise: Number(printed),
      expectedPaise: group[0].amount.value,
      disputedPaise: Number(disputed),
      count: group.length,
      boxes: boxesOf(reads),
      minConfidence,
    });
  }

  return {
    run: { check: "duplicate", state: findings.length > 0 ? "failed" : "passed", rowsChecked: eligible.length, reason: null },
    findings,
  };
}
