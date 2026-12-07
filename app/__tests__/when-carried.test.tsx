import { screen } from "@testing-library/react-native";

import WhenScreen from "@/app/request/when";
import { carriedFromExpressLine } from "@/lib/howSoon";
import { clearMatchPrefetch } from "@/lib/matchPrefetch";
import { useCart } from "@/store/cart";
import { useReorderJob } from "@/store/reorderJob";
import { renderScreen } from "@/test/renderScreen";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  deadlineDays: jest.fn(() => new Promise(() => {})),
  matchShop: jest.fn(() => new Promise(() => {})),
}));
jest.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ subcategory: "document_printing", category: "document_publication" }),
}));

beforeEach(() => {
  clearMatchPrefetch();
  useCart.setState({ cartId: null, cart: null, hydrated: true, loading: false, busy: false, error: null });
});

const carry = (from?: "express") =>
  useReorderJob.getState().start({
    subcategory: "document_printing",
    answers: { quantity: 1, pricingUnit: "per_page", packageQty: null, options: [], measurement: null, measureUnit: null },
    files: [{ fileId: "f1", name: "a.pdf", contentType: "application/pdf" }],
    lineId: null,
    artworkNote: null,
    from,
    carriedLine: from ? carriedFromExpressLine(1, false) : null,
  });

// After "Order the regular way", the first regular screen says what came along.
it("says on the date step what came along from Express and what is asked again", async () => {
  carry("express");
  await renderScreen(<WhenScreen />);

  expect(screen.getByTestId("carried-from-express").props.children).toBe(carriedFromExpressLine(1, false));
});

it("says nothing of Express on an ordinary reorder", async () => {
  carry();
  await renderScreen(<WhenScreen />);

  expect(screen.queryByTestId("carried-from-express")).toBeNull();
});
