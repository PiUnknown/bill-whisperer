import { describe, expect, it } from "vitest";
import mockExtractResponse from "@/fixtures/extract-response.json";
import { runChecks } from "@/lib/checks";
import { NotABillError, normalise } from "@/lib/bill/normalise";
import parseResponse from "@/fixtures/parse-response.json";
import { fallbackMarkdown } from "@/lib/bill/fallbackMarkdown";

interface MockExtractResponse {
  result: { printed_total: unknown; lines: Array<Record<string, unknown>>; taxes: unknown[] };
  annotations: { lines: Array<Record<string, unknown>> };
}

function cloneMock(): MockExtractResponse {
  return structuredClone(mockExtractResponse) as unknown as MockExtractResponse;
}

describe("normalise", () => {
  it("normalises the labelled mock extraction response and preserves source boxes", () => {
    const bill = normalise(mockExtractResponse);
    expect(bill).toMatchObject({
      source: "extract",
      currency: "INR",
      printedTotal: { value: 15_400, raw: "₹154.00", confidence: 0.99 },
      lines: [
        { id: "L1", amount: { value: 10_000 }, quantityMilli: { value: 10_000 }, rateE4: { value: 100_000 } },
        { id: "L2", amount: { value: 1_200 }, quantityMilli: null, rateE4: null },
        { id: "L3", amount: { value: 1_200 }, quantityMilli: null, rateE4: null },
        { id: "L4", amount: { value: 3_000 }, quantityMilli: { value: 10_000 }, rateE4: { value: 25_000 } },
      ],
      unreadableRows: [],
    });
    expect(bill.printedTotal.box).toEqual({ x1: 0.72, y1: 0.91, x2: 0.92, y2: 0.95 });

    const report = runChecks(bill);
    expect(report.findings.map((finding) => finding.id)).toEqual(["duplicate:L2:L3", "quantity_rate:L4"]);
  });

  it("marks absent annotations with zero confidence and no box", () => {
    const response = cloneMock();
    response.annotations.lines[0].amount = null;
    const bill = normalise(response);
    expect(bill.lines[0].amount).toMatchObject({ confidence: 0, box: null });
  });

  it("moves rows with an unreadable required value into unreadableRows", () => {
    const response = cloneMock();
    response.result.lines[0].amount = "not a printed amount";
    const bill = normalise(response);
    expect(bill.lines).toHaveLength(3);
    expect(bill.unreadableRows).toEqual(["Line row 1 is missing a readable label or amount."]);
  });

  it("rejects a missing printed total or fewer than two bill rows", () => {
    const missingTotal = cloneMock();
    missingTotal.result.printed_total = null;
    expect(() => normalise(missingTotal)).toThrow(NotABillError);

    const oneRow = cloneMock();
    oneRow.result.lines = [oneRow.result.lines[0]];
    expect(() => normalise(oneRow)).toThrow(NotABillError);
  });

  it("drops subtotal and net payable rows before checking the row count", () => {
    const response = cloneMock();
    response.result.lines = [
      { label: "Energy charge", amount: "₹100.00", quantity: "", rate: "" },
      { label: "Subtotal:", amount: "₹100.00", quantity: "", rate: "" },
      { label: "NET PAYABLE", amount: "₹100.00", quantity: "", rate: "" },
    ];
    response.annotations.lines = [{ label: null, amount: null, quantity: null, rate: null }];
    response.result.taxes = [{ label: "Service duty", amount: "₹1.00", percent: "", base: "" }];
    const bill = normalise(response);
    expect(bill.lines.map((line) => line.id)).toEqual(["L1"]);
    expect(bill.taxes.map((tax) => tax.id)).toEqual(["T1"]);
    expect(bill.unreadableRows).toEqual([]);

    response.result.taxes = [];
    expect(() => normalise(response)).toThrow(NotABillError);
  });

  it("normalises documented Parse result blocks and ignores after-due-date totals", () => {
    const bill = fallbackMarkdown(parseResponse);
    expect(bill).toMatchObject({
      source: "parse_fallback",
      printedTotal: { value: 15_400, confidence: 0 },
      lines: [
        { id: "L1", label: { value: "Energy charge" }, amount: { value: 10_000 }, quantityMilli: { value: 10_000 }, rateE4: { value: 100_000 } },
        { id: "L2", label: { value: "Meter rent" }, amount: { value: 1_200 }, quantityMilli: null, rateE4: null },
        { id: "L3", label: { value: "Meter rent" }, amount: { value: 1_200 }, quantityMilli: null, rateE4: null },
        { id: "L4", label: { value: "Fuel adjustment" }, amount: { value: 3_000 }, quantityMilli: { value: 10_000 }, rateE4: { value: 25_000 } },
      ],
      unreadableRows: [],
    });
    const report = runChecks(bill);
    expect(report.findings.map((finding) => finding.id)).toEqual(["duplicate:L2:L3", "quantity_rate:L4"]);
    expect(report.findings.every((finding) => finding.status === "confirm")).toBe(true);
  });

  it("accepts a charges column without treating the current-total row as a header", () => {
    const response = structuredClone(parseResponse);
    const table = response.documents[0].pages[0].blocks[1];
    table.text = table.text.replace("Amount (Rs.)", "Charges (Rs.)");
    const bill = fallbackMarkdown(response);
    expect(bill.printedTotal.value).toBe(15_400);
    expect(bill.lines).toHaveLength(4);
  });

  it("rejects Parse output without a readable current total", () => {
    const response = structuredClone(parseResponse);
    const blocks = response.documents[0].pages[0].blocks;
    blocks[1].text = blocks[1].text.replace("Total current charges", "Subtotal");
    expect(() => fallbackMarkdown(response)).toThrow(NotABillError);
  });

  it("accepts 'Current bill charges' as an explicit current total label", () => {
    const response = structuredClone(parseResponse);
    const blocks = response.documents[0].pages[0].blocks;
    blocks[1].text = blocks[1].text.replace("Total current charges", "Current bill charges");
    const bill = fallbackMarkdown(response);
    expect(bill.printedTotal.value).toBe(15_400);
    expect(bill.lines).toHaveLength(4);
    expect(bill.unreadableRows).toEqual([]);
  });

  it("marks unreadable rows in a no-header table and skips the sum check", () => {
    const response = structuredClone(parseResponse);
    const table = response.documents[0].pages[0].blocks[1];
    table.text = table.text
      .replace("<tr><th>Particulars</th><th>Quantity</th><th>Rate (Rs.)</th><th>Amount (Rs.)</th></tr>", "")
      .replace("<td>Meter rent</td><td></td><td></td><td>₹12.00</td>", "<td>Meter rent</td><td></td><td></td><td>unreadable</td>");
    const bill = fallbackMarkdown(response);
    expect(bill.lines).toHaveLength(3);
    expect(bill.unreadableRows).toHaveLength(1);
    const report = runChecks(bill);
    expect(report.checks.find((check) => check.check === "sum")).toMatchObject({ state: "skipped" });
  });

  it("marks plain-text rows without a money token as unreadable and skips the sum check", () => {
    const bill = fallbackMarkdown([
      "Current charges",
      "Bill number: 123456",
      "Energy charge ₹100.00",
      "Meter rent 12",
      "Fuel adjustment ₹30.00",
      "Amount payable after due date: ₹165.00",
      "Total current charges: ₹154.00",
    ].join("\n"));
    expect(bill.lines).toHaveLength(2);
    expect(bill.unreadableRows).toHaveLength(1);
    const report = runChecks(bill);
    expect(report.checks.find((check) => check.check === "sum")).toMatchObject({ state: "skipped" });
  });

  it("keeps metadata-style plain-text lines out of unreadable rows", () => {
    const bill = fallbackMarkdown([
      "Consumer no: 123456",
      "Energy charge ₹100.00",
      "Meter rent ₹12.00",
      "Total current charges: ₹112.00",
    ].join("\n"));
    expect(bill.unreadableRows).toEqual([]);
    const report = runChecks(bill);
    expect(report.checks.find((check) => check.check === "sum")).toMatchObject({ state: "passed" });
  });
});
