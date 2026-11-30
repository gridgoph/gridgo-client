import { DOCS_CATEGORY, docsBoards, expressShop } from "@/test/docsPageFixtures";

/**
 * The Docs page screen (32D616D3). A test file mocks `expo-router` with
 * `docsRouter`, `@/lib/api` with `docsApiMock` and `@/lib/shopBoards` with
 * `docsBoardsMock` (jest hoists mocks per file).
 */
export function docsRouter(push: (href: unknown) => void) {
  const router = { push, replace: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: () => true };
  return {
    router,
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { useEffect } = require("react");
      useEffect(effect, [effect]);
    },
  };
}

export function docsApiMock() {
  const actual = jest.requireActual("@/lib/api");
  const soon = new Date(Date.now() + 9.5 * 60_000).toISOString();
  return {
    ...actual,
    productCategoriesNow: jest.fn(() => [DOCS_CATEGORY]),
    getProductCategories: jest.fn(async () => [DOCS_CATEGORY]),
    listAddresses: jest.fn(async () => [
      { id: "addr_1", isDefault: true, point: { lat: 7.06, lng: 125.6 }, addressLine: "Sample Dorm", label: "Sample Dorm" },
    ]),
    listExpressShops: jest.fn(async () => [expressShop("user_shop_a", soon), expressShop("user_shop_b", soon)]),
    recordFunnel: jest.fn(async () => undefined),
  };
}

export function docsBoardsMock() {
  const actual = jest.requireActual("@/lib/shopBoards");
  return {
    ...actual,
    loadCategoryBoards: jest.fn(async () => ({ categoryCode: "document_publication", shops: [], boards: docsBoards(), unreadable: [] })),
  };
}
