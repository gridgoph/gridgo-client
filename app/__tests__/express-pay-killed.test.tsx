import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { useExpressPayStart } from "@/store/expressPayStart";
import { useQrShown } from "@/store/expressReceipt";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { servePayStart, setPriceLowering } from "@/test/payStartFixtures";
import { loweredChange } from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), payExpress: jest.fn() }));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  setPriceLowering(true);
});

const screenFor = (order: api.Order, openReceipt = false) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} onRead={jest.fn()} openReceipt={openReceipt} />
);

// Final review of #558, item 1: QR shown at ₱43.50 with lowering off, the app killed (memory gone,
// the phone's storage kept), reopened at ₱29.00 with lowering on. A remount: own file.
it("after the app is killed, a QR shown earlier still stops a new amount at the notice", async () => {
  setPriceLowering(false);
  const view = await renderScreen(screenFor(acceptedOrder([QR_OPTION])));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  await view.unmount();
  const name = useQrShown.persist.getOptions().name as string;
  await waitFor(async () => expect(await AsyncStorage.getItem(name)).toContain("4350"));
  const saved = (await AsyncStorage.getItem(name)) as string;
  // Killed: every store in memory starts again; only the phone's storage is left.
  useQrShown.setState({ shown: {}, proofs: {}, cashChosen: {}, hydrated: false });
  useExpressPayStart.getState().reset();
  await AsyncStorage.setItem(name, saved);
  await act(async () => useQrShown.persist.rehydrate());
  setPriceLowering(true);
  const lowered = acceptedOrder([QR_OPTION], { priceChanges: [loweredChange({ oldTotalMinor: 4350 })] as never }, { totalMinor: 2900 });
  servePayStart(lowered, 2900);
  await renderScreen(screenFor(lowered));
  expect(await screen.findByText("The shop changed the price to ₱29.00.")).toBeTruthy();
  expect(screen.getByText("Already paid ₱43.50? Do not pay again. Message GRIDGO and keep your receipt.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Send receipt" })).toBeNull();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  expect(api.payExpress).not.toHaveBeenCalled();
});
