import type { Finding, ParsedBill, Report } from "@/lib/contract";
import { checkDuplicate } from "./duplicate";
import { checkPercentageBase } from "./percentageBase";
import { checkQuantityRate } from "./quantityRate";
import { checkSum } from "./sum";

function rankFindings(a: Finding, b: Finding): number {
  const directionRank = (a.direction === "over" ? 0 : 1) - (b.direction === "over" ? 0 : 1);
  return directionRank || b.disputedPaise - a.disputedPaise;
}

export function runChecks(bill: ParsedBill): Report {
  const outcomes = [
    checkSum(bill),
    checkDuplicate(bill),
    checkQuantityRate(bill),
    checkPercentageBase(bill),
  ];
  const findings = outcomes.flatMap((outcome) => outcome.findings).sort(rankFindings).slice(0, 3);
  return {
    bill,
    findings,
    checks: outcomes.map((outcome) => outcome.run),
  };
}
