import { describe, expect, it } from "vitest";
import { validateWording } from "@/lib/words/validate";

describe("validateWording", () => {
  it("accepts plain wording that includes the disputed placeholder", () => {
    const wording = "Please recheck this charge. The difference is {DISPUTED}.";
    expect(validateWording(wording)).toBe(wording);
  });

  it("rejects digits from any script", () => {
    expect(validateWording("Please check 2 entries. The difference is {DISPUTED}." )).toBeNull();
    expect(validateWording("कृपया १२ मदें जाँचें। अंतर {DISPUTED} है।")).toBeNull();
    expect(validateWording("Please check Ⅳ entries. The difference is {DISPUTED}." )).toBeNull();
  });

  it("rejects listed number words and unknown placeholders", () => {
    for (const word of ["hundred", "thousand", "lakh", "crore", "सौ", "हज़ार", "लाख", "करोड़"]) {
      expect(validateWording(`Please say ${word}. The difference is {DISPUTED}.`)).toBeNull();
    }
    expect(validateWording("Please check {AMOUNT}. The difference is {DISPUTED}." )).toBeNull();
  });

  it("requires the disputed placeholder and rejects long or markdown text", () => {
    expect(validateWording("Please check this amount again.")).toBeNull();
    expect(validateWording(`${"a".repeat(300)} {DISPUTED}`)).toBeNull();
    expect(validateWording("**Please recheck this charge.** The difference is {DISPUTED}." )).toBeNull();
    expect(validateWording("*Please recheck this charge.* The difference is {DISPUTED}." )).toBeNull();
  });

  it("rejects more than two sentences", () => {
    expect(validateWording("Please recheck this. The difference is {DISPUTED}. Thank you.")).toBeNull();
  });
});
