import { act, renderHook } from "@testing-library/react-native";

import { useReorder } from "@/hooks/useReorder";
import { useHowSoon } from "@/store/howSoon";
import { useReorderJob } from "@/store/reorderJob";
import { CURRENT_FLOW_ORDER, REORDER_TREE, resetReorder } from "@/test/reorderFixtures";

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

it("repeats any other product straight into the date step, as before", async () => {
  await reorder(CURRENT_FLOW_ORDER as never);

  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/request/when",
    params: { subcategory: "flyers", category: "marketing_collateral" },
  });
  expect(useHowSoon.getState().answer).toBe("soon");
});
