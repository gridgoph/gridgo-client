import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { LegalNoticeBanner } from "@/components/legal/LegalNoticeBanner";
import type { LegalVersion } from "@/lib/api";
import { legalDocumentHref } from "@/lib/legal";
import { useLegalConsent } from "@/store/legalConsent";
import { useLegalNotices } from "@/store/legalNotices";
import { useSession } from "@/store/session";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const notices = ["Age policy", "Cookie notice"].map((title, index) =>
  ({ title, version: 1, id: String(index) }) as LegalVersion);

beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({ user: { id: "reader" } as never });
  useLegalConsent.setState({ userId: "reader", status: "clear", notices });
  useLegalNotices.setState({ hydrated: true, seen: { other: ["0"] } });
});

it("opens the policy group and remembers versions only for this reader", async () => {
  await render(<LegalNoticeBanner />);
  await fireEvent.press(screen.getByRole("link", { name: /2 new policies.*Age policy.*Cookie notice/ }));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/legal", params: { from: "notices" } });
  expect(useLegalNotices.getState().seen).toEqual({ reader: ["0", "1"], other: ["0"] });
  expect(screen.queryByRole("link")).toBeNull();
});

it("opens the only unseen version directly", async () => {
  useLegalNotices.setState({ seen: { reader: ["0"] } });
  await render(<LegalNoticeBanner />);
  await fireEvent.press(screen.getByRole("link", { name: "Cookie notice" }));
  expect(router.push).toHaveBeenCalledWith(legalDocumentHref(notices[1]));
});

it("can be dismissed without opening or accepting anything", async () => {
  const accept = jest.spyOn(useLegalConsent.getState(), "accept");
  await render(<LegalNoticeBanner />);
  await fireEvent.press(screen.getByLabelText("Dismiss the policy notice"));
  expect(screen.queryByRole("link")).toBeNull();
  expect(router.push).not.toHaveBeenCalled();
  expect(accept).not.toHaveBeenCalled();
  accept.mockRestore();
});

it.each(["other", "blocked"])("hides notices for a %s account", async (kind) => {
  useLegalConsent.setState(kind === "other" ? { userId: "other" } : { status: "blocked" });
  await render(<LegalNoticeBanner />);
  expect(screen.queryByRole("link")).toBeNull();
});
