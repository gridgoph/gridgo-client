import "react-native-gesture-handler/jestSetup";
import { fireEvent, screen } from "@testing-library/react-native";
import { Controls } from "@/components/oneOrder/Controls";
import { OrderSummary } from "@/components/oneOrder/OrderSummary";
import { Pay } from "@/components/oneOrder/Pay";
import * as api from "@/lib/api";
import type { Detail } from "@/lib/oneRequest";
import { holdLegalLibrary } from "@/test/legalGate";
import { completedOrder, receivedOrder } from "@/test/receivedOrder";
import { renderScreen } from "@/test/renderScreen";
import { job, shop, waiting } from "@/test/serviceOrder";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: () => null },
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

afterEach(() => jest.restoreAllMocks());

it("shows only a returned finishing price for the exact option and control", async () => {
  await renderScreen(<Controls job={job} change={jest.fn()} prices={[
    { controlKey: "size", optionId: "a4", fromMinor: 2000 },
    { controlKey: "other", optionId: "a5", fromMinor: 1000 },
    { controlKey: "size", optionId: "a5", fromMinor: null },
  ]} />);
  expect(screen.getAllByText(/from \+/)).toHaveLength(1);
  expect(screen.getByText("from +₱20")).toBeTruthy();
});

it("uses the office quote for dated pickup and replaces the total and methods on delivery", async () => {
  holdLegalLibrary();
  const end = "2099-01-01T00:00:00Z";
  const detail: Detail = { request: { job, shop, date: end }, deal: {
    ...waiting, mode: "dated", status: "agreed", fileChecked: true, date: end, actionBy: "client",
    agreedMinor: 29500, expiresAt: end, acceptBy: end, acceptStartsAt: end, rush: false, fulfillmentModes: ["delivery","pickup"],
  } };
  const payment = { held: false, methods: ["qr"], totalMinor: 29500, clientItemSubtotalMinor: 29500, deliveryFeeMinor: 0, dueMinor: 29500 };
  jest.spyOn(api, "listAddresses").mockResolvedValue([{ id: "home", label: "Home", addressLine: "Davao" } as api.ClientAddress]);
  jest.spyOn(api, "request").mockResolvedValueOnce({
    quoteId: "office", fulfillmentMode: "pickup", pickup: { kind: "office", name: "GRIDGO Office", readyAt: end }, payment, expiresAt: end,
  }).mockResolvedValueOnce({
    quoteId: "home", fulfillmentMode: "delivery", deliveryAddress: "Davao", expiresAt: end,
    payment: { ...payment, totalMinor: 36000, deliveryFeeMinor: 6500, dueMinor: 36000, methods: ["qr","cash"] },
  });
  await renderScreen(<Pay detail={detail} settings={{} as api.PlatformSettings} preferred="pickup"
    refresh={jest.fn()} cancel={jest.fn()} busy={false} error="" />);
  expect(await screen.findByText("GRIDGO Office")).toBeTruthy();
  expect(screen.queryByText("Pay cash on counter")).toBeNull();
  expect(screen.getByText("Place order - Pickup")).toBeDisabled();
  expect(screen.getByText("Confirm you have the right to print this artwork.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("radio", { name: "Delivery" }));
  expect(await screen.findByText("₱360")).toBeTruthy();
  expect(screen.getByText("Cash on delivery")).toBeTruthy();
  expect(screen.queryByText("GRIDGO Office")).toBeNull();
});

it("never shows a delivery credential as a pickup code and reorders from the original request", async () => {
  const delivery = receivedOrder({ fulfillmentMode: "delivery" });
  const rendered = await renderScreen(<OrderSummary order={delivery} request="prior" otp="001122" />);
  expect(screen.queryByText("001122")).toBeNull();
  const complete = completedOrder();
  await rendered.rerender(<OrderSummary order={complete} request="prior" />);
  await fireEvent.press(screen.getByText("Reorder"));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/services", params: { one: "1", requestId: "prior", repeat: complete.id } });
});

it("preserves leading zeroes only while a pickup credential is valid", async () => {
  const pickup = receivedOrder({ fulfillmentMode: "pickup", state: "awaiting_collection" });
  const rendered = await renderScreen(<OrderSummary order={pickup} request="prior" otp="001122" />);
  expect(screen.getByLabelText("0 0 1 1 2 2")).toBeTruthy();
  await rendered.rerender(<OrderSummary order={completedOrder()} request="prior" otp="001122" />);
  expect(screen.queryByText("001122")).toBeNull();
});
