import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { acceptedA3Order } from "@/test/expressOrderA3";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: jest.fn(), replace: jest.fn(), canGoBack: () => true };
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_a3" }),
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  listOrderRefunds: jest.fn(async () => []),
}));

const FRONT = "https://www.canva.com/design/DAFront01/view";
const BACK = "https://www.canva.com/design/DABack002/view";

function order(links: api.ArtworkLink[]): api.Order {
  const base = acceptedA3Order({ status: "picked_up", paymentTiming: "checkout", payBy: null }, "issue_window_open");
  const items = (base.productionItems ?? [{}]) as api.ProductionItem[];
  return {
    ...base,
    fulfillmentMode: "pickup",
    rated: true,
    productionItems: items.map((item, index) => ({ ...item, artworkLinks: index === 0 ? links : [] })),
  } as api.Order;
}

// Review of #594 (F2): the client sees the links that went with the order, each told apart by its address.
it("lists the design links that went with the files", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(
    order([
      { formatCode: "canva_link", url: FRONT },
      { formatCode: "canva_link", url: BACK },
    ]),
  );
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Design links")).toBeTruthy();
  expect(screen.getByText("Sent to the shop with your files.")).toBeTruthy();
  expect(screen.getByLabelText(/Canva link: canva\.com\/design\/DAFront01\/view/)).toBeTruthy();
  expect(screen.getByLabelText(/Canva link: canva\.com\/design\/DABack002\/view/)).toBeTruthy();
});
