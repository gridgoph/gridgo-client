import {
  SERVICE_FEE_EXPLAINER,
  expressShowsServiceFee,
  formatServiceFeeRate,
  serviceFeeLabel,
  serviceFeeVisibleToClient,
  showsServiceFee,
} from "@/lib/serviceFee";

describe("formatServiceFeeRate", () => {
  it("reads the live rate rather than a hardcoded 3%", () => {
    expect(formatServiceFeeRate(300)).toBe("3%");
    expect(formatServiceFeeRate(1000)).toBe("10%");
    expect(formatServiceFeeRate(1250)).toBe("12.5%");
    expect(formatServiceFeeRate(0)).toBe("0%");
  });
});

describe("serviceFeeLabel", () => {
  it("names the fee and the rate Operations set", () => {
    expect(serviceFeeLabel(300)).toBe("Service fee · 3%");
    expect(serviceFeeLabel(null)).toBe("Service fee");
  });
});

describe("showsServiceFee", () => {
  it("requires a positive snapshotted amount, even with a rate", () => {
    expect(showsServiceFee({ serviceFeeRateBps: 1000 })).toBe(false);
    expect(showsServiceFee({ serviceFeeMinor: 0, serviceFeeRateBps: 1000 })).toBe(false);
    expect(showsServiceFee({ serviceFeeMinor: 400 })).toBe(true);
    expect(showsServiceFee({})).toBe(false);
  });
});

describe("serviceFeeVisibleToClient", () => {
  it("hides when Operations has turned the fee off", () => {
    expect(serviceFeeVisibleToClient({ serviceFeeVisibleToClient: false })).toBe(false);
    expect(serviceFeeVisibleToClient({ serviceFeeVisibleToClient: true })).toBe(true);
    // An older payload without the flag keeps the fee named.
    expect(serviceFeeVisibleToClient({})).toBe(true);
  });

  it("names nothing before settings are read, since the switch may be off", () => {
    expect(serviceFeeVisibleToClient(null)).toBe(false);
    expect(serviceFeeVisibleToClient(undefined)).toBe(false);
  });
});

describe("expressShowsServiceFee", () => {
  // 7AF18935 (captain, 10 Dec 2026): Express names the fee whatever the client switch says.
  it("names a fee above zero, and takes no settings at all", () => {
    expect(expressShowsServiceFee(50)).toBe(true);
    expect(expressShowsServiceFee.length).toBe(1);
  });

  it("names no zero or unknown fee", () => {
    expect(expressShowsServiceFee(0)).toBe(false);
    expect(expressShowsServiceFee(null)).toBe(false);
    expect(expressShowsServiceFee(undefined)).toBe(false);
  });
});

describe("SERVICE_FEE_EXPLAINER", () => {
  it("says where the fee goes", () => {
    expect(SERVICE_FEE_EXPLAINER).toBe(
      "The fee directly goes into improving app operations and customer care.",
    );
  });
});
