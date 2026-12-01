import { ApiError } from "@/lib/api";
import { apiErrorCode, payCountdown, printerChoiceMissing, usesShopPrices } from "@/lib/whoPrints";

describe("A3", () => {
  it("is priced by each shop", () => {
    expect(usesShopPrices([{ paper: "a4" }, { paper: "a3" }])).toBe(true);
    expect(usesShopPrices([{ paper: "a4" }])).toBe(false);
  });
});

describe("API answers", () => {
  it("treats a missing route as no printer choice, and nothing else", () => {
    expect(printerChoiceMissing(new ApiError(404, { error: "not_found" }))).toBe(true);
    expect(printerChoiceMissing(new ApiError(405, {}))).toBe(true);
    expect(printerChoiceMissing(new ApiError(404, { error: "order_not_found" }))).toBe(false);
    expect(printerChoiceMissing(new ApiError(400, { error: "invalid_express_files" }))).toBe(false);
    expect(printerChoiceMissing(new Error("offline"))).toBe(false);
  });

  it("reads the refusal code an ApiError carries", () => {
    expect(apiErrorCode(new ApiError(409, { error: "express_preview_required" }))).toBe("express_preview_required");
    expect(apiErrorCode({ code: "legacy" })).toBe("legacy");
    expect(apiErrorCode(null)).toBeNull();
  });
});

describe("A3 payment window", () => {
  it("counts down to payBy and stops at zero", () => {
    const now = Date.parse("2026-11-24T05:00:00.000Z");
    expect(payCountdown("2026-11-24T05:05:00.000Z", now)).toEqual({ label: "5:00", seconds: 300 });
    expect(payCountdown("2026-11-24T05:00:01.500Z", now)?.label).toBe("0:02");
    expect(payCountdown("2026-11-24T05:00:00.000Z", now)).toBeNull();
    expect(payCountdown(null, now)).toBeNull();
  });
});
