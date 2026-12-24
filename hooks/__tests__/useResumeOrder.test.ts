import { act, renderHook } from "@testing-library/react-native";

import { useResumeOrder } from "@/hooks/useResumeOrder";
import { startingDraft } from "@/lib/orderDraft";
import { useOrderResume } from "@/store/orderResume";
import { usePendingPage } from "@/store/pendingPage";
import { usePlatformSettings } from "@/store/platformSettings";
import { setFlows } from "@/test/flowSwitches";

const mockRouter = { push: jest.fn() };
let mockPath = "/home";
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, usePathname: () => mockPath }));

const resume = () => useOrderResume.getState();
const frame = () => act(() => new Promise<void>((done) => setTimeout(done, 40)));
const request = { pathname: "/services", params: { one: "1", requestId: "ofr_1" } };

beforeEach(() => {
  mockRouter.push.mockClear();
  mockPath = "/home";
  resume().reset();
  usePendingPage.getState().clear();
  useOrderResume.setState({ hydrated: true });
  usePlatformSettings.setState({ settings: null });
});

it("waits on Home for GRIDGO's settings, then opens the request once", async () => {
  useOrderResume.setState({ owner: "client_1", place: { request: "ofr_1" } });
  const hook = await renderHook(() => useResumeOrder("client_1"));
  await frame();
  expect(mockRouter.push).not.toHaveBeenCalled();
  await act(async () => setFlows({ one: true }));
  await frame();
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
  expect(mockRouter.push).toHaveBeenCalledWith(request);
  // Settings read again, and Home opened again: never back into it.
  await act(async () => setFlows({ one: true, big: true }));
  mockPath = "/orders";
  await hook.rerender(undefined);
  await frame();
  mockPath = "/home";
  await hook.rerender(undefined);
  await frame();
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
});

it("waits for the mission popup to close", async () => {
  useOrderResume.setState({ owner: "client_1", place: { request: "ofr_1" } });
  setFlows({ one: true });
  mockPath = "/mission";
  const hook = await renderHook(() => useResumeOrder("client_1"));
  await frame();
  expect(mockRouter.push).not.toHaveBeenCalled();
  mockPath = "/home";
  await hook.rerender(undefined);
  await frame();
  expect(mockRouter.push).toHaveBeenCalledWith(request);
});

it("opens a draft at its category, and a big order on its own route", async () => {
  setFlows({ one: true });
  resume().prepare("client_1", startingDraft({ category: "document_publication", product: "ap_document_printing", name: "Documents" }, []));
  const hook = await renderHook(() => useResumeOrder("client_1"));
  await frame();
  expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/services", params: { category: "document_publication", resume: "1" } });
  await hook.unmount();
  useOrderResume.setState({ owner: "client_1", place: { request: "ofr_2", big: true, category: "marketing_collateral" } });
  await renderHook(() => useResumeOrder("client_1"));
  await frame();
  expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/services", params: { category: "marketing_collateral", requestId: "ofr_2" } });
});

it("opens the request of the link that launched the app before anything kept", async () => {
  setFlows({ one: true });
  useOrderResume.setState({ owner: "client_1", place: { request: "ofr_9" }, link: { requestId: "ofr_1", one: "1" } });
  await renderHook(() => useResumeOrder("client_1"));
  await frame();
  expect(mockRouter.push.mock.calls).toEqual([[request]]);
});

it("stays closed while a link still waits to open, whichever comes first in the frame", async () => {
  setFlows({ one: true });
  useOrderResume.setState({ owner: "client_1", place: { request: "ofr_1" } });
  usePendingPage.getState().hold("/settings");
  const hook = await renderHook(() => useResumeOrder("client_1"));
  await frame();
  usePendingPage.getState().take();
  await hook.rerender(undefined);
  await frame();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it.each([
  ["another client's order", "client_2", "/home", true],
  ["someone already on another tab", "client_1", "/orders", true],
  ["both switches off", "client_1", "/home", false],
])("opens nothing for %s", async (_case, user, path, one) => {
  useOrderResume.setState({ owner: "client_1", place: { request: "ofr_1" } });
  mockPath = path as string;
  setFlows({ one: one as boolean });
  await renderHook(() => useResumeOrder(user as string));
  await frame();
  expect(mockRouter.push).not.toHaveBeenCalled();
});
