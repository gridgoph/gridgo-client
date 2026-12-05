import { act, renderHook } from "@testing-library/react-native";

import { useExpressDefaultPlace } from "@/hooks/useExpressDefaultPlace";
import * as api from "@/lib/api";
import { requestCurrentLocation } from "@/lib/deviceLocation";
import * as nativeModules from "@/lib/nativeModules";
import { useExpress } from "@/store/express";

// The real location helper, with only Expo's module mocked: the permission
// probe is held open while the client moves on, then answers "not decided".
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn(async () => []) }));

const Location = {
  Accuracy: { Balanced: 3, Low: 1, High: 4, Highest: 5 },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
};
jest.spyOn(nativeModules, "getLocationNative").mockReturnValue(Location as never);

const UNDECIDED = { granted: false, status: "undetermined", canAskAgain: true };
const MINE = { lat: 7.2, lng: 125.5, label: "Bajada", addressId: null };

beforeEach(() => {
  useExpress.getState().reset();
  jest.mocked(api.listAddresses).mockResolvedValue([]);
  Location.getForegroundPermissionsAsync.mockReset().mockResolvedValue(UNDECIDED);
  Location.requestForegroundPermissionsAsync.mockReset().mockResolvedValue({ granted: true, status: "granted" });
  Location.getCurrentPositionAsync.mockReset().mockResolvedValue({ coords: { latitude: 7.07, longitude: 125.61 } });
});

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Opens Express undecided, then reaches the step with the second probe held open. */
async function reachStepWithProbeOpen() {
  const hook = await renderHook(({ enabled, needed }: { enabled: boolean; needed: boolean }) => useExpressDefaultPlace(enabled, needed), {
    initialProps: { enabled: true, needed: false },
  });
  await settle();
  let answer: (value: typeof UNDECIDED) => void = () => undefined;
  Location.getForegroundPermissionsAsync.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
  await hook.rerender({ enabled: true, needed: true });
  return { hook, answer: () => answer(UNDECIDED) };
}

it("asks when the step is reached and still wants the place", async () => {
  const { answer } = await reachStepWithProbeOpen();
  await act(async () => answer());
  await settle();
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(useExpress.getState().place).toMatchObject({ lat: 7.07, lng: 125.61, measured: true });
});

it("does not raise the dialog after the client backs out of Express", async () => {
  const { hook, answer } = await reachStepWithProbeOpen();
  await hook.unmount();
  await act(async () => answer());
  await settle();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
});

it("does not raise the dialog after the flow resets", async () => {
  const { hook, answer } = await reachStepWithProbeOpen();
  // A reset puts the flow back on Files.
  await hook.rerender({ enabled: true, needed: false });
  await act(async () => useExpress.getState().reset());
  await act(async () => answer());
  await settle();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
});

it("does not raise the dialog once the client chose a place by hand", async () => {
  const { answer } = await reachStepWithProbeOpen();
  await act(async () => useExpress.getState().setPlace(MINE));
  await act(async () => answer());
  await settle();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(useExpress.getState().place).toEqual(MINE);
});

it("does not raise the dialog after the client steps back or the screen loses focus", async () => {
  const { hook, answer } = await reachStepWithProbeOpen();
  await hook.rerender({ enabled: true, needed: false });
  await act(async () => answer());
  await settle();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  // Back at the step, it asks then.
  await hook.rerender({ enabled: true, needed: true });
  await settle();
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
});

it("does not raise the dialog once the flow became a sample or a group member's files", async () => {
  const { hook, answer } = await reachStepWithProbeOpen();
  await hook.rerender({ enabled: false, needed: true });
  await act(async () => answer());
  await settle();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(useExpress.getState().place).toBeNull();
});

// Re-review of #543: a reset while Express stays mounted (group "Add my files"
// resets the store before pushing Express) left the next draft with no default.
it("gives the next draft its own default after a reset while mounted", async () => {
  const { hook, answer } = await reachStepWithProbeOpen();
  // The group's files: disabled, then the store resets under the mounted route.
  await hook.rerender({ enabled: false, needed: true });
  await act(async () => useExpress.getState().reset());
  await act(async () => answer());
  await settle();
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();

  await hook.rerender({ enabled: true, needed: false });
  await settle();
  await hook.rerender({ enabled: true, needed: true });
  await settle();
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(useExpress.getState().place).toMatchObject({ lat: 7.07, lng: 125.61, measured: true });
});

// Third review of #543: a "Use my location" tap while the automatic check was
// out raised a second permission request. Both share one request now, and
// the automatic default takes the tap's answer.
it("takes the answer of a tap that was refused while the automatic check was out", async () => {
  jest.mocked(api.listAddresses).mockResolvedValue([
    { id: "addr_1", label: "Home", addressLine: "City Hall, San Pedro St", isDefault: true, point: { lat: 7.06, lng: 125.6 } },
  ] as never);
  Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: "denied" });
  const { answer } = await reachStepWithProbeOpen();
  await expect(requestCurrentLocation()).resolves.toMatchObject({ status: "denied" });
  await act(async () => answer());
  await settle();
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(useExpress.getState().place).toMatchObject({ addressId: "addr_1" });
});

it("joins a tap's request still on screen instead of raising a second one", async () => {
  let decide: (value: { granted: boolean; status: string }) => void = () => undefined;
  Location.requestForegroundPermissionsAsync.mockImplementation(() => new Promise((resolve) => (decide = resolve)));
  const { answer } = await reachStepWithProbeOpen();
  const tapped = requestCurrentLocation();
  await act(async () => answer());
  await settle();
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  await act(async () => decide({ granted: true, status: "granted" }));
  await expect(tapped).resolves.toMatchObject({ status: "ok" });
  await settle();
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
});

it("still lets a later tap ask again", async () => {
  Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: "denied" });
  await requestCurrentLocation();
  await requestCurrentLocation();
  expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(2);
});
