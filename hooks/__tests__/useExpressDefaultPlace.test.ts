import { act, renderHook } from "@testing-library/react-native";

import { useExpressDefaultPlace } from "@/hooks/useExpressDefaultPlace";
import * as api from "@/lib/api";
import * as deviceLocation from "@/lib/deviceLocation";
import { MY_LOCATION_LABEL } from "@/lib/expressPlace";
import { useExpress } from "@/store/express";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn() }));

const HOME = { id: "addr_1", label: "Home", addressLine: "City Hall, San Pedro St", isDefault: true, point: { lat: 7.06, lng: 125.6 } };
const SAVED = { lat: 7.06, lng: 125.6, label: "City Hall, San Pedro St", addressId: "addr_1" };
const HERE = { status: "ok" as const, point: { lat: 7.07, lng: 125.61 } };
const MINE = { lat: 7.2, lng: 125.5, label: "Bajada", addressId: null };

const locate = jest.spyOn(deviceLocation, "locateForDefault");

beforeEach(() => {
  useExpress.getState().reset();
  locate.mockReset();
  jest.mocked(api.listAddresses).mockResolvedValue([HOME] as never);
});

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

it("uses the phone's position at once when location is already allowed", async () => {
  locate.mockResolvedValue(HERE);
  await renderHook(() => useExpressDefaultPlace(true, false));
  await settle();
  expect(locate).toHaveBeenCalledTimes(1);
  expect(locate).toHaveBeenCalledWith(false, expect.any(Function));
  expect(useExpress.getState().place).toEqual({ lat: 7.07, lng: 125.61, label: MY_LOCATION_LABEL, addressId: null, measured: true });
});

it("asks once, at the step that needs the place, while the phone has not decided", async () => {
  locate.mockImplementation(async (ask) => (ask ? HERE : null));
  const hook = await renderHook(({ needed }: { needed: boolean }) => useExpressDefaultPlace(true, needed), { initialProps: { needed: false } });
  await settle();
  expect(locate.mock.calls.map(([ask]) => ask)).toEqual([false]);
  expect(useExpress.getState().place).toBeNull();

  await hook.rerender({ needed: true });
  await settle();
  expect(locate.mock.calls.map(([ask]) => ask)).toEqual([false, true]);
  expect(useExpress.getState().place?.label).toBe(MY_LOCATION_LABEL);

  // Moving between steps never asks again.
  await hook.rerender({ needed: false });
  await hook.rerender({ needed: true });
  await settle();
  expect(locate).toHaveBeenCalledTimes(2);
});

it("falls back to the saved place when the dialog is refused, and does not ask again", async () => {
  locate.mockImplementation(async (ask) => (ask ? { status: "denied", message: deviceLocation.LOCATION_DENIED } : null));
  const hook = await renderHook(({ needed }: { needed: boolean }) => useExpressDefaultPlace(true, needed), { initialProps: { needed: true } });
  await settle();
  expect(locate.mock.calls.map(([ask]) => ask)).toEqual([false, true]);
  expect(useExpress.getState().place).toEqual(SAVED);
  await hook.rerender({ needed: false });
  await hook.rerender({ needed: true });
  await settle();
  expect(locate).toHaveBeenCalledTimes(2);
});

it("says why, with no place, when location is off and nothing is saved", async () => {
  jest.mocked(api.listAddresses).mockResolvedValue([]);
  locate.mockResolvedValue({ status: "unavailable", message: deviceLocation.LOCATION_UNAVAILABLE });
  await renderHook(() => useExpressDefaultPlace(true, true));
  await settle();
  expect(useExpress.getState().place).toBeNull();
  expect(useExpress.getState().placeNote).toBe(deviceLocation.LOCATION_UNAVAILABLE);
  expect(useExpress.getState().locating).toBe(false);
});

it("keeps a place the client chose by hand, and asks nothing", async () => {
  locate.mockImplementation(async (ask) => (ask ? HERE : null));
  const hook = await renderHook(({ needed }: { needed: boolean }) => useExpressDefaultPlace(true, needed), { initialProps: { needed: false } });
  await settle();
  await act(async () => useExpress.getState().setPlace(MINE));
  await hook.rerender({ needed: true });
  await settle();
  expect(locate.mock.calls.map(([ask]) => ask)).toEqual([false]);
  expect(useExpress.getState().place).toEqual(MINE);
});

it("keeps a place chosen by hand while the position was still being read", async () => {
  let answer: (value: deviceLocation.DeviceLocationResult) => void = () => undefined;
  locate.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  await renderHook(() => useExpressDefaultPlace(true, true));
  await act(async () => useExpress.getState().setPlace(MINE));
  await act(async () => answer(HERE));
  await settle();
  expect(useExpress.getState().place).toEqual(MINE);
});

it("does nothing for a sample, a group member or a reroute", async () => {
  locate.mockResolvedValue(HERE);
  await renderHook(() => useExpressDefaultPlace(false, true));
  await settle();
  expect(locate).not.toHaveBeenCalled();
  expect(useExpress.getState().place).toBeNull();
});
