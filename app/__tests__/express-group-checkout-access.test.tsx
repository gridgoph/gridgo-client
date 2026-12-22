import { screen } from "@testing-library/react-native";

import GroupCheckoutScreen from "@/app/express/group/checkout";
import * as api from "@/lib/api";
import { useArtworkRights } from "@/store/artworkRights";
import { useExpressGroup } from "@/store/expressGroup";
import { useGroupCheckout } from "@/store/groupCheckout";
import { useSession } from "@/store/session";
import { groupFixture, memberGroupFixture } from "@/test/expressGroup";
import { renderScreen } from "@/test/renderScreen";

let mockId: string | undefined;
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ id: mockId }),
  useRouter: () => ({ replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressGroup: jest.fn(),
  getSettings: jest.fn(async () => ({})),
  getExpressGroup: jest.fn(),
}));

const payBy = new Date(Date.now() + 600_000).toISOString();

beforeEach(() => {
  jest.clearAllMocks();
  mockId = "grp_1";
  useSession.setState({ user: { id: "u_host" } as never });
  useExpressGroup.getState().reset();
  useGroupCheckout.getState().reset();
  useGroupCheckout.setState({ groupId: "old", prepared: { quote: { totalMinor: 50100 } } as never });
});

it("doesn't price a missing link or present another group's total", async () => {
  mockId = undefined;
  await renderScreen(<GroupCheckoutScreen />);
  expect(screen.getByText("Group unavailable")).toBeTruthy();
  expect(api.getExpressGroup).not.toHaveBeenCalled();
  expect(api.prepareExpressGroup).not.toHaveBeenCalled();
  expect(screen.queryByText(/Review prints|Place group order|₱501/)).toBeNull();
});

it("handles a revoked membership without presenting payment controls", async () => {
  jest.mocked(api.getExpressGroup).mockRejectedValue(new api.ApiError(403, { error: "group_membership_required" }));
  await renderScreen(<GroupCheckoutScreen />);
  expect(await screen.findByText("Group unavailable")).toBeTruthy();
  expect(screen.queryByText("The list looks right")).toBeNull();
  expect(api.prepareExpressGroup).not.toHaveBeenCalled();
});

it.each([
  [memberGroupFixture({ state: "checkout_open", payBy }), "The host pays"],
  [groupFixture(), "Still collecting files"],
  [groupFixture({ state: "checkout_open", payBy: new Date(0).toISOString() }), "Time to pay ran out"],
  [groupFixture({ state: "ordered" }), "Checkout closed"],
] as const)("routes back to the group when payment is unavailable (%s)", async (group, title) => {
  useSession.setState({ user: { id: group.me.userId } as never });
  useExpressGroup.getState().adopt(group);
  await renderScreen(<GroupCheckoutScreen />);
  expect(screen.getByText(title)).toBeTruthy();
  expect(screen.getByText("View group")).toBeTruthy();
  expect(screen.queryByText(/Review prints|Place group order|₱501/)).toBeNull();
  expect(api.prepareExpressGroup).not.toHaveBeenCalled();
});

it("binds the rights agreement to one group and leaves an unknown subtotal blank", async () => {
  const group = groupFixture({ state: "checkout_open", payBy });
  useExpressGroup.getState().adopt(group);
  useArtworkRights.getState().setAgreed("express-group:old", true);
  jest.mocked(api.prepareExpressGroup).mockResolvedValue({
    group, cartId: "cart_1", confirmation: "conf",
    quote: { clientItemSubtotalMinor: null, deliveryFeeMinor: 2000, totalMinor: 7200 },
    shop: { name: "QA shop", supplierId: "s_1", distanceMeters: 300 },
  } as never);
  await renderScreen(<GroupCheckoutScreen />);
  expect(await screen.findByText(/Review prints.*72/)).toBeTruthy();
  expect(screen.getAllByRole("checkbox", { checked: false })).toHaveLength(2);
  expect(screen.queryByText("₱0.00")).toBeNull();
});
