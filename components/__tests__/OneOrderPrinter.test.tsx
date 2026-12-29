import { act, fireEvent, screen } from "@testing-library/react-native";
import { PanResponder, type GestureResponderEvent, type PanResponderGestureState } from "react-native";
import { Priorities } from "@/components/oneOrder/Priorities";
import { PrinterStep, type MapProps } from "@/components/oneOrder/Printer";
import { useOneQuote } from "@/hooks/useOneQuote";
import { usePriorities } from "@/store/priorities";
import { renderScreen } from "@/test/renderScreen";
import { job, shop } from "@/test/serviceOrder";

jest.mock("@/hooks/useOneQuote", () => ({ useOneQuote: jest.fn() }));
jest.mock("@/components/express/PrinterMap", () => ({ PrinterMap: () => null }));
jest.mock("@/components/express/PrinterStep", () => ({
  Chip: ({ label, onPress }: { label: string; onPress: () => void }) => {
    const { Text } = jest.requireActual("react-native");
    return <Text onPress={onPress}>{label}</Text>;
  },
}));
jest.mock("@/components/Sheet", () => ({ Sheet: ({ children, open }: { children: unknown; open: boolean }) => open ? children : null }));
afterEach(() => jest.restoreAllMocks());

it("keeps the same drag responder through moves and saves the new ranking", async () => {
  const create = jest.spyOn(PanResponder, "create");
  const save = jest.spyOn(usePriorities.getState(), "save").mockResolvedValue(true);
  await renderScreen(<Priorities ranking={["speed","distance","quality","cost"]} close={jest.fn()} saved={jest.fn()} />);
  const handles = create.mock.calls.filter(([h]) => h.onPanResponderTerminationRequest);
  const bottom = handles.at(-1)![0];
  const event = {} as GestureResponderEvent;
  const initial = create.mock.calls.length;
  for (const dy of [-7, -50, -210]) {
    await act(() => { bottom.onPanResponderMove!(event, { dy } as PanResponderGestureState); });
  }
  expect(create.mock.calls).toHaveLength(initial);
  await act(() => { bottom.onPanResponderRelease!(event, { dy: -210 } as PanResponderGestureState); });
  await fireEvent.press(screen.getByText("Save and update my pick"));
  expect(save).toHaveBeenCalledWith(["cost","speed","distance","quality"]);
});

it("refreshes a refused offer and states both server prices before another Send", async () => {
  const retry = jest.fn();
  const send = jest.fn((_printer, changed) => changed());
  const props: MapProps = {
    job, timing: { mode: "dated", date: "2099-01-01" }, update: jest.fn(), prefer: jest.fn(), send, admin: jest.fn(),
    fallback: jest.fn(), destination: "pickup", clearError: jest.fn(),
    filters: { place: { lat: 7, lng: 125, label: "Home", addressId: null }, verifiedOnly: false },
  };
  function quote(totalMinor: number) {
    const printer = { ...shop, selectionToken: "offer-" + totalMinor, price: { ...shop.price, totalMinor } };
    jest.mocked(useOneQuote).mockReturnValue({
      fresh: true, retry, loading: false, admin: undefined, error: "",
      data: { shops: [printer], pick: { supplierId: printer.supplierId, reason: "Nearest" } },
    });
  }
  quote(30850);
  const rendered = await renderScreen(<PrinterStep {...props} />);
  await fireEvent.press(screen.getByText("Send order to " + shop.name));
  expect(retry).toHaveBeenCalledTimes(1);
  quote(45000);
  await rendered.rerender(<PrinterStep {...props} />);
  expect(screen.getByText("The price changed from ₱308.50 to ₱450. Check it before you send.")).toBeTruthy();
  expect(send).toHaveBeenCalledTimes(1);
});

it.each([
  { pickup: null, deliveryAvailable: true, shown: "Deliver", hidden: "Pick up", destination: "pickup" as const },
  { pickup: "office", deliveryAvailable: false, shown: "Pick up", hidden: "Deliver", destination: "delivery" as const },
])("only offers $shown when the preferred method is unavailable", async ({ pickup, deliveryAvailable, shown, hidden, destination }) => {
  const printer = { ...shop, pickup, deliveryAvailable, selectionToken: "offer" };
  jest.mocked(useOneQuote).mockReturnValue({
    fresh: true, retry: jest.fn(), loading: false, admin: undefined, error: "",
    data: { shops: [printer], pick: { supplierId: printer.supplierId, reason: "Nearest" } },
  });
  const prefer = jest.fn();
  await renderScreen(<PrinterStep job={job} timing={{ mode: "dated", date: "2099-01-01" }}
    update={jest.fn()} prefer={prefer} send={jest.fn()} admin={jest.fn()} fallback={jest.fn()}
    destination={destination} clearError={jest.fn()} filters={{ place: { lat: 7, lng: 125, label: "Home", addressId: null }, verifiedOnly: false }} />);
  await fireEvent.press(screen.getByText(shown));
  expect(screen.queryByText(hidden)).toBeNull();
  await fireEvent.press(screen.getByRole("radio", { name: shown, checked: true }));
  expect(prefer).toHaveBeenCalledWith(pickup ? "pickup" : "delivery");
});

// On a small phone with large text the card cut its own Send button off.
it("keeps Send outside the part of the card that scrolls", async () => {
  jest.mocked(useOneQuote).mockReturnValue({
    fresh: true, retry: jest.fn(), loading: false, admin: undefined, error: "",
    data: { shops: [{ ...shop, selectionToken: "t" }], pick: { supplierId: shop.supplierId, reason: "Nearest" } },
  } as never);
  await renderScreen(<PrinterStep job={job} timing={{ mode: "dated", date: "2099-01-01" }} update={jest.fn()} prefer={jest.fn()}
    send={jest.fn()} admin={jest.fn()} fallback={jest.fn()} destination="pickup" clearError={jest.fn()}
    filters={{ place: { lat: 7, lng: 125, label: "Home", addressId: null }, verifiedOnly: false }} />);
  const inScroll = (text: string) => {
    for (let node = screen.getByText(text).parent; node; node = node.parent) if (node.type === "RCTScrollView") return true;
    return false;
  };
  expect(inScroll(shop.name)).toBe(true);
  expect(inScroll("Send order to " + shop.name)).toBe(false);
});

it("shows the scanned printer's live offer ahead of the default and warns if it disappears", async () => {
  const send = jest.fn();
  const props: MapProps = {
    job, scannedShop: "from-sign", timing: { mode: "dated", date: "2099-01-01" },
    filters: { place: { lat: 7, lng: 125, label: "Home", addressId: null }, verifiedOnly: false },
    destination: "pickup", update: jest.fn(), prefer: jest.fn(), send, admin: jest.fn(), fallback: jest.fn(), clearError: jest.fn(),
  };
  const pick = { ...shop, selectionToken: "offer" };
  const signed = { ...shop, name: "Counter", supplierId: "from-sign", selectionToken: "live" };
  const quote = (shops: typeof pick[]) => jest.mocked(useOneQuote).mockReturnValue({
    fresh: true, retry: jest.fn(), loading: false, admin: undefined, error: "",
    data: { shops, pick: { supplierId: pick.supplierId, reason: "Nearest" } },
  });
  quote([pick, signed]);
  const view = await renderScreen(<PrinterStep {...props} />);
  expect(screen.getByText("Send order to Counter")).toBeTruthy();
  quote([pick]);
  await view.rerender(<PrinterStep {...props} />);
  expect(screen.getByText(/scanned shop isn’t available/)).toBeTruthy();
  expect(screen.queryByText("Send order to Counter")).toBeNull();
  expect(send).not.toHaveBeenCalled();
});
