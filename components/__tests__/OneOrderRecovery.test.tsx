import { act, fireEvent, screen } from "@testing-library/react-native";

import { Order } from "@/components/oneOrder/Order";
import { Preview } from "@/components/oneOrder/Preview";
import { useOneQuote } from "@/hooks/useOneQuote";
import * as drafts from "@/lib/orderDraft";
import { usePlatformSettings } from "@/store/platformSettings";
import { flowSettings } from "@/test/flowSwitches";
import { renderScreen } from "@/test/renderScreen";
import { job, service, shop } from "@/test/serviceOrder";

let mockGuarded: boolean | undefined;
let mockActive = true;
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useFocusEffect: () => undefined,
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
}));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: (on: boolean) => { mockGuarded = on; } }));
jest.mock("@/hooks/useOneQuote", () => ({ useOneQuote: jest.fn() }));
jest.mock("@/hooks/useAppActive", () => ({ useAppActive: () => mockActive }));
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => {} }));
jest.mock("@/components/express/PrinterMap", () => ({ PrinterMap: () => null }));
jest.mock("@/components/express/PrinterStep", () => ({ Chip: () => null }));
jest.mock("@/components/orderFlow/ServiceHeaderActions", () => ({ ServiceHeaderActions: () => null, serviceHeaderRight: () => null }));

const load = usePlatformSettings.getState().load;
const calendar = {
  today: "2099-01-01", earliestDay: "2099-01-05", earliestSecuredDay: "2099-01-05", expressAvailable: false,
  days: [{ day: "2099-01-05", status: "secured", priceMinor: 80000, readyBy: "2099-01-05T04:00:00Z" }],
};
const quoted = (data?: object) => jest.mocked(useOneQuote).mockReturnValue({
  fresh: !!data, retry: jest.fn(), loading: !data, admin: undefined, error: "", data,
} as never);
beforeEach(() => { mockActive = true; mockGuarded = undefined; quoted({ ...calendar, shops: [{ ...shop, selectionToken: "t" }] }); });
afterEach(() => jest.restoreAllMocks());
afterAll(() => usePlatformSettings.setState({ load }));

async function open(category: string, step: "files" | "preview", lost: object) {
  jest.spyOn(drafts, "restoreDraft").mockResolvedValue({ job, step, timing: { mode: "dated", date: "2099-01-05" }, notice: "", lost });
  const saved = drafts.draftOf(job, step, { category });
  const order = () => <Order settings={flowSettings({ one: true })} start={{ category }} saved={saved} />;
  return { order, view: await renderScreen(order()) };
}

// Back from a reorder showed "No matching services yet", because a past request has no category.
it.each([["request", false], ["marketing_collateral", true]])(
  "lets Back from Files leave an order without a list: %s", async (category, guarded) => {
    await open(category, "files", {});
    await screen.findByText("Continue");
    expect(mockGuarded).toBe(guarded);
  });

const NOTES = "Type your notes for the shop again, or continue without them.";
it("says on Preview that the notes are missing until they are typed", async () => {
  await open("marketing_collateral", "preview", { notes: true });
  expect(await screen.findByText(NOTES)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("Notes for the shop"), "White border");
  expect(screen.queryByText(NOTES)).toBeNull();
});

it("says on Files that the design link is missing", async () => {
  await open("marketing_collateral", "files", { links: true });
  expect(await screen.findByText("Paste your design link again, or continue without it.")).toBeTruthy();
});

it("reads the switches again when the client returns to an open order", async () => {
  const read = jest.fn(async () => undefined);
  usePlatformSettings.setState({ load: read as never });
  const { order, view } = await open("marketing_collateral", "files", {});
  await screen.findByText("Continue");
  expect(read).not.toHaveBeenCalled();
  mockActive = false;
  await act(async () => { await view.rerender(order()); });
  mockActive = true;
  await act(async () => { await view.rerender(order()); });
  expect(read).toHaveBeenCalledWith({ refresh: true });
});

const preview = (express: unknown, timing?: never) => (
  <Preview job={{ ...job, service: { ...service, express } as never }} change={jest.fn()} timing={timing} choose={jest.fn()} proceed={jest.fn()} />
);
it("never shows Print now while it is still asking whether a product can be", async () => {
  quoted();
  await renderScreen(preview(null));
  expect(screen.queryByText(/· Print now/)).toBeNull();
  expect(screen.getAllByText("Print now")).toHaveLength(1);
});

it("asks for a date, not another one, when none was chosen", async () => {
  await renderScreen(preview(null, { mode: "dated", date: "" } as never));
  expect(screen.getByText("Choose a date.")).toBeTruthy();
});
