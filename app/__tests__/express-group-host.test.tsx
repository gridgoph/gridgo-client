import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import * as api from "@/lib/api";
import { groupFixture, readyPickupTracking } from "@/test/expressGroup";
import { renderGroup } from "@/test/expressGroupScreen";

jest.mock("expo-router", () => jest.requireActual("@/test/expressGroupMocks").groupScreenMocks.router());
jest.mock("@/lib/api", () => jest.requireActual("@/test/expressGroupMocks").groupScreenMocks.api());
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/components/DeliveryMap", () => ({ DeliveryMap: () => null }));

const ordered = { state: "ordered" as const, status: "ready", fulfillmentMode: "pickup" as const, tracking: { orderId: "ord_1", state: "ready_for_dispatch", fulfillmentMode: "pickup", updatedAt: "2026-11-24T02:47:00.000Z", estimatedArrivalAt: null } };

// gridgo-client#450/#451: the host sees everyone, the one fare split, and the close action.
it("shows the host every share, the split fare, and Close and check out", async () => {
  await renderGroup("u_host", groupFixture({ closesAt: new Date(Date.now() + 20 * 60_000).toISOString() }));
  expect(await screen.findByText("Close and check out")).toBeTruthy();
  expect(screen.getByText("Ben")).toBeTruthy();
  expect(screen.getAllByText("₱26.05")).toHaveLength(2);
  expect(screen.getByText("₱51.10")).toBeTruthy();
  expect(screen.getByText("Invite people")).toBeTruthy();
  expect(screen.getByLabelText("Delivery ₱13.00 each instead of ₱25.00")).toBeTruthy();
});

it("lets the host keep collecting, then opens checkout only after the API locks the files", async () => {
  const open = groupFixture({ closesAt: new Date(Date.now() + 4 * 60_000).toISOString() });
  const router = jest.requireMock<typeof import("expo-router")>("expo-router").useRouter();
  await renderGroup("u_host", open);
  await fireEvent.press(await screen.findByText("Close and check out"));
  await fireEvent.press(screen.getByRole("button", { name: "Keep collecting" }));
  expect(api.closeExpressGroup).not.toHaveBeenCalled();
  jest.mocked(api.closeExpressGroup).mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ...open, state: "checkout_open", payBy: open.closesAt });
  await fireEvent.press(screen.getByText("Close and check out"));
  await fireEvent.press(screen.getByRole("button", { name: "Lock files and continue" }));
  expect(router.push).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText("Close and check out"));
  await fireEvent.press(screen.getByRole("button", { name: "Lock files and continue" }));
  await waitFor(() => expect(router.push).toHaveBeenCalledWith({ pathname: "/express/group/checkout", params: { id: "grp_1" } }));
  expect(api.closeExpressGroup).toHaveBeenCalledTimes(2);
});

// gridgo-client#452 and gridgo-api#414: only the host gets the code and the use-or-cancel choice.
it("gives the host the pickup code and the replacement-shop choice", async () => {
  const decision = {
    status: "pending",
    supplierId: "s_2",
    shopName: "Second Test Shop",
    location: { lat: 7.08, lng: 125.61, label: "Poblacion" },
    distanceMeters: 1564,
    openedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + 4 * 60_000).toISOString(),
  };
  await renderGroup("u_host", groupFixture(ordered), readyPickupTracking({ pickupCode: "236096", shopDecision: decision }));
  expect(await screen.findByText("236 096")).toBeTruthy();
  expect(screen.getByText("Use this shop")).toBeTruthy();
  expect(screen.getByText("Cancel for free")).toBeTruthy();
  expect(screen.getByText("Second Test Shop")).toBeTruthy();
});

it("names the hub-free pickup shop once GRIDGO has said which one", async () => {
  const decision = { status: "use", supplierId: "s_2", shopName: "Second Test Shop", location: { lat: 7.08, lng: 125.61, label: "Poblacion" }, distanceMeters: 1, openedAt: "x", deadlineAt: "x" };
  await renderGroup("u_host", groupFixture(ordered), readyPickupTracking({ pickupCode: "236096", shopDecision: decision }));
  expect(await screen.findByText("Show it at Second Test Shop · Poblacion. Only you can see it.")).toBeTruthy();
  expect(api.getExpressGroupTracking).toHaveBeenCalledWith("grp_1");
});

it("shows a host without files the rounding difference that balances the total", async () => {
  await renderGroup("u_host", groupFixture({ closesAt: new Date(Date.now() + 60_000).toISOString() }));
  expect(await screen.findByText("Delivery rounding")).toBeTruthy();
  expect(screen.getByText("−₱1.00")).toBeTruthy();
  expect(screen.getByText("₱51.10")).toBeTruthy();
});

it("stops offering group edits or an invite after the deadline before the sweep arrives", async () => {
  await renderGroup("u_host", groupFixture({ closesAt: new Date(Date.now() - 60_000).toISOString() }));
  expect(await screen.findByText("Files are closing")).toBeTruthy();
  expect(screen.queryByText("Close and check out")).toBeNull();
  expect(screen.queryByText("Invite people")).toBeNull();
  expect(screen.queryByText("Add my files")).toBeNull();
});
