import { act, render, screen } from "@testing-library/react-native";

import { CountdownPill } from "@/components/express/AcceptFirstParts";
import { AcceptFirstScreen, resetOpenedDiscussionChats } from "@/components/express/AcceptFirstScreen";
import { resetServerClock } from "@/lib/serverClock";
import { acceptFirstOrder, FIXED_NOW, seedRequest } from "@/test/acceptFirstFixtures";
import { discussingOrder, sentDiscussion } from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true, dismissTo: jest.fn() };
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Stack: { Screen: () => null },
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

// Report 14BC3220: the waiting screen while the shop discusses. Render-only tests.
beforeEach(() => {
  // A phone that has read GRIDGO's time; the browser case is its own test.
  resetServerClock(0, true);
  seedRequest();
  setServiceFeeSwitch(true);
  resetOpenedDiscussionChats();
  mockRouter.push.mockClear();
});

const props = { previous: null, now: FIXED_NOW, onResult: jest.fn(), onShowOrder: jest.fn() };

it("makes a price discussion optional while the shop considers the request", async () => {
  await renderScreen(<AcceptFirstScreen order={acceptFirstOrder({}, { priceMode: "discussion" })} {...props} />);
  expect(screen.getByLabelText("You can discuss the price before paying, next")).toBeTruthy();
});

it("keeps the acceptance timer and ordinary wait on a fixed request", async () => {
  const order = discussingOrder(sentDiscussion(), { priceMode: "fixed", acceptBy: new Date(FIXED_NOW + 42000).toISOString() });
  await renderScreen(<AcceptFirstScreen order={order} {...props} />);
  expect(screen.getByLabelText("Pay the listed price after acceptance, next")).toBeTruthy();
  expect(screen.getByLabelText("0:42 left")).toBeTruthy();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it("says the shop wants to talk price, opens the chat once by itself, and says what a timeout does", async () => {
  const order = discussingOrder();
  const { rerender } = await renderScreen(<AcceptFirstScreen order={order} {...props} />);
  expect(screen.getByText("Lantaw Prints wants to discuss the price")).toBeTruthy();
  expect(screen.getByText("No deal in time? We send it to the nearest shop at your price. Nothing is charged.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Open chat" })).toBeTruthy();
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/order/shop-chat", params: { orderId: "order_1" } });
  // A re-read of the same discussion does not push the chat again.
  rerender(<AcceptFirstScreen order={discussingOrder(sentDiscussion())} {...props} />);
  expect(await screen.findByText("New price from Lantaw Prints")).toBeTruthy();
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
});

it("reads GRIDGO again at zero, a bounded number of times, and never ends anything itself", async () => {
  jest.useFakeTimers();
  try {
    const onExpire = jest.fn();
    const until = new Date(FIXED_NOW - 1000).toISOString();
    await render(<CountdownPill until={until} now={FIXED_NOW} purpose="left to agree a price" onExpire={onExpire} />);
    expect(screen.getByLabelText("0:00 left to agree a price")).toBeTruthy();
    expect(onExpire).toHaveBeenCalledTimes(1);
    act(() => jest.advanceTimersByTime(60_000));
    expect(onExpire).toHaveBeenCalledTimes(10);
  } finally {
    jest.useRealTimers();
  }
});
