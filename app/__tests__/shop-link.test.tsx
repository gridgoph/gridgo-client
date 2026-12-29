import { act } from "@testing-library/react-native";
import * as install from "@/lib/shopInstall";
import * as WebBrowser from "expo-web-browser";
import * as api from "@/lib/api";
import { usePendingPage } from "@/store/pendingPage";
import { refreshDesignPreview } from "@/store/designPreview";
import { at, launch, pass, reset, signIn, signOut } from "@/test/closedAppLinks";

const person: api.User = { id: "u1", name: "", email: "", role: "client" };
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }));
const tester = { ...person, designPreview: { enabled: true, minimumBuilds: { android: 0, ios: 0 } } };
jest.setTimeout(20_000);
beforeEach(reset);
afterEach(() => jest.restoreAllMocks());

it("holds the shop sign until the authenticated check completes and removes the page on withdrawal", async () => {
  let complete!: (user: api.User) => void;
  const read = jest.spyOn(api, "me").mockReturnValue(new Promise(done => { complete = done; }));
  await launch("/s/ab-1234");
  await signIn();
  expect(at()).toBe("/home");
  expect(usePendingPage.getState().path).toBe("/scan?code=AB-1234");
  await act(async () => complete(tester));
  await pass();
  expect(at()).toBe("/scan?code=AB-1234");
  read.mockResolvedValue(person);
  await act(refreshDesignPreview);
  await pass();
  expect(at()).toBe("/home");
});

it("drops an ordinary account’s sign before the next account signs in", async () => {
  const read = jest.spyOn(api, "me").mockResolvedValue(person);
  await launch("/s/AB-1234");
  await signIn();
  expect(at()).toBe("/home");
  expect(usePendingPage.getState().path).toBeNull();
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://gridgo.talasora.com/s/AB-1234");
  await signOut();
  read.mockResolvedValue({ ...tester, id: "u2" });
  await signIn("u2");
  expect(at()).toBe("/home");
});

it("keeps the Play result if a newer identity check fails during the read", async () => {
  let complete!: (code: string) => void;
  const read = jest.spyOn(api, "me").mockResolvedValue(tester);
  jest.spyOn(install, "takeShopInstall")
    .mockReturnValueOnce(new Promise(done => { complete = done; }))
    .mockResolvedValue(null);
  await launch("/");
  await signIn();
  read.mockRejectedValueOnce(new Error("offline"));
  await act(refreshDesignPreview);
  await act(async () => complete("XY-0001"));
  await pass();
  expect(at()).toBe("/home");
  expect(usePendingPage.getState().path).toBe("/scan?code=XY-0001");
  await act(refreshDesignPreview);
  await pass();
  expect(at()).toBe("/scan?code=XY-0001");
});

it("opens a deferred shop once the first account is confirmed", async () => {
  jest.spyOn(api, "me").mockResolvedValue(tester);
  jest.spyOn(install, "takeShopInstall").mockResolvedValueOnce("XY-0001");
  await launch("/");
  await signIn();
  expect(at()).toBe("/scan?code=XY-0001");
});

it("returns a confirmed ordinary install to its public sign without granting the scanner", async () => {
  jest.spyOn(api, "me").mockResolvedValue(person);
  jest.spyOn(install, "takeShopInstall").mockResolvedValueOnce("QS-0123");
  await launch("/");
  await signIn();
  expect(at()).toBe("/home");
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://gridgo.talasora.com/s/QS-0123");
  expect(usePendingPage.getState().path).toBeNull();
});

it("keeps the install unclaimed through a failed access check", async () => {
  const read = jest.spyOn(api, "me").mockRejectedValue(new Error("offline"));
  const claim = jest.spyOn(install, "takeShopInstall").mockResolvedValueOnce("XY-0001");
  await launch("/");
  await signIn();
  expect(claim).not.toHaveBeenCalled();
  read.mockResolvedValue(tester);
  await act(refreshDesignPreview);
  await pass();
  expect(at()).toBe("/scan?code=XY-0001");
});

it("never hands a delayed Android install result to another account", async () => {
  let complete!: (code: string) => void;
  const read = jest.spyOn(api, "me").mockResolvedValue(tester);
  const claim = jest.spyOn(install, "takeShopInstall")
    .mockReturnValueOnce(new Promise(done => { complete = done; }))
    .mockResolvedValue(null);
  await launch("/");
  await signIn();
  expect(claim).toHaveBeenCalled();
  await signOut();
  read.mockResolvedValue({ ...tester, id: "u2" });
  await signIn("u2");
  await act(async () => complete("XY-0001"));
  await pass();
  expect(at()).toBe("/home");
  expect(usePendingPage.getState().path).toBeNull();
});
