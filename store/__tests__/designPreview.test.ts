import { me, type User } from "@/lib/api";
import { clientBuild } from "@/lib/clientBuild";
import { paperEnabled, previewAccess, quotesEnabled, refreshDesignPreview, setPreviewAccount, useDesignPreview } from "@/store/designPreview";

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

it("grants paper only after a fresh signed individual read and revokes it independently", async () => {
  const user: User = { ...tester, accountType: "individual", designPreview: { ...tester.designPreview!, paperBooking: true } };
  setPreviewAccount(user);
  expect(state().paperBooking).toBe(false);
  read.mockResolvedValueOnce(user);
  await refreshDesignPreview();
  expect(state().paperBooking).toBe(true);
  read.mockResolvedValueOnce(tester);
  await refreshDesignPreview();
  expect(state()).toMatchObject({ enabled: true, paperBooking: false });
  read.mockResolvedValueOnce({ ...user, accountType: "business" });
  await refreshDesignPreview();
  expect(state().paperBooking).toBe(false);
  read.mockResolvedValueOnce(user);
  await refreshDesignPreview();
  expect(paperEnabled(state())).toBe(true);
  read.mockRejectedValueOnce(new Error("offline"));
  const check = refreshDesignPreview();
  expect(paperEnabled(state())).toBe(false);
  await check;
  expect(state().paperBooking).toBe(false);
});

it("requires the fresh quotes grant and clears it on failure and account change", async () => {
  const user = {...tester,designPreview:{ ...tester.designPreview!,quotes:true }};
  setPreviewAccount(user);
  expect(state().quotes).toBe(false);
  read.mockResolvedValueOnce(user);
  await refreshDesignPreview();
  expect(state().quotes).toBe(true);
  read.mockRejectedValueOnce(new Error("offline"));
  await refreshDesignPreview();
  expect(state().quotes).toBe(false);
  read.mockResolvedValueOnce(user);
  await refreshDesignPreview();
  setPreviewAccount({...user,id:"another"});
  expect(state().quotes).toBe(false);
});

it("retains only an admitted product route through an outage, never a grant or another session", async () => {
  setPreviewAccount(tester);
  read.mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("offline"));
  await refreshDesignPreview();
  expect(state()).toMatchObject({ enabled: false, failed: true, retainProduct: true });
  await refreshDesignPreview();
  expect(state().retainProduct).toBe(true);
  read.mockResolvedValueOnce({ ...tester, designPreview: null });
  await refreshDesignPreview();
  expect(state()).toMatchObject({ enabled: false, failed: false, retainProduct: false });
  setPreviewAccount({ ...tester, id: "other", designPreview: null });
  read.mockRejectedValueOnce(new Error("offline"));
  await refreshDesignPreview();
  expect(state()).toMatchObject({ enabled: false, failed: true, retainProduct: false });
});

const all = { quotes: true, paperBooking: true, inStore: true };
const granted: User = { ...tester, accountType: "individual", designPreview: { ...tester.designPreview!, ...all } };
const off = { quotes: false, paperBooking: false, inStore: false };

it("leaves every separate grant off on a server that does not send one", async () => {
  setPreviewAccount({ ...granted, designPreview: tester.designPreview });
  read.mockResolvedValueOnce({ ...granted, designPreview: tester.designPreview });
  await refreshDesignPreview();
  expect(state()).toMatchObject({ enabled: true, ...off });
  const odd = { quotes: "true", paperBooking: 1, inStore: "yes" } as never;
  read.mockResolvedValueOnce({ ...granted, designPreview: { ...tester.designPreview!, ...(odd as object) } });
  await refreshDesignPreview();
  expect(state()).toMatchObject({ enabled: true, ...off });
});

it.each([
  ["withdrawn", { designPreview: null }],
  ["below the minimum build", { designPreview: { ...granted.designPreview!, minimumBuilds: { android: 101, ios: 101 } } }],
  ["suspended", { accountStatus: "suspended" }],
  ["another account", { id: "other" }],
])("clears every separate grant when the read says %s", async (_, change) => {
  setPreviewAccount(granted);
  read.mockResolvedValueOnce(granted);
  await refreshDesignPreview();
  expect(state()).toMatchObject({ enabled: true, ...all });
  read.mockResolvedValueOnce({ ...granted, ...change } as User);
  await refreshDesignPreview();
  expect(state()).toMatchObject({ enabled: false, retainProduct: false, ...off });
});

it.each([["sign-out", null], ["an account change", { ...tester, id: "other", designPreview: null }]])(
  "ignores a late grant or failure after %s", async (_, next) => {
    for (const settle of [() => Promise.resolve(granted), () => Promise.reject(new Error("offline"))]) {
      setPreviewAccount(granted);
      let release!: () => void;
      read.mockReturnValueOnce(new Promise<void>(resolve => { release = resolve; }).then(settle));
      const late = refreshDesignPreview();
      setPreviewAccount(next as User | null);
      release();
      await late;
      expect(state()).toMatchObject({ enabled: false, owner: next?.id ?? null, failed: false, retainProduct: false, ...off });
      expect(quotesEnabled(state()) || paperEnabled(state())).toBe(false);
    }
  });
