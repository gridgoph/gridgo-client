import { me, type User } from "@/lib/api";
import { clientBuild } from "@/lib/clientBuild";
import { previewAccess, refreshDesignPreview, setPreviewAccount, useDesignPreview } from "@/store/designPreview";

jest.mock("@/lib/api", () => ({ me: jest.fn() }));
jest.mock("expo-constants", () => ({ executionEnvironment: "standalone" }));
jest.mock("expo-application", () => ({ nativeBuildVersion: "42", nativeApplicationVersion: "1.0.0" }));

const tester: User = { id: "one", role: "client", name: "", email: "",
  designPreview: { enabled: true, minimumBuilds: { android: 100, ios: 42 } } };
const read = jest.mocked(me);
const state = useDesignPreview.getState;
afterEach(() => setPreviewAccount(null));

it("identifies each native binary and compares only its own build", () => {
  const android = clientBuild("android", "1.0.123", "99");
  const ios = clientBuild("ios", "1.0.0", "42");
  expect(android?.header).toBe("client/1.0.123+99");
  expect(ios?.header).toBe("client-ios/1.0.0+42");
  expect(previewAccess("one", tester, android)).toEqual({ enabled: false, required: 100 });
  expect(previewAccess("one", tester, ios).enabled).toBe(true);
  expect(previewAccess("one", tester, clientBuild("ios", "1.0.0", "41")).required).toBe(42);
  for (const raw of [null, "0", "1e2", "abc", "1.0"]) {
    expect(previewAccess("one", tester, clientBuild("android", "1.0.0", raw)).enabled).toBe(true);
  }
});

it("requires an active client projection with valid limits", () => {
  for (const user of [null, { ...tester, designPreview: undefined }, { ...tester, id: "other" },
    { ...tester, role: "supplier" as const }, { ...tester, accountStatus: "removed" as const },
    { ...tester, designPreview: { enabled: true, minimumBuilds: { ios: -1, android: 0 } } }]) {
    expect(previewAccess("one", user)).toEqual({ enabled: false, required: null });
  }
});

it("drops an old session's answer even when the same person returns", async () => {
  setPreviewAccount(tester);
  let resolve!: (value: User) => void;
  read.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const pending = refreshDesignPreview();
  setPreviewAccount(null);
  setPreviewAccount({ ...tester, designPreview: undefined });
  resolve(tester);
  await pending;
  expect(state().enabled).toBe(false);
});

it("keeps an update on network failure and clears it on confirmed removal", async () => {
  setPreviewAccount({ ...tester, designPreview: { enabled: true, minimumBuilds: { ios: 50, android: 50 } } });
  read.mockRejectedValueOnce(new Error("offline"));
  await refreshDesignPreview();
  expect(state()).toMatchObject({ required: 50, failed: true });
  read.mockResolvedValueOnce({ ...tester, designPreview: undefined });
  await refreshDesignPreview();
  expect(state()).toMatchObject({ enabled: false, required: null, failed: false });
});

it("does not restore a grant after a newer foreground check turns it off", async () => {
  setPreviewAccount(tester);
  let resolve!: (value: User) => void;
  read.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const slow = refreshDesignPreview();
  read.mockResolvedValueOnce({ ...tester, designPreview: null });
  await refreshDesignPreview();
  resolve(tester);
  await slow;
  expect(state()).toMatchObject({ enabled: false, required: null, checking: false });
});
