import "react-native-gesture-handler/jestSetup";
import { act, fireEvent, renderHook, screen } from "@testing-library/react-native";
import { Request } from "@/components/oneOrder/Request";
import { useOneRequest } from "@/hooks/useOneRequest";
import * as api from "@/lib/api";
import type { Detail } from "@/lib/oneRequest";
import { renderScreen } from "@/test/renderScreen";
import { job, shop, waiting } from "@/test/serviceOrder";

let mockHeader: Record<string, unknown> = {};
jest.mock("expo-router", () => ({
  Stack: { Screen: ({ options }: { options: never }) => { mockHeader = options; return null; } }, useRouter: () => ({}),
}));
jest.mock("@/hooks/useAppActive", () => ({ useAppActive: () => false }));
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => {} }));
afterEach(() => jest.restoreAllMocks());

const end = "2099-01-02T00:15:00Z";
function proposal(totalMinor: number): Detail {
  return {
    request: { job, shop: { ...shop, price: { ...shop.price!, totalMinor: 30850 } }, date: end },
    deal: {
      ...waiting, status: "discussing", date: end, mode: "dated", rush: false,
      actionBy: "client", acceptStartsAt: end, acceptBy: end, expiresAt: end,
      events: [{ kind: "price", totalMinor, id: "offer", status: "open", readyAt: end }],
    },
  };
}
const props = { id: waiting.id, next: jest.fn(), settings: {} as api.PlatformSettings, preferred: "pickup" as const };

it("labels an increase and only sends a positive counter below the offer", async () => {
  const initial = proposal(45000);
  const call = jest.spyOn(api, "request").mockResolvedValue({ deal: initial.deal });
  await renderScreen(<Request {...props} initial={initial} />);
  expect(screen.getByText(/Your turn. Agree/)).toBeTruthy();
  expect(screen.queryByText(/Waiting for the shop|The shop opens/)).toBeNull();
  expect(screen.getByText("₱141.50 more than before (₱308.50)")).toBeTruthy();
  expect(screen.queryByText("₱308.50")).toBeNull();
  await fireEvent.press(screen.getByText("Counter"));
  const input = screen.getByLabelText("Maximum printing price in pesos");
  for (const amount of ["0", "450", "2950"]) {
    await fireEvent.changeText(input, amount);
    expect(screen.getByText("Send counter")).toBeDisabled();
    await fireEvent.press(screen.getByText("Send counter"));
  }
  expect(call).not.toHaveBeenCalled();
  expect(screen.getByText("Type less than ₱450, or tap Agree.")).toBeTruthy();
  await fireEvent.changeText(input, "295");
  await fireEvent.press(screen.getByText("Send counter"));
  expect(JSON.parse(String(call.mock.calls[0][1]?.body))).toMatchObject({ action: "counter", totalMinor: 29500 });
});

it("shows the previous price alongside a reduction", async () => {
  await renderScreen(<Request {...props} initial={proposal(29500)} />);
  expect(screen.getByText("₱308.50")).toBeTruthy();
  expect(screen.queryByText(/more than before/)).toBeNull();
});

it("keeps an error on the failed offer and drops it after recovery", async () => {
  const initial = proposal(45000);
  jest.spyOn(api, "request").mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(initial)
    .mockResolvedValueOnce({ ...initial, deal: { ...initial.deal, status: "agreed", version: 2 } });
  const { result } = await renderHook(() => useOneRequest(waiting.id, initial));
  await act(async () => { await result.current.answer({ action: "accept", offerId: "offer" }); });
  expect(result.current.error).toBeTruthy();
  await act(async () => { await result.current.refresh(); });
  expect(result.current.detail?.deal.status).toBe("agreed");
  expect(result.current.error).toBe("");
});

it("shows a counter once, with the proposed day and a peso amount", async () => {
  const initial = proposal(210000);
  initial.deal.actionBy = "supplier";
  initial.deal.events = [{
    kind: "message", id: "counter", mine: true, sentAt: end, counterMinor: 195000,
    date: "2026-12-18", text: "Counter · PHP 1950.00 · 2026-12-18",
  }];
  await renderScreen(<Request {...props} initial={initial} />);
  expect(screen.getByText(/Your counter · ₱1,950 · Fri,? 18 Dec$/)).toBeTruthy();
  expect(screen.queryByText(/PHP 1950/)).toBeNull();
  expect(screen.getByText(/Waiting for the shop to accept/)).toBeTruthy();
});

// The Printer step's date pill stayed beside "Order request" and "Pay".
it("puts the plain header back after the Printer step", async () => {
  await renderScreen(<Request {...props} initial={proposal(29500)} />);
  for (const part of ["headerTitle", "headerTitleContainerStyle", "headerRightContainerStyle"]) {
    expect(part in mockHeader).toBe(true);
    expect(mockHeader[part]).toBeUndefined();
  }
  expect(mockHeader.headerRight).toBeTruthy();
});
