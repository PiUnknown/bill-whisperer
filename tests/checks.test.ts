import { describe, expect, it } from "vitest";
import type { LineItem, Paise, ParsedBill, Read, Tax } from "@/lib/contract";
import { runChecks } from "@/lib/checks";
import { checkDuplicate } from "@/lib/checks/duplicate";
import { checkPercentageBase } from "@/lib/checks/percentageBase";
import { checkQuantityRate } from "@/lib/checks/quantityRate";
import { checkSum } from "@/lib/checks/sum";

function read<T>(value: T, confidence = 0.99): Read<T> {
  return { value, raw: String(value), confidence, box: null };
}

function line(
  id: string,
  amount: Paise,
  options: { label?: string; quantityMilli?: number | null; rateE4?: number | null; confidence?: number } = {},
): LineItem {
  return {
    id,
    label: read(options.label ?? `Line ${id}`, options.confidence ?? 0.99),
    amount: read(amount, options.confidence ?? 0.99),
    quantityMilli: options.quantityMilli == null ? null : read(options.quantityMilli, options.confidence ?? 0.99),
    rateE4: options.rateE4 == null ? null : read(options.rateE4, options.confidence ?? 0.99),
  };
}

function tax(
  id: string,
  amount: Paise,
  options: { label?: string; base?: Paise | null; percentE4?: number | null; confidence?: number } = {},
): Tax {
  return {
    id,
    label: read(options.label ?? `Tax ${id}`, options.confidence ?? 0.99),
    amount: read(amount, options.confidence ?? 0.99),
    base: options.base == null ? null : read(options.base, options.confidence ?? 0.99),
    percentE4: options.percentE4 == null ? null : read(options.percentE4, options.confidence ?? 0.99),
  };
}

function bill(lines: LineItem[] = [], taxes: Tax[] = [], printedTotal = 0, source: ParsedBill["source"] = "extract"): ParsedBill {
  return {
    schemaVersion: 1,
    source,
    currency: "INR",
    printedTotal: read(printedTotal),
    lines,
    taxes,
    unreadableRows: [],
  };
}

describe("sum check", () => {
  it("passes at its 0.1 percent threshold", () => {
    const result = checkSum(bill([line("L1", 1_001_000)], [], 1_000_000));
    expect(result.run).toMatchObject({ state: "passed", rowsChecked: 1, reason: null });
    expect(result.findings).toEqual([]);
  });

  it("fails one paisa over the threshold and points out an undercharge", () => {
    const result = checkSum(bill([line("L1", 1_001_001)], [], 1_000_000));
    expect(result.run.state).toBe("failed");
    expect(result.findings[0]).toMatchObject({
      status: "confirm",
      direction: "under",
      printedPaise: 1_000_000,
      expectedPaise: 1_001_001,
      disputedPaise: 1_001,
    });
  });

  it("includes tax amounts and a negative subsidy row in the sum", () => {
    const result = checkSum(bill([line("L1", 12_000), line("L2", -2_000)], [tax("T1", 1_000)], 11_000));
    expect(result.run.state).toBe("passed");
  });

  it("skips when the printed total is missing", () => {
    const missingTotal = { ...bill([line("L1", 12_000)]), printedTotal: null } as unknown as ParsedBill;
    expect(checkSum(missingTotal).run).toMatchObject({ state: "skipped", rowsChecked: 0 });
  });

  it("skips when an unparseable row makes the sum incomplete", () => {
    const incomplete = { ...bill([line("L1", 12_000)]), unreadableRows: ["unreadable amount"] };
    expect(checkSum(incomplete).run).toMatchObject({ state: "skipped", rowsChecked: 0 });
  });
});

describe("duplicate check", () => {
  it("drops zero-amount groups and finds a positive group one paisa above zero", () => {
    const zeroResult = checkDuplicate(bill([
      line("L1", 0, { label: "Meter rent" }),
      line("L2", 0, { label: "Meter rent" }),
    ]));
    expect(zeroResult.run.state).toBe("skipped");
    expect(zeroResult.findings).toEqual([]);

    const positiveResult = checkDuplicate(bill([
      line("L1", 1, { label: "Meter rent" }),
      line("L2", 1, { label: "Meter rent" }),
      line("L3", 1, { label: "Meter rent" }),
    ]));
    expect(positiveResult.run.state).toBe("failed");
    expect(positiveResult.findings[0]).toMatchObject({
      direction: "over",
      printedPaise: 3,
      expectedPaise: 1,
      disputedPaise: 2,
      count: 3,
    });
  });

  it("normalises Unicode, case, punctuation, and spaces while keeping digits", () => {
    const result = checkDuplicate(bill([
      line("L1", 500, { label: "ＭＥＴＥＲ rent, 2" }),
      line("L2", 500, { label: "meter rent 2" }),
    ]));
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].rowIds).toEqual(["L1", "L2"]);
  });

  it("drops negative groups and skips when no positive eligible rows remain", () => {
    const result = checkDuplicate(bill([
      line("L1", -200, { label: "Rebate" }),
      line("L2", -200, { label: "Rebate" }),
    ]));
    expect(result.run).toMatchObject({ state: "skipped", rowsChecked: 0 });
  });

  it("skips when row amounts are missing", () => {
    const missingAmount = { ...line("L1", 100, { label: "Meter rent" }), amount: null } as unknown as LineItem;
    expect(checkDuplicate(bill([missingAmount])).run.state).toBe("skipped");
  });
});

describe("quantity/rate check", () => {
  it("passes at the 100-paise threshold and fails one paisa over it", () => {
    const atThreshold = checkQuantityRate(bill([
      line("L1", 10_101, { quantityMilli: 10_000, rateE4: 100_000 }),
    ]));
    expect(atThreshold.run.state).toBe("passed");

    const overThreshold = checkQuantityRate(bill([
      line("L1", 10_102, { quantityMilli: 10_000, rateE4: 100_000 }),
    ]));
    expect(overThreshold.run.state).toBe("failed");
    expect(overThreshold.findings[0]).toMatchObject({ disputedPaise: 102, direction: "over" });
  });

  it("uses signed integer rounding and reports a negative discrepancy", () => {
    const result = checkQuantityRate(bill([
      line("L1", -10_102, { quantityMilli: 10_000, rateE4: -100_000 }),
    ]));
    expect(result.findings[0]).toMatchObject({
      expectedPaise: -10_000,
      disputedPaise: 102,
      direction: "under",
    });
  });

  it("rounds a half paise away from zero", () => {
    const positive = checkQuantityRate(bill([
      line("L1", 1, { quantityMilli: 1, rateE4: 50_000 }),
    ]));
    const negative = checkQuantityRate(bill([
      line("L2", -1, { quantityMilli: 1, rateE4: -50_000 }),
    ]));
    expect(positive.run.state).toBe("passed");
    expect(negative.run.state).toBe("passed");
  });

  it("skips when quantity or rate is missing", () => {
    expect(checkQuantityRate(bill([line("L1", 100, { quantityMilli: 10 })])).run.state).toBe("skipped");
  });
});

describe("percentage/base check", () => {
  it("passes at 100 paise and fails one paisa above it", () => {
    const atThreshold = checkPercentageBase(bill([], [tax("T1", 2_600, { base: 10_000, percentE4: 250_000 })]));
    expect(atThreshold.run.state).toBe("passed");

    const overThreshold = checkPercentageBase(bill([], [tax("T1", 2_601, { base: 10_000, percentE4: 250_000 })]));
    expect(overThreshold.run.state).toBe("failed");
    expect(overThreshold.findings[0]).toMatchObject({ expectedPaise: 2_500, disputedPaise: 101, direction: "over" });
  });

  it("uses signed integer rounding for a negative tax or rebate", () => {
    const result = checkPercentageBase(bill([], [tax("T1", -2_601, { base: -10_000, percentE4: 250_000 })]));
    expect(result.findings[0]).toMatchObject({
      expectedPaise: -2_500,
      disputedPaise: 101,
      direction: "under",
    });
  });

  it("rounds a half paise away from zero", () => {
    const result = checkPercentageBase(bill([], [tax("T1", -1, { base: -1, percentE4: 500_000 })]));
    expect(result.run.state).toBe("passed");
  });

  it("skips when a printed base or percentage is missing", () => {
    expect(checkPercentageBase(bill([], [tax("T1", 500, { base: 2_000 })])).run.state).toBe("skipped");
  });
});

describe("runChecks", () => {
  it("ranks over findings first, sorts by disputed amount, and keeps three", () => {
    const lines = [
      line("L1", 10_200, { quantityMilli: 10_000, rateE4: 100_000 }),
      line("L2", 10_150, { quantityMilli: 10_000, rateE4: 100_000 }),
      line("L3", 9_800, { quantityMilli: 10_000, rateE4: 100_000 }),
      line("L4", 10_000, { quantityMilli: 10_000, rateE4: 100_000 }),
    ];
    const report = runChecks(bill(lines, [], 40_150));
    expect(report.findings).toHaveLength(3);
    expect(report.findings.map((finding) => [finding.rowIds[0], finding.direction, finding.disputedPaise])).toEqual([
      ["L1", "over", 200],
      ["L2", "over", 150],
      ["L3", "under", 200],
    ]);
    expect(report.checks.map((check) => [check.check, check.state])).toEqual([
      ["sum", "passed"],
      ["duplicate", "passed"],
      ["quantity_rate", "failed"],
      ["percentage_base", "skipped"],
    ]);
  });

  it("requires confirmation for low-confidence and parse-fallback findings", () => {
    const lowConfidence = checkQuantityRate(bill([
      line("L1", 10_102, { quantityMilli: 10_000, rateE4: 100_000, confidence: 0.79 }),
    ]));
    const fallback = checkQuantityRate(bill([
      line("L1", 10_102, { quantityMilli: 10_000, rateE4: 100_000 }),
    ], [], 10_102, "parse_fallback"));
    expect(lowConfidence.findings[0].status).toBe("confirm");
    expect(fallback.findings[0].status).toBe("confirm");
  });

  it("keeps findings ready when every participating value is exactly 0.80 confident", () => {
    const result = checkQuantityRate(bill([
      line("L1", 10_102, { quantityMilli: 10_000, rateE4: 100_000, confidence: 0.8 }),
    ]));
    expect(result.findings[0].status).toBe("ready");
  });
});
