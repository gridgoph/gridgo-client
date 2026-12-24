import type AsyncStorageType from "@react-native-async-storage/async-storage";

const LINK = "JVNs_AtGFFDw3w5Xpiq7VL_9aRIdN43OUpd1n6LiyGA";
const OLD = "Older_token_from_an_earlier_launch_00000000";
const saved = (state: object) => JSON.stringify({ state, version: 0 });

/** A launch whose phone answers with the saved copy only when told to. */
function launch<T>(load: () => T, copy: string | null) {
  let answer!: (value: string | null) => void;
  let store!: T;
  let storage!: typeof AsyncStorageType;
  jest.isolateModules(() => {
    storage = require("@react-native-async-storage/async-storage");
    jest.spyOn(storage, "getItem").mockImplementation(() => new Promise((done) => { answer = done; }));
    jest.spyOn(storage, "setItem").mockResolvedValue(undefined);
    store = load();
  });
  const read = async () => {
    answer(copy);
    await new Promise((done) => setTimeout(done, 0));
  };
  return { store, read, storage };
}

afterEach(() => jest.restoreAllMocks());

describe.each([
  ["group invite", () => require("@/store/pendingGroupInvite").usePendingGroupInvite],
  ["member link", () => require("@/store/pendingJoin").usePendingJoin],
])("a %s held before the saved copy is read", (_what, load) => {
  it("is not lost to a saved none", async () => {
    const { store, read } = launch(load, saved({ token: null }));
    store.getState().hold(LINK);
    await read();
    expect(store.getState().token).toBe(LINK);
  });

  it("wins over an older saved link", async () => {
    const { store, read } = launch(load, saved({ token: OLD }));
    store.getState().hold(LINK);
    await read();
    expect(store.getState().token).toBe(LINK);
  });

  it("stays opened, and the older link stays gone", async () => {
    const { store, read, storage } = launch(load, saved({ token: OLD }));
    store.getState().hold(LINK);
    store.getState().clear();
    await read();
    expect(store.getState().token).toBeNull();
    expect(storage.setItem).toHaveBeenLastCalledWith(expect.any(String), saved({ token: null }));
  });

  it("still brings back a link saved before sign-up", async () => {
    const { store, read } = launch(load, saved({ token: OLD }));
    await read();
    expect(store.getState().token).toBe(OLD);
  });
});

describe("the order to return to", () => {
  const load = () => require("@/store/orderResume").useOrderResume;
  const old = saved({ owner: "client_1", place: { request: "ofr_old" } });

  it("keeps a held request link and still reads the saved order", async () => {
    const { store, read } = launch(load, old);
    store.getState().hold({ requestId: "ofr_1", one: "1" });
    await read();
    expect(store.getState()).toMatchObject({ link: { requestId: "ofr_1" }, place: { request: "ofr_old" }, hydrated: true });
  });

  it("keeps an order opened before the saved one is read", async () => {
    const { store, read } = launch(load, old);
    store.getState().remember({}, "client_1", { request: "ofr_new" });
    await read();
    expect(store.getState()).toMatchObject({ place: { request: "ofr_new" }, hydrated: true });
  });
});
