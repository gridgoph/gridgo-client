import {
  LOCATION_DENIED,
  LOCATION_NEEDS_REBUILD,
  LOCATION_UNAVAILABLE,
  FALLBACK_FIX_TIMEOUT_MS,
  PRECISE_FIX_TIMEOUT_MS,
  locateForDefault,
  peekCurrentLocation,
  requestCurrentLocation,
  placeListLocationNote,
} from "@/lib/deviceLocation";
import * as nativeModules from "@/lib/nativeModules";

const Location = {
  Accuracy: { Balanced: 3, Low: 1, High: 4, Highest: 5 },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
};

jest.spyOn(nativeModules, "getLocationNative").mockReturnValue(Location as never);

beforeEach(() => {
  Location.getForegroundPermissionsAsync.mockReset();
  Location.requestForegroundPermissionsAsync.mockReset();
  Location.getCurrentPositionAsync.mockReset();
});

describe("requestCurrentLocation", () => {
  it("does not invent a pin when permission is denied", async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: "denied" });
    await expect(requestCurrentLocation()).resolves.toEqual({
      status: "denied",
      message: LOCATION_DENIED,
    });
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it("returns the phone's point when granted", async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    Location.getCurrentPositionAsync.mockResolvedValue({
      coords: { latitude: 7.073, longitude: 125.613 },
    });
    await expect(requestCurrentLocation()).resolves.toEqual({
      status: "ok",
      point: { lat: 7.073, lng: 125.613 },
    });
  });
});

describe("precision", () => {
  it.each(["request", "peek"])("ends a %s read when neither provider answers", async (kind) => {
    jest.useFakeTimers();
    try {
      Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true });
      Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true });
      Location.getCurrentPositionAsync.mockImplementation(() => new Promise(() => undefined));
      const answer = jest.fn();
      const pending = (kind === "request" ? requestCurrentLocation() : peekCurrentLocation()).then(answer);
      await jest.advanceTimersByTimeAsync(PRECISE_FIX_TIMEOUT_MS);
      // Regular ordering's satellite read keeps Expo's own settings dialog; the
      // fallback after it stays quiet, so one read opens it at most once.
      expect(Location.getCurrentPositionAsync).toHaveBeenNthCalledWith(1, { accuracy: 5 });
      expect(Location.getCurrentPositionAsync).toHaveBeenLastCalledWith({ accuracy: 3, mayShowUserSettingsDialog: false });
      expect(answer).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(FALLBACK_FIX_TIMEOUT_MS);
      expect(answer).toHaveBeenCalledWith({ status: "unavailable", message: LOCATION_UNAVAILABLE });
      await pending;
    } finally {
      jest.useRealTimers();
    }
  });

  it("asks for a satellite fix and reports the phone's error radius", async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    Location.getCurrentPositionAsync.mockResolvedValue({
      coords: { latitude: 7.073, longitude: 125.613, accuracy: 8.6 },
    });
    await expect(requestCurrentLocation()).resolves.toEqual({
      status: "ok",
      point: { lat: 7.073, lng: 125.613 },
      accuracyMeters: 9,
    });
    expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 5 });
  });

  it("falls back to the network fix when the satellite one never comes", async () => {
    jest.useFakeTimers();
    try {
      Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
      Location.getCurrentPositionAsync
        .mockImplementationOnce(() => new Promise(() => undefined))
        .mockResolvedValueOnce({ coords: { latitude: 7.07, longitude: 125.61, accuracy: 150 } });
      const pending = requestCurrentLocation();
      await jest.advanceTimersByTimeAsync(PRECISE_FIX_TIMEOUT_MS + 10);
      await expect(pending).resolves.toEqual({
        status: "ok",
        point: { lat: 7.07, lng: 125.61 },
        accuracyMeters: 150,
      });
      expect(Location.getCurrentPositionAsync).toHaveBeenLastCalledWith({ accuracy: 3, mayShowUserSettingsDialog: false });
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("peekCurrentLocation", () => {
  it("does not prompt when permission has not been granted", async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: "undetermined" });
    await expect(peekCurrentLocation()).resolves.toBeNull();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it("reads the position when permission is already granted", async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    Location.getCurrentPositionAsync.mockResolvedValue({
      coords: { latitude: 7.07, longitude: 125.61 },
    });
    await expect(peekCurrentLocation()).resolves.toEqual({
      status: "ok",
      point: { lat: 7.07, lng: 125.61 },
    });
  });
});

describe("on the web build", () => {
  const { Platform } = jest.requireActual("react-native") as typeof import("react-native");
  const realOS = Platform.OS;
  const nav = globalThis.navigator as unknown as { geolocation?: unknown };
  const realGeo = nav.geolocation;

  afterEach(() => {
    Object.defineProperty(Platform, "OS", { value: realOS, configurable: true });
    Object.defineProperty(nav, "geolocation", { value: realGeo, configurable: true });
  });

  it("asks the browser instead of saying the app needs a rebuild", async () => {
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    const getCurrentPosition = jest.fn((ok: (p: unknown) => void, _fail: unknown, _options: unknown) =>
      ok({ coords: { latitude: 7.0844, longitude: 125.6147, accuracy: 85 } }),
    );
    Object.defineProperty(nav, "geolocation", { value: { getCurrentPosition }, configurable: true });
    await expect(requestCurrentLocation()).resolves.toEqual({
      status: "ok",
      point: { lat: 7.0844, lng: 125.6147 },
      accuracyMeters: 85,
    });
    expect(getCurrentPosition.mock.calls[0][2]).toEqual(expect.objectContaining({ enableHighAccuracy: true }));
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("says location is off when the browser is refused", async () => {
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    const getCurrentPosition = jest.fn((_ok: unknown, fail: (e: { code: number }) => void) => fail({ code: 1 }));
    Object.defineProperty(nav, "geolocation", { value: { getCurrentPosition }, configurable: true });
    await expect(requestCurrentLocation()).resolves.toEqual({ status: "denied", message: LOCATION_DENIED });
  });
});

describe("locateForDefault (Express's default place)", () => {
  const HERE = { coords: { latitude: 7.073, longitude: 125.613 } };

  it("reads the position without a dialog when location is allowed", async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    Location.getCurrentPositionAsync.mockResolvedValue(HERE);
    await expect(locateForDefault(true)).resolves.toEqual({ status: "ok", point: { lat: 7.073, lng: 125.613 } });
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("answers not yet, without a dialog, while the phone has not decided and nothing asked", async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: "undetermined", canAskAgain: true });
    await expect(locateForDefault(false)).resolves.toBeNull();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it("raises the dialog while undecided when asked, and reads once it is allowed", async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: "undetermined", canAskAgain: true });
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    Location.getCurrentPositionAsync.mockResolvedValue(HERE);
    await expect(locateForDefault(true)).resolves.toEqual({ status: "ok", point: { lat: 7.073, lng: 125.613 } });
    expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it("never asks again once the phone said no", async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: "denied", canAskAgain: true });
    await expect(locateForDefault(true)).resolves.toEqual({ status: "denied", message: LOCATION_DENIED });
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it("says unavailable, with no point, when the permission read fails", async () => {
    Location.getForegroundPermissionsAsync.mockRejectedValue(new Error("no services"));
    await expect(locateForDefault(true)).resolves.toEqual({ status: "unavailable", message: LOCATION_UNAVAILABLE });
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("says a rebuild is needed when the native module is missing", async () => {
    jest.mocked(nativeModules.getLocationNative).mockReturnValueOnce(null).mockReturnValueOnce(null);
    await expect(locateForDefault(true)).resolves.toEqual({ status: "unavailable", message: LOCATION_NEEDS_REBUILD });
  });

  it("gives up with no point when the read times out", async () => {
    jest.useFakeTimers();
    try {
      Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
      Location.getCurrentPositionAsync.mockImplementation(() => new Promise(() => undefined));
      const answer = jest.fn();
      void locateForDefault(true).then(answer);
      await jest.advanceTimersByTimeAsync(PRECISE_FIX_TIMEOUT_MS + FALLBACK_FIX_TIMEOUT_MS);
      expect(answer).toHaveBeenCalledWith({ status: "unavailable", message: LOCATION_UNAVAILABLE });
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("locateForDefault never opens a dialog it was not meant to", () => {
  const HERE = { coords: { latitude: 7.073, longitude: 125.613 } };

  it("keeps Android's location-settings dialog shut on both reads", async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    Location.getCurrentPositionAsync.mockRejectedValueOnce(new Error("provider off")).mockResolvedValueOnce(HERE);
    await expect(locateForDefault(false)).resolves.toEqual({ status: "ok", point: { lat: 7.073, lng: 125.613 } });
    expect(Location.getCurrentPositionAsync.mock.calls).toEqual([
      [{ accuracy: 5, mayShowUserSettingsDialog: false }],
      [{ accuracy: 3, mayShowUserSettingsDialog: false }],
    ]);
  });

  it("keeps it shut after the permission dialog is allowed too", async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: "undetermined", canAskAgain: true });
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    Location.getCurrentPositionAsync.mockResolvedValue(HERE);
    await locateForDefault(true);
    expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 5, mayShowUserSettingsDialog: false });
  });

  it("leaves a tap on Use my location as it was", async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    Location.getCurrentPositionAsync.mockResolvedValue(HERE);
    await requestCurrentLocation();
    expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 5 });
  });

  it("opens Android's location settings dialog at most once per tap (review B5)", async () => {
    // The provider is off: the satellite read offers the dialog and is refused,
    // so the rougher read that follows must not offer it again.
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true, status: "granted" });
    Location.getCurrentPositionAsync.mockRejectedValueOnce(new Error("provider off")).mockRejectedValueOnce(new Error("provider off"));
    await expect(requestCurrentLocation()).resolves.toMatchObject({ status: "unavailable" });
    expect(Location.getCurrentPositionAsync.mock.calls).toEqual([
      [{ accuracy: 5 }],
      [{ accuracy: 3, mayShowUserSettingsDialog: false }],
    ]);
  });

  it("does not raise the permission dialog once the place is no longer wanted", async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false, status: "undetermined", canAskAgain: true });
    await expect(locateForDefault(true, () => false)).resolves.toBeNull();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe("placeListLocationNote (prodqa 1206)", () => {
  it("points at the saved places a sheet without a search field actually lists", () => {
    const denied = placeListLocationNote({ status: "denied", message: LOCATION_DENIED });
    expect(denied).toBe("Location is off for GRIDGO. Choose a saved place, or allow location in the phone's settings.");
    expect(denied).not.toMatch(/Search/);
    expect(placeListLocationNote({ status: "unavailable", message: LOCATION_UNAVAILABLE })).toBe(
      "This phone cannot share a location. Choose a saved place.",
    );
    expect(placeListLocationNote({ status: "unavailable", message: LOCATION_NEEDS_REBUILD })).toBe(
      "Pinning your location needs a rebuilt GRIDGO app on this phone. Choose a saved place.",
    );
  });
});
