import { describe, expect, it } from "vitest";
import { formatPaise, parsePaise } from "@/lib/money";

describe("money", () => {
  it.each([
    ["₹1,23,456.78", 12_345_678],
    ["Rs. 12,345.6", 1_234_560],
    ["-₹0.50", -50],
    ["(Rs 2.05)", -205],
    ["12.34 CR", -1234],
    [".5", 50],
  ])("parses %s into paise", (raw, expected) => {
    expect(parsePaise(raw)).toBe(expected);
  });

  it.each(["", "Rs", "1.234", "12-34", "₹1,2,3x", "₹90071992547410.00"]) (
    "rejects invalid or unsafe value %s",
    (raw) => {
      expect(parsePaise(raw)).toBeNull();
    },
  );

  it.each([
    [0, "₹0.00"],
    [12345678, "₹1,23,456.78"],
    [-205, "-₹2.05"],
  ])("formats %i paise as %s", (paise, expected) => {
    expect(formatPaise(paise)).toBe(expected);
  });

  it("rejects non-integer and unsafe paise", () => {
    expect(() => formatPaise(1.5)).toThrow(RangeError);
    expect(() => formatPaise(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });
});
