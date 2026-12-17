import AsyncStorage from "@react-native-async-storage/async-storage";

import { draftOf } from "@/lib/orderDraft";
import { draftFor, placeFor, requestInPath, requestIsOpen, useOrderResume } from "@/store/orderResume";
import { useSession } from "@/store/session";
import { job } from "@/test/serviceOrder";

const resume = () => useOrderResume.getState();
const draft = draftOf(
  { ...job, links: [{ url: "https://files.example/private" }] as never, specialInstructions: "Call me first" },
  "preview",
  { category: "marketing_collateral", timing: { mode: "now" } },
);

beforeEach(() => resume().reset());

it("keeps an order for its own client only", () => {
  resume().remember({}, "client_1", { draft });
  expect(draftFor("client_1")).toEqual(draft);
  expect(draftFor("client_2")).toBeUndefined();
  expect(placeFor(null)).toBeNull();
});

it("stores file IDs and choices, never a name, link, note or price", async () => {
  resume().remember({}, "client_1", { draft });
  await new Promise((done) => setTimeout(done, 0));
  const stored = (await AsyncStorage.getItem("gridgo.client.orderResume.v1"))!;
  expect(JSON.parse(stored).state).toMatchObject({ owner: "client_1", place: { draft: { fileIds: ["art"], step: "preview", hadLinks: true, hadNotes: true } } });
  expect(stored).not.toMatch(/Sample\.pdf|files\.example|Call me first|Minor/);
});

it("drops the order when its screen closes, and lets no other screen drop it", () => {
  const screen = {};
  resume().remember(screen, "client_1", { request: "ofr_1" });
  expect(requestIsOpen("ofr_1")).toBe(true);
  resume().leave({});
  expect(placeFor("client_1")).toEqual({ request: "ofr_1" });
  resume().leave(screen);
  expect(placeFor("client_1")).toBeNull();
  expect(requestIsOpen("ofr_1")).toBe(false);
});

it("keeps it for the same client when the session ended under the screen", () => {
  const screen = {};
  resume().remember(screen, "client_1", { request: "ofr_1" });
  resume().leave(screen, true);
  expect(placeFor("client_1")).toEqual({ request: "ofr_1" });
});

it("forgets the order and a held link on sign-out", () => {
  useSession.setState({ signingOut: false });
  resume().remember({}, "client_1", { draft });
  resume().hold({ requestId: "ofr_1", one: "1" });
  useSession.setState({ signingOut: true });
  expect(placeFor("client_1")).toBeNull();
  expect(resume().takeLink()).toBeNull();
  useSession.setState({ signingOut: false });
});

it.each([
  ["/services?one=1&requestId=ofr_1", { requestId: "ofr_1", one: "1" }],
  ["gridgo://services?requestId=ofr_1&one=1", { requestId: "ofr_1", one: "1" }],
  ["/services?one=1&requestId=ofr_1&repeat=ord_1", null],
  ["/services?requestId=ofr_1", { requestId: "ofr_1" }],
  ["/services?one=1&requestId=../account", null],
  ["/order/ofr_1", null],
])("reads the request in %s as %s", (path, link) => {
  expect(requestInPath(path)).toEqual(link);
});
