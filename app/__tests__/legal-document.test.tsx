import { act, fireEvent, screen } from "@testing-library/react-native";
import { Linking } from "react-native";

import LegalDocumentScreen from "@/app/legal/[versionId]";
import LegalLibraryScreen from "@/app/legal";
import * as api from "@/lib/api";
import { useLegalLibrary } from "@/store/legalLibrary";
import { renderScreen } from "@/test/renderScreen";

let mockVersionId: string | undefined;
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ versionId: mockVersionId }),
  useFocusEffect: (cb: () => void) => jest.requireActual("react").useEffect(cb, [cb]),
}));

const version: api.LegalVersion = {
  id: "version-1",
  documentId: "terms-of-service",
  version: 1,
  audience: "client",
  title: "Terms",
  text: "The complete first version.",
  placeholder: true,
  material: false,
  status: "placeholder",
  effectiveAt: "2026-01-01T00:00:00Z",
  pdfUrl: "/legal/versions/version-1/pdf",
};

beforeEach(() => {
  mockVersionId = version.id;
  useLegalLibrary.setState(useLegalLibrary.getInitialState());
});
afterEach(() => jest.restoreAllMocks());

it("shows a stable empty library on a successful read with no documents", async () => {
  jest.spyOn(api, "listLegalDocuments").mockResolvedValue([]);
  await renderScreen(<LegalLibraryScreen />);
  expect(await screen.findByText("No documents published yet.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Your data" })).toBeTruthy();
});

it("keeps the exact cached text readable offline, without adding another notice", async () => {
  useLegalLibrary.setState({ documents: [version] });
  jest.spyOn(api, "getLegalVersion").mockRejectedValue(new Error("offline"));
  await renderScreen(<LegalDocumentScreen />);
  expect(screen.getByText(version.text).props.selectable).toBe(true);
  expect(screen.getByText("Placeholder")).toBeTruthy();
  expect(screen.queryByText(/ask you to agree/)).toBeNull();
});

it("retires the last version and its pending PDF when a new link fails, then retries in place", async () => {
  const next = { ...version, id: "version-2", text: "Updated text", version: 2, pdfUrl: null };
  const read = jest.spyOn(api, "getLegalVersion").mockResolvedValueOnce(version)
    .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(next);
  let finish!: (value: Awaited<ReturnType<typeof api.getLegalVersionPdf>>) => void;
  const pdf = jest.spyOn(api, "getLegalVersionPdf").mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);

  const { rerender } = await renderScreen(<LegalDocumentScreen />);
  await fireEvent.press(await screen.findByRole("link"));
  expect(pdf).toHaveBeenCalledWith(version.id);
  mockVersionId = next.id;
  await rerender(<LegalDocumentScreen />);
  expect(screen.queryByText(version.text)).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
  await act(async () => { finish({ url: "https://example.test/old.pdf", expiresAt: "", expiresInSeconds: 5 }); });
  expect(open).not.toHaveBeenCalled();
  await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
  expect(read).toHaveBeenLastCalledWith(next.id);
  expect(await screen.findByText(next.text)).toBeTruthy();
});

it("rejects a mismatched version and handles an incomplete link", async () => {
  mockVersionId = "another-version";
  const read = jest.spyOn(api, "getLegalVersion").mockResolvedValue(version);
  const { rerender } = await renderScreen(<LegalDocumentScreen />);
  expect(await screen.findByText("Could not open this document")).toBeTruthy();
  expect(screen.queryByText(version.text)).toBeNull();
  mockVersionId = undefined;
  await rerender(<LegalDocumentScreen />);
  expect(screen.getByText("Incomplete link")).toBeTruthy();
  expect(read).toHaveBeenCalledTimes(1);
});
