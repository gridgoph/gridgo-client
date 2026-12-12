import { screen } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import * as api from "@/lib/api";
import { acceptFirstOrder, seedRequest, SHOP_A } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: jest.fn(), replace: jest.fn(), canGoBack: () => true };
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_1" }),
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  listOrderRefunds: jest.fn(async () => []),
  getSettings: jest.fn(async () => ({ deliveryFeeBands: [] })),
}));

// DCF1099B / gridgo-client#479: after Send the shop has a minute, and the client pays only after it accepts.
it("waits on the shop with its minute, the steps, Message and Call, and Pay shut", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(acceptFirstOrder());
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText(`Asking ${SHOP_A.name}`)).toBeTruthy();
  expect(screen.getByText("Nearby · ★ 4.8")).toBeTruthy();
  expect(screen.getByLabelText(/^0:4\d left$/)).toBeTruthy();
  expect(screen.getByLabelText("Sent to the shop, done")).toBeTruthy();
  expect(screen.getByLabelText("Shop is checking your files, now")).toBeTruthy();
  expect(screen.getByLabelText("You pay once they accept, next")).toBeTruthy();
  expect(screen.getByText(/We send it to the next nearest open shop automatically\. Nothing is charged\.$/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Message Lantaw" })).toBeTruthy();
  // Calling is not built yet (2F969819): Call stays off and says so.
  expect(screen.getByRole("button", { name: "Call" }).props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText("Calls come in a later update")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pay · after they accept" }).props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByRole("button", { name: "Cancel request" })).toBeTruthy();
  // No manual file check any more (item 9).
  expect(screen.queryByText(/GRIDGO checks your files/)).toBeNull();
});

// Review F5: a knocked shop's order is for that shop only (gridgo-api S4), so
// the wait never promises a move to the next shop; it uses the Q8/Q11 words.
it("never promises the next shop on an order a knocked shop's yes made", async () => {
  seedRequest();
  jest.mocked(api.getOrder).mockResolvedValue(acceptFirstOrder({}, { fromKnock: true }));
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText(`Asking ${SHOP_A.name}`)).toBeTruthy();
  expect(screen.getByText(/or they say no\? Try another shop or order the regular way\. Nothing is charged\.$/)).toBeTruthy();
  expect(screen.queryByText(/next nearest open shop/)).toBeNull();
});
