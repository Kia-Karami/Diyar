import { describe, expect, it } from "vitest";
import { convertDigits, VERSION } from "../src/index.js";

describe("convertDigits", () => {
  it("converts Latin digits to Persian", () => {
    expect(convertDigits("1403/05/12")).toBe("۱۴۰۳/۰۵/۱۲");
  });

  it("converts Persian digits to Latin", () => {
    expect(convertDigits("۰۱۲۳۴۵۶۷۸۹", "latin")).toBe("0123456789");
  });

  it("converts Arabic-Indic digits to Persian", () => {
    expect(convertDigits("٠١٢٣", "persian")).toBe("۰۱۲۳");
  });

  it("keeps non-digit characters", () => {
    expect(convertDigits("Diyar 2026", "persian")).toBe("Diyar ۲۰۲۶");
  });

  it("has a version", () => {
    expect(VERSION).toBeTypeOf("string");
  });
});
