import { useExpress } from "@/store/express";

// The order lib/expressPlace.ts sets: the client's choice, then the measured
// location as the default, then the saved place as the fallback.
const HOME = { lat: 7.06, lng: 125.6, label: "City Hall, San Pedro St", addressId: "addr_1" };
const HERE = { lat: 7.07, lng: 125.61, label: "My location", addressId: null, measured: true };
const MINE = { lat: 7.2, lng: 125.5, label: "Bajada", addressId: null };

beforeEach(() => useExpress.getState().reset());

it("never lets a default replace the client's choice", () => {
  useExpress.getState().setPlace(MINE);
  useExpress.getState().adoptDefaultPlace(HERE);
  useExpress.getState().adoptDefaultPlace(HOME);
  expect(useExpress.getState().place).toEqual(MINE);
  expect(useExpress.getState().placeSource).toBe("chosen");
});

it("lets the measured location replace the saved fallback, never the other way", () => {
  useExpress.getState().adoptDefaultPlace(HOME);
  expect(useExpress.getState().place).toEqual(HOME);
  useExpress.getState().adoptDefaultPlace(HERE);
  expect(useExpress.getState().place).toEqual(HERE);
  useExpress.getState().adoptDefaultPlace(HOME);
  expect(useExpress.getState().place).toEqual(HERE);
  expect(useExpress.getState().placeSource).toBe("default");
});

it("counts only the client's choices, and lets a choice replace a default", () => {
  useExpress.getState().adoptDefaultPlace(HERE);
  expect(useExpress.getState().placeChoice).toBe(0);
  useExpress.getState().setPlace(HOME);
  expect(useExpress.getState().placeChoice).toBe(1);
  expect(useExpress.getState().place).toEqual(HOME);
});

it("starts each draft with nothing chosen and a new generation", () => {
  useExpress.getState().setPlace(MINE);
  const before = useExpress.getState().draftId;
  useExpress.getState().reset();
  expect(useExpress.getState()).toMatchObject({ place: null, placeSource: null, placeChoice: 0 });
  expect(useExpress.getState().draftId).not.toBe(before);
});
