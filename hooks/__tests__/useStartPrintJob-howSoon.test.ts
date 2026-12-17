import { renderHook } from "@testing-library/react-native";

import { useStartPrintJob } from "@/hooks/useStartPrintJob";
import { useHowSoon } from "@/store/howSoon";
import { useJobDeadline } from "@/store/jobDeadline";
import { setFlows } from "@/test/flowSwitches";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  listAddresses: jest.fn(async () => []),
  recordFunnel: jest.fn(async () => undefined),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  mockPush.mockClear();
  api.recordFunnel.mockClear();
  useHowSoon.setState({ answer: "regular", prepared: { category: "x", subcategory: "y" } });
});

// Home search, the category picker and the Docs category page all start a
// product through this hook: plain document printing asks how soon first.
it("asks how soon before document printing, once, with a fresh answer", async () => {
  const { result } = await renderHook(() => useStartPrintJob());
  result.current("document_publication", "document_printing");

  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/request/how-soon", params: {} });
  expect(useHowSoon.getState()).toMatchObject({ answer: null, prepared: null });
  // Nothing of the regular job starts until the client answers.
  expect(api.recordFunnel).not.toHaveBeenCalled();
});

it("starts every other product on the date step, unchanged", async () => {
  useJobDeadline.getState().set("2026-12-20T02:00:00.000Z");
  const { result } = await renderHook(() => useStartPrintJob());
  result.current("document_publication", "booklets");

  expect(mockPush).toHaveBeenCalledWith({ pathname: "/request/when", params: { subcategory: "booklets", category: "document_publication" } });
  expect(api.recordFunnel).toHaveBeenCalledWith({ kind: "product_viewed", productCode: "booklets" });
  // A new job drops the last job's date, as it always has.
  expect(useJobDeadline.getState().by).toBeNull();
  expect(useHowSoon.getState().answer).toBe("regular");
});

// Home search, "See all", the picker, the Docs rows and a category page in the one flow.
it.each([
  ["document_publication", "document_printing", { category: "document_publication", product: "ap_document_printing" }],
  ["specialized_prototyping", "blueprint_cad_plotting", { category: "specialized_prototyping", product: "ap_plans" }],
  ["marketing_collateral", "flyers", { category: "marketing_collateral" }],
])("starts %s / %s in the one order flow", async (category, subcategory, params) => {
  setFlows({ one: true });
  const { result } = await renderHook(() => useStartPrintJob());
  result.current(category, subcategory);
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/services", params });
  setFlows({});
});

it("keeps the date step with every flow switch off", async () => {
  setFlows({});
  const { result } = await renderHook(() => useStartPrintJob());
  result.current("marketing_collateral", "flyers");
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/request/when", params: { subcategory: "flyers", category: "marketing_collateral" } });
});
