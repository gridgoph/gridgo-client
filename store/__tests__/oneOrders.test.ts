import AsyncStorage from "@react-native-async-storage/async-storage";

import { rememberOrder, reorderRequest } from "@/store/oneOrders";
import { useSession } from "@/store/session";
import { setFlows } from "@/test/flowSwitches";

const KEY = "gridgo.client.oneOrders.v1";
const kept = async () => {
  await new Promise((done) => setTimeout(done, 0));
  return Object.keys(JSON.parse((await AsyncStorage.getItem(KEY)) ?? "{}").state?.requests ?? {});
};
beforeEach(() => {
  setFlows({ one: true });
  useSession.setState({ signingOut: false, user: { id: "client_1", role: "client" } as never });
});

it("forgets which requests orders came from on sign-out", async () => {
  rememberOrder("ord_1", "ofr_1");
  expect(reorderRequest("ord_1")).toBe("ofr_1");
  useSession.setState({ signingOut: true });
  expect(reorderRequest("ord_1")).toBeUndefined();
  expect(await kept()).toEqual([]);
});

it("keeps the newest 50", async () => {
  for (let n = 1; n <= 55; n++) rememberOrder("ord_" + n, "ofr_" + n);
  expect(await kept()).toHaveLength(50);
  expect(reorderRequest("ord_5")).toBeUndefined();
  expect(reorderRequest("ord_55")).toBe("ofr_55");
});

it("offers nothing with the switch off", () => {
  rememberOrder("ord_1", "ofr_1");
  setFlows({});
  expect(reorderRequest("ord_1")).toBeUndefined();
});
