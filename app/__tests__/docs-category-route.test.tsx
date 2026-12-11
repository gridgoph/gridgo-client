import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import CategoryScreen from "@/app/request/[category]";
import ChooseCategoryScreen from "@/app/request/category";
import { clearProductCategoryCache } from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
let mockCategory = "document_publication";

jest.mock("expo-router", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require("react-native");
  return {
    Redirect: ({ href }: { href: string }) => <Text testID="redirect-href">{href}</Text>,
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }),
    useLocalSearchParams: () => ({ category: mockCategory }),
    useFocusEffect: () => undefined,
  };
});

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  const { PRODUCT_CATEGORY_SEED: seed } = jest.requireActual("@/data/productCategories");
  return {
    ...actual,
    getProductCategories: jest.fn(async () => seed),
    productCategoriesNow: jest.fn(() => seed),
    catalogBoardPage: jest.fn(async () => ({ shops: [] })),
    getCatalogShop: jest.fn(),
  };
});

beforeEach(() => {
  mockPush.mockClear();
  mockCategory = "document_publication";
  clearProductCategoryCache();
});

// One press per file (last test): verifies both Docs entry points land on /docs.
it("redirects direct visits to /request/document_publication to /docs", async () => {
  await renderScreen(<CategoryScreen />);
  expect(screen.getByTestId("redirect-href").props.children).toBe("/docs");
});

it("routes Documents & publications from the category picker to /docs", async () => {
  await renderScreen(<ChooseCategoryScreen />);
  const docsCard = await screen.findByText("Documents & publications");
  fireEvent.press(docsCard);
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/docs"));
});
