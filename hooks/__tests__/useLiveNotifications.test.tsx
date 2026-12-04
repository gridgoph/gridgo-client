import * as api from "@/lib/api";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { useLiveNotifications } from "../useLiveNotifications";
import { useCall } from "@/store/call";
import { useSession } from "@/store/session";
import { subscribeLive } from "@/lib/live";
import type { AlertStreamHandlers } from "@/lib/alertStream";
let mockHandlers: AlertStreamHandlers;
const mockClose = jest.fn();
const mockRefresh = jest.fn(async () => {});
const mockRebaseline = jest.fn();
jest.mock("@/lib/alertStream", () => ({
  openAlertStream: (handlers: AlertStreamHandlers) => {
    mockHandlers = handlers;
    return { close: mockClose, wake: jest.fn() };
  },
}));
jest.mock("@/store/notifications", () => ({
  useNotifications: {
    getState: () => ({ refresh: mockRefresh, setOwner: jest.fn(), rebaseline: mockRebaseline }),
  },
}));
it("reconciles missed identity/resources on reconnect and stops background delivery", async () => {
  Object.defineProperty(AppState, "currentState", {
    configurable: true,
    value: "active",
  });
  let lifecycle!: (state: AppStateStatus) => void;
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_event, listener) => {
      lifecycle = listener;
      return { remove: jest.fn() };
    });
  const identity = jest.fn(async () => {});
  useSession.setState({
    user: { id: "client-a", role: "client" } as never,
    refresh: identity,
  });
  const listener = jest.fn();
  const unsub = subscribeLive(listener);
  const view = await renderHook(() => useLiveNotifications());
  await waitFor(() => expect(mockHandlers).toBeDefined());
  expect(identity).toHaveBeenCalled();
  listener.mockClear();
  identity.mockClear();
  await act(async () => {
    mockHandlers.onStatus?.(true);
  });
  expect(listener).toHaveBeenCalledWith("*");
  expect(identity).toHaveBeenCalledTimes(1);
  await act(async () => {
    lifecycle("background");
  });
  expect(mockClose).toHaveBeenCalled();
  // What arrives while away comes as a push; the next read only re-baselines (#230).
  expect(mockRebaseline).toHaveBeenCalled();
  const count = listener.mock.calls.length;
  await view.unmount();
  await act(async () => {
    mockHandlers.onInvalidate?.({ resource: "orders" });
  });
  expect(listener).toHaveBeenCalledTimes(count);
  unsub();
});

it.each(["catalog", "reconnect"])("clears the product tree before %s refresh listeners run", async (event) => {
  Object.defineProperty(AppState, "currentState", { configurable: true, value: "active" });
  useSession.setState({ user: { id: "client-a", role: "client" } as never, refresh: jest.fn(async () => {}) });
  api.setToken(null);
  api.setTokenProvider(null);
  const view = await renderHook(() => useLiveNotifications());
  const payload = (name: string) => ({ ok: true, status: 200, text: async () => JSON.stringify({
    productCategories: [{ code: "print", name, subcategories: [{ code: "flyers", name: "Flyers" }] }],
  }) } as Response);
  const fetch = jest.spyOn(global, "fetch").mockResolvedValue(payload("Old"));
  await api.getProductCategories();
  fetch.mockResolvedValue(payload("New"));
  let tree!: ReturnType<typeof api.getProductCategories>;
  const stop = subscribeLive(() => { tree = api.getProductCategories(); });
  await act(async () => {
    if (event === "catalog") mockHandlers.onInvalidate?.({ resource: "catalog" });
    else mockHandlers.onStatus?.(true);
    await tree;
  });
  expect((await tree)[0].name).toBe("New");
  expect(fetch).toHaveBeenCalledTimes(2);
  stop();
  await view.unmount();
  fetch.mockRestore();
});

it("checks delivery calls when the stream connects before the foreground order read finishes", async () => {
  const priorState = Object.getOwnPropertyDescriptor(AppState, "currentState")!;
  Object.defineProperty(AppState, "currentState", { configurable: true, value: "background" });
  let lifecycle!: (state: AppStateStatus) => void;
  const events = jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    lifecycle = listener;
    return { remove: jest.fn() };
  });
  useSession.setState({ user: { id: "reconnecting-client", role: "client" } as api.User, refresh: jest.fn(async () => {}) });
  useCall.getState().reset();
  let finishFirst!: (orders: api.Order[]) => void;
  const openOrder = { id: "delivery", deliveryChat: { status: "open", closesAt: null, retentionHours: 24 } } as api.Order;
  const orders = jest.spyOn(api, "listOrders")
    .mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }))
    .mockResolvedValue([openOrder]);
  const calls = jest.spyOn(api, "listOrderCalls").mockResolvedValue([]);
  // Only the app-wide stream is mounted, so no list screen will start a replacement.
  const view = await renderHook(() => useLiveNotifications());
  try {
    expect(orders).not.toHaveBeenCalled();
    Object.defineProperty(AppState, "currentState", { configurable: true, value: "active" });
    await act(async () => lifecycle("active"));
    expect(orders).toHaveBeenCalledTimes(1);
    await act(async () => mockHandlers.onStatus?.(true));
    expect(orders).toHaveBeenCalledTimes(1);
    expect(calls).not.toHaveBeenCalled();
    await act(async () => finishFirst([{ ...openOrder, id: "superseded-delivery" }]));
    expect(orders).toHaveBeenCalledTimes(2);
    expect(calls).toHaveBeenCalledTimes(1);
    expect(calls).toHaveBeenCalledWith(openOrder.id);
    expect(useCall.getState().callsByOrder).toEqual({ delivery: [] });
  } finally {
    await view.unmount();
    orders.mockRestore();
    calls.mockRestore();
    events.mockRestore();
    Object.defineProperty(AppState, "currentState", priorState);
    useCall.getState().reset();
  }
});
