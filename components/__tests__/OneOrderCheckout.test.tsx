import "react-native-gesture-handler/jestSetup";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Controls } from "@/components/oneOrder/Controls";
import { OrderSummary } from "@/components/oneOrder/OrderSummary";
import { Request } from "@/components/oneOrder/Request";
import { Pay } from "@/components/oneOrder/Pay";
import * as api from "@/lib/api";
import type { Detail } from "@/lib/oneRequest";
import { holdLegalLibrary } from "@/test/legalGate";
import { completedOrder, receivedOrder } from "@/test/receivedOrder";
import { renderScreen } from "@/test/renderScreen";
import { job, shop, waiting } from "@/test/serviceOrder";

jest.mock("@/hooks/useAppActive", () => ({ useAppActive: () => false }));
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => {} }));
const mockPush = jest.fn();
const mockRedirect = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: () => null },
  Redirect: ({ href }: { href: unknown }) => { mockRedirect(href); return null; },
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
    events: [{ id: "mine", kind: "message", mine: true, counterMinor: 29500, sentAt: end, text: "Counter · PHP 295.00" }],
  } };
  const payment = { held: false, methods: ["qr"], totalMinor: 29500, clientItemSubtotalMinor: 29500, deliveryFeeMinor: 0, dueMinor: 29500 };
  jest.spyOn(api, "listAddresses").mockResolvedValue([{ id: "home", label: "Home", addressLine: "Davao" } as api.ClientAddress]);
  jest.spyOn(api, "request").mockResolvedValueOnce({
    quoteId: "office", fulfillmentMode: "pickup", pickup: { kind: "office", name: "GRIDGO Office", readyAt: end }, payment, expiresAt: end,
  }).mockResolvedValueOnce({
    quoteId: "home", fulfillmentMode: "delivery", deliveryAddress: "Davao", expiresAt: end,
    payment: { ...payment, totalMinor: 36000, deliveryFeeMinor: 6500, dueMinor: 36000, methods: ["qr","cash"] },
  });
  await renderScreen(<Pay onSubmit={jest.fn()} onPlaced={jest.fn()} detail={detail} settings={{} as api.PlatformSettings} preferred="pickup"
    messageBox={() => null} refresh={jest.fn()} cancel={jest.fn()} busy={false} error="" />);
  expect(await screen.findByText("GRIDGO Office")).toBeTruthy();
  expect(screen.getByText("Your counter · ₱295")).toBeTruthy();
  expect(screen.queryByText(/PHP 295/)).toBeNull();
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

const end = "2099-01-02T00:00:00Z";
const express: Detail = { request: { job, shop, date: end }, deal: {
  ...waiting, mode: "now", status: "agreed", fileChecked: true, date: end, actionBy: "client",
  agreedMinor: 29500, expiresAt: end, acceptBy: end, acceptStartsAt: end, rush: false, fulfillmentModes: ["pickup"],
} };
const quote = {
  quoteId: "first", fulfillmentMode: "pickup", pickup: { kind: "shop", name: shop.name, readyAt: end }, expiresAt: end,
  payment: { held: false, methods: ["qr"], totalMinor: 29500, clientItemSubtotalMinor: 29500, deliveryFeeMinor: 0,
    dueMinor: 29500, expressConfirmation: "preview" },
};
const message = { kind: "message" as const, id: "question", sentAt: end, text: "Is the border OK?", mine: false };
const settings = {} as api.PlatformSettings;
const pay = (version: number) => <Pay onSubmit={jest.fn()} onPlaced={jest.fn()} detail={{ ...express, deal: {
  ...express.deal, version, events: Array.from({ length: version - 1 }, (_, i) => ({ ...message, id: String(i) })),
} }} settings={settings} preferred="pickup" timeLeft="4:52" messageBox={() => null}
  refresh={jest.fn()} cancel={jest.fn()} busy={false} error="" />;

it("shows the payment deadline and keeps checks only while the refreshed terms match", async () => {
  holdLegalLibrary();
  let resolve!: (value: unknown) => void;
  const pending = new Promise(done => { resolve = done; });
  jest.spyOn(api, "request").mockResolvedValueOnce(quote).mockReturnValueOnce(pending)
    .mockResolvedValueOnce({ ...quote, quoteId: "third", payment: { ...quote.payment, totalMinor: 34500, clientItemSubtotalMinor: 34500 } });
  const rendered = await renderScreen(pay(1));
  expect(screen.getByText("Time left to pay 4:52")).toBeTruthy();
  await fireEvent.press(await screen.findByText("Looks right"));
  await fireEvent.press(screen.getByText("I have the right to print this artwork"));
  const place = () => screen.getByText("Place order - Pickup");
  expect(place()).toBeEnabled();
  await rendered.rerender(pay(2));
  expect(screen.getByText(message.text)).toBeTruthy();
  expect(place()).toBeDisabled();
  await act(async () => { resolve({ ...quote, quoteId: "second" }); });
  expect(place()).toBeEnabled();
  await rendered.rerender(pay(3));
  expect(await screen.findByText("₱345")).toBeTruthy();
  expect(place()).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Looks right", checked: false })).toBeTruthy();
});

it("requires fresh voucher consent after a quote ID changes", async () => {
  holdLegalLibrary();
  const changed = { ...quote, priceChange: { reason: "voucher_unavailable", previousPrintMinor: 27000, printMinor: 29500 } };
  jest.spyOn(api, "request").mockResolvedValueOnce(changed).mockResolvedValueOnce({ ...changed, quoteId: "second" });
  const rendered = await renderScreen(pay(1));
  await fireEvent.press(await screen.findByText(/I agree to the new total/));
  await rendered.rerender(pay(2));
  expect(await screen.findByText("Confirm the new total.")).toBeTruthy();
});

it("lets the client reply to the latest shop message after acceptance", async () => {
  holdLegalLibrary();
  const initial = { ...express, deal: { ...express.deal, events: [{ ...message, id: "old", text: "Old question" }, message] } };
  const reply = { ...message, id: "reply", mine: true, text: "Yes" };
  const call = jest.spyOn(api, "request").mockResolvedValueOnce(quote)
    .mockResolvedValueOnce({ deal: { ...initial.deal, version: 2, events: [...initial.deal.events, reply] } })
    .mockResolvedValueOnce({ ...quote, quoteId: "second" });
  await renderScreen(<Request id={waiting.id} initial={initial} next={jest.fn()} preferred="pickup" settings={settings} />);
  expect(await screen.findByText("Looks right")).toBeTruthy();
  expect(screen.queryByText("Old question")).toBeNull();
  expect(screen.getByText(message.text)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("Message " + shop.name), "Yes");
  await fireEvent.press(screen.getByLabelText("Send message"));
  expect(await screen.findByText("Yes")).toBeTruthy();
  expect(JSON.parse(String(call.mock.calls[1][1]?.body))).toMatchObject({ action: "message", text: "Yes", expectedVersion: 1 });
});

it.each(["waiting", "agreed"] as const)("asks once before cancelling a %s request", async status => {
  holdLegalLibrary();
  const initial = { ...express, deal: { ...express.deal, status } };
  const call = jest.spyOn(api, "request");
  if (status === "agreed") call.mockResolvedValueOnce(quote);
  call.mockResolvedValueOnce({ deal: { ...initial.deal, status: "cancelled", version: 2 } });
  await renderScreen(<Request id={waiting.id} initial={initial} next={jest.fn()} preferred="pickup" settings={settings} />);
  if (status === "agreed") await screen.findByText("Looks right");
  call.mockClear();

  await fireEvent.press(screen.getByText("Cancel request"));
  expect(screen.getByText("Cancel this request?")).toBeTruthy();
  await fireEvent.press(screen.getByText("Keep request"));
  expect(screen.queryByText("Cancel this request?")).toBeNull();
  expect(call).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText("Cancel request"));
  expect(call).not.toHaveBeenCalled();
  const dialog = within(screen.getByTestId("confirmation-dialog"));
  await fireEvent.press(dialog.getByRole("button", { name: "Cancel request" }));
  expect(await screen.findByText("Request cancelled")).toBeTruthy();
  expect(call).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(call.mock.calls[0][1]?.body))).toEqual({ action: "cancel", expectedVersion: 1 });
});

it.each([
  ["qr", "lost"], ["cash", "lost"], ["qr", "received"], ["cash", "received"],
] as const)("opens the correct Express step for %s when the checkout answer is %s", async (method, outcome) => {
  mockRedirect.mockClear();
  holdLegalLibrary();
  const both = { ...quote, payment: { ...quote.payment, methods: ["cash", "qr"] } };
  const recovered = { ...express, deal: { ...express.deal, status: "ordered", orderId: "placed", version: 2 } };
  const call = jest.spyOn(api, "request").mockResolvedValueOnce(both)
    .mockResolvedValueOnce(express); // checkout verifies the agreement
  if (outcome === "lost") call.mockRejectedValueOnce(new Error("lost checkout response")).mockResolvedValueOnce(recovered);
  else call.mockResolvedValueOnce({ orderId: "placed", express: true });
  await renderScreen(<Request id={waiting.id} initial={express} next={jest.fn()} preferred="pickup" settings={settings} />);
  await fireEvent.press(await screen.findByText(method === "qr" ? "QR / e-wallet" : "Pay cash on counter"));
  await fireEvent.press(screen.getByText("Looks right"));
  await fireEvent.press(screen.getByText("I have the right to print this artwork"));
  await fireEvent.press(screen.getByText("Place order - Pickup"));
  await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith({
    pathname: "/express/order/[id]",
    params: method === "qr" ? { id: "placed", receipt: "1" } : { id: "placed" },
  }));
  const writes = call.mock.calls.filter(([path]) => path.endsWith("/checkout"));
  expect(writes).toHaveLength(1);
  expect(JSON.parse(String(writes[0][1]?.body)).payment).toEqual({ method });
});
