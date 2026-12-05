import { parsePickerResume, PICKER_RESUME_MAX_MS, resumeFor, resumeRoute, type PickerResumeRecord } from "@/lib/pickerResume";

const receipt: PickerResumeRecord = { kind: "express_receipt", orderId: "ord_1", userId: "u1", at: 1_000 };

describe("picker resume rules", () => {
  it("returns the record to the account that opened the picker, while it is recent", () => {
    expect(resumeFor(receipt, "u1", 1_000 + 60_000)).toEqual(receipt);
  });

  it("never takes another account, a signed-out phone or an old record back", () => {
    expect(resumeFor(receipt, "u2", 2_000)).toBeNull();
    expect(resumeFor(receipt, null, 2_000)).toBeNull();
    expect(resumeFor(receipt, "u1", 1_000 + PICKER_RESUME_MAX_MS + 1)).toBeNull();
    expect(resumeFor(receipt, "u1", 500)).toBeNull();
  });

  it("reads what it wrote and nothing malformed", () => {
    expect(parsePickerResume(JSON.stringify(receipt))).toEqual(receipt);
    const files = { kind: "express_files", fileIds: ["f1", 7, "f2"], planPreset: "whiteprint", userId: "u1", at: 5 };
    expect(parsePickerResume(JSON.stringify(files))).toEqual({ ...files, fileIds: ["f1", "f2"] });
    expect(parsePickerResume("{")).toBeNull();
    expect(parsePickerResume(JSON.stringify({ kind: "express_receipt", userId: "u1", at: 1 }))).toBeNull();
    expect(parsePickerResume(JSON.stringify({ kind: "other", userId: "u1", at: 1 }))).toBeNull();
    expect(parsePickerResume(null)).toBeNull();
  });
});

it("returns to the order for a receipt and to Files for documents", () => {
  expect(resumeRoute(receipt)).toEqual({ pathname: "/express/order/[id]", params: { id: "ord_1" } });
  expect(resumeRoute({ kind: "express_files", fileIds: [], planPreset: "blue_ink", userId: "u1", at: 1 })).toEqual({
    pathname: "/express",
    params: { plan: "blue_ink" },
  });
  expect(resumeRoute({ kind: "express_files", fileIds: [], planPreset: null, userId: "u1", at: 1 })).toEqual({ pathname: "/express" });
});
