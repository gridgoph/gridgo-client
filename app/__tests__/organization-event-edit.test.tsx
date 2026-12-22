import { fireEvent, screen } from "@testing-library/react-native";

import EventEditScreen from "@/app/organization/event-edit";
import type { Order } from "@/lib/api";
import { useOrganizationEvents } from "@/store/organizationEvents";
import { EVENT } from "@/test/organizationMembers";
import { officerApi as api, renderScreen, signInOfficer } from "@/test/organizationScreens";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
const mockParams: { current: Record<string, string> } = { current: {} };

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: (...args: unknown[]) => mockBack(...args),
    replace: (...args: unknown[]) => mockReplace(...args),
    dismissTo: (...args: unknown[]) => mockDismissTo(...args),
    navigate: jest.fn(),
  },
  useLocalSearchParams: () => mockParams.current,
  useFocusEffect: (effect: () => void | (() => void)) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/organizationMembersApi");


jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listOrders: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const appApi = require("@/lib/api");

beforeEach(() => {
  jest.clearAllMocks();
  signInOfficer();
  useOrganizationEvents.getState().startForm(null);
  appApi.listOrders.mockResolvedValue([
    { id: "ord_1", state: "completed", title: "Tarpaulin 4x8", totalMinor: 120000, createdAt: "2026-09-03T02:00:00Z", payments: [] },
  ] as unknown as Order[]);
});

it("lists the organization's own orders to tick", async () => {
  await renderScreen(<EventEditScreen />);
  expect(await screen.findByRole("checkbox", { name: "Tarpaulin 4x8", checked: false })).toBeOnTheScreen();
  expect(screen.getByText(/₱1,200\.00/)).toBeOnTheScreen();
});

it("lets the event be saved before there are orders", async () => {
  appApi.listOrders.mockResolvedValue([]);
  await renderScreen(<EventEditScreen />);
  expect(await screen.findByText(/add orders later/)).toBeOnTheScreen();
});

it("asks for a name first", async () => {
  await renderScreen(<EventEditScreen />);
  await screen.findByText("Tarpaulin 4x8");
  await fireEvent.press(screen.getByText("Save event"));
  expect(api.createOrganizationEvent).not.toHaveBeenCalled();
});

it("finds orders by reference, reviews all picks independently of search and saves the whole selection", async () => {
  appApi.listOrders.mockResolvedValueOnce(["Poster", "Stickers", "Invites", "Menus"].map((title, i) => ({
    title, id: "order_dev_queue_" + i, state: "completed", payments: [], createdAt: "2026-09-03T02:00:00Z",
  })));
  api.createOrganizationEvent.mockResolvedValueOnce(EVENT);
  await renderScreen(<EventEditScreen />);
  await fireEvent.changeText(await screen.findByLabelText("Event name"), "Print workshop");
  await fireEvent.press(await screen.findByText("Poster"));
  await fireEvent.changeText(screen.getByLabelText("Find an order"), "#ORDER_DEV_QUEUE_3");
  expect(screen.queryByText("Poster")).toBeNull();
  await fireEvent.press(screen.getByText("Menus"));
  await fireEvent.press(screen.getByRole("tab", { name: "Selected (2)" }));
  expect(screen.getByRole("checkbox", { name: "Poster", checked: true })).toBeOnTheScreen();
  expect(screen.queryByText("Invites")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Save event" }));
  expect(api.createOrganizationEvent).toHaveBeenCalledWith("Print workshop", ["order_dev_queue_0", "order_dev_queue_3"]);
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/organization/event/[id]", params: { id: "ev_1" } });
});
