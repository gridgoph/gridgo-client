import { LOCATION_DENIED, LOCATION_UNAVAILABLE, type DeviceLocationResult } from "@/lib/deviceLocation";
import { MY_LOCATION_LABEL, resolveDefaultPlace, savedPlaceFrom } from "@/lib/expressPlace";
import type * as api from "@/lib/api";

const HOME = { id: "addr_1", label: "Home", addressLine: "City Hall, San Pedro St", isDefault: true, point: { lat: 7.06, lng: 125.6 } } as api.ClientAddress;
const WORK = { id: "addr_2", label: "Work", addressLine: "", isDefault: false, point: { lat: 7.1, lng: 125.62 } } as api.ClientAddress;
const SAVED = { lat: 7.06, lng: 125.6, label: "City Hall, San Pedro St", addressId: "addr_1" };

function deps(here: DeviceLocationResult | null, addresses: api.ClientAddress[] = [HOME]) {
  return { locate: jest.fn(async () => here), addresses: jest.fn(async () => addresses) };
}

it("starts from the phone's position when location is allowed", async () => {
  const d = deps({ status: "ok", point: { lat: 7.07, lng: 125.61 } });
  await expect(resolveDefaultPlace(true, d)).resolves.toEqual({
    kind: "here",
    place: { lat: 7.07, lng: 125.61, label: MY_LOCATION_LABEL, addressId: null, measured: true },
  });
  expect(d.addresses).not.toHaveBeenCalled();
});

it("falls back to the saved place when location is refused", async () => {
  const d = deps({ status: "denied", message: LOCATION_DENIED });
  await expect(resolveDefaultPlace(true, d)).resolves.toEqual({ kind: "saved", place: SAVED });
});

it("falls back to the saved place when the phone cannot share a location or the read timed out", async () => {
  const d = deps({ status: "unavailable", message: LOCATION_UNAVAILABLE });
  await expect(resolveDefaultPlace(true, d)).resolves.toEqual({ kind: "saved", place: SAVED });
});

it("keeps the plain message, and invents no place, when there is no saved place either", async () => {
  await expect(resolveDefaultPlace(true, deps({ status: "denied", message: LOCATION_DENIED }, []))).resolves.toEqual({
    kind: "none",
    note: LOCATION_DENIED,
  });
});

it("waits, reading no saved place, while the phone has not decided and nothing asked", async () => {
  const d = deps(null);
  await expect(resolveDefaultPlace(false, d)).resolves.toEqual({ kind: "undecided" });
  expect(d.locate).toHaveBeenCalledWith(false, expect.any(Function));
  expect(d.addresses).not.toHaveBeenCalled();
});

it("uses the default saved place, else the first", () => {
  expect(savedPlaceFrom([WORK, HOME])).toEqual(SAVED);
  expect(savedPlaceFrom([WORK])).toEqual({ lat: 7.1, lng: 125.62, label: "Work", addressId: "addr_2" });
  expect(savedPlaceFrom([])).toBeNull();
});

it("stays undecided, asking nothing, when the caller no longer wants a place", async () => {
  const d = deps(null);
  await expect(resolveDefaultPlace(true, d, () => false)).resolves.toEqual({ kind: "undecided" });
  expect(d.addresses).not.toHaveBeenCalled();
});

it("treats a failed read as unavailable and falls back to the saved place", async () => {
  const d = { locate: jest.fn(async () => Promise.reject(new Error("boom"))), addresses: jest.fn(async () => [HOME]) };
  await expect(resolveDefaultPlace(true, d)).resolves.toEqual({ kind: "saved", place: SAVED });
});
