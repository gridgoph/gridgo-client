import { act, renderHook } from "@testing-library/react-native";

import { useReorder } from "@/hooks/useReorder";
import { rememberOrder } from "@/store/oneOrders";
import { usePlatformSettings } from "@/store/platformSettings";
import { useHowSoon } from "@/store/howSoon";
import { useReorderJob } from "@/store/reorderJob";
import { CURRENT_FLOW_ORDER, REORDER_TREE, resetReorder } from "@/test/reorderFixtures";
import { setFlows } from "@/test/flowSwitches";
import { placeFor, useOrderResume } from "@/store/orderResume";
import { useSession } from "@/store/session";

const mockPush = jest.fn();

jest.mock("expo-router", () =>
  jest.requireActual("@/test/reorderFixtures").reorderRouter((href: unknown) => mockPush(href)),
);
jest.mock("@/lib/api", () => jest.requireActual("@/test/reorderFixtures").reorderApiMock());

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const DOCS_TREE = [
  ...REORDER_TREE,
  { code: "document_publication", subcategories: [{ code: "document_printing", name: "Document printing", productFamilyIds: [] }] },
];

const DOCS_ORDER = {
  ...CURRENT_FLOW_ORDER,
  id: "ord_docs",
  title: "Thesis",
  productionItems: [{ ...CURRENT_FLOW_ORDER.productionItems![0], subcategoryCode: "document_printing", itemName: "Documents" }],
};

beforeEach(() => {
  mockPush.mockClear();
  resetReorder();
  api.getProductCategories.mockResolvedValue(DOCS_TREE);
  useHowSoon.setState({ answer: "soon", prepared: null });
});

async function reorder(order: typeof DOCS_ORDER) {
  const { result } = await renderHook(() => useReorder());
  await act(() => result.current.reorder(order as never));
}

it("asks how soon before repeating a document order, with the past job prepared for the regular answer", async () => {
  await reorder(DOCS_ORDER);

  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/request/how-soon", params: {} });
  // A fresh question: no earlier answer drawn, and this job is what "Plan it for later" continues.
  expect(useHowSoon.getState()).toMatchObject({
    answer: null,
    prepared: { category: "document_publication", subcategory: "document_printing" },
  });
  expect(useReorderJob.getState().job).toMatchObject({ subcategory: "document_printing", lineId: null });
});

it("keeps how each file was printed, for an answer of as soon as possible", async () => {
  const item = { ...DOCS_ORDER.productionItems[0], artworkAttachments: [{ kind: "file", fileId: "f_doc" }] };
  const setting = { fileId: "f_doc", copies: 2, paper: "a4" };
  await reorder({ ...DOCS_ORDER, productionItems: [item], expressOrder: { printSettings: [setting] } } as never);
  expect(useReorderJob.getState().job?.prints).toEqual([{ fileId: "f_doc", setting }]);
});

it("repeats any other product straight into the date step, as before", async () => {
  await reorder(CURRENT_FLOW_ORDER as never);

  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/request/when",
    params: { subcategory: "flyers", category: "marketing_collateral" },
  });
  expect(useHowSoon.getState().answer).toBe("soon");
});

it("only restores a linked request when the unified flow is enabled", async () => {
  const before = usePlatformSettings.getState().settings;
  rememberOrder(DOCS_ORDER.id, "original");
  try {
    usePlatformSettings.setState({ settings: { ...before, oneOrderFlow: { enabled: true } } as import("@/lib/api").PlatformSettings });
    await reorder(DOCS_ORDER);
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/services", params: { requestId: "original", one: "1", repeat: DOCS_ORDER.id } });
    usePlatformSettings.setState({ settings: null });
    await reorder(DOCS_ORDER);
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: "/request/how-soon", params: {} });
  } finally {
    usePlatformSettings.setState({ settings: before });
  }
});

describe("an older order reordered in the one order flow", () => {
  beforeEach(() => {
    useOrderResume.getState().reset();
    setFlows({ one: true });
  });
  afterEach(() => setFlows({}));

  it("starts Documents with the files of that order, for this client only", async () => {
    await reorder({ ...DOCS_ORDER, id: "ord_before_the_flow" });
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/services", params: { category: "document_publication", resume: "1" } });
    const place = placeFor(useSession.getState().user!.id);
    expect(place).toMatchObject({ draft: { product: "ap_document_printing", step: "files" } });
    expect(place && "draft" in place && place.draft.fileIds.length).toBeGreaterThan(0);
    expect(placeFor("someone_else")).toBeNull();
  });

  it("opens the category for any other product, never the date step", async () => {
    await reorder(CURRENT_FLOW_ORDER as never);
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/services", params: { category: "marketing_collateral" } });
  });
});
