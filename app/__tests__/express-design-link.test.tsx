import { screen } from "@testing-library/react-native";

import { FilesStep } from "@/components/express/FilesStep";
import type { ArtworkLink, ArtworkLinkCheck, PlatformSettings, StoredFile } from "@/lib/api";
import { checkKey } from "@/lib/designLink";
import { EXPRESS_LINK_FIELD } from "@/lib/expressDesignLinks";
import { defaultPrint } from "@/lib/express";
import { useDesignLink } from "@/store/designLink";
import { useExpress } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/nativeModules", () => ({
  FILE_PICKER_NEEDS_REBUILD: "rebuild",
  getDocumentPickerNative: () => null,
}));

const FILE = {
  fileId: "file_1",
  state: "ready",
  originalFilename: "flyer.pdf",
  size: 120_000,
  detectedContentType: "application/pdf",
  detected: { pageCount: 2, pageSize: "A4", widthMilli: 210_000, heightMilli: 297_000 },
} as StoredFile;

const CANVA = "https://www.canva.com/design/DAF1/view";
const LINK: ArtworkLink = { formatCode: "canva_link", url: CANVA };
const PUBLIC: ArtworkLinkCheck = { ok: true, reachable: true, httpStatus: 200, provider: "canva", access: "public_view", message: "" };

/** The status marks carrying `label`: the icon's own label repeats on its drawn shapes. */
function ticks(label: string) {
  return screen.getAllByLabelText(label).filter((node) => String(node.type) === "RNSVGSvgView");
}

function settings(overrides: Partial<PlatformSettings> = {}) {
  usePlatformSettings.setState({
    settings: { issueWindowHours: 48, deliveryFeeBands: [], serviceFeeRateBps: 300, ...overrides },
  });
}

beforeEach(() => {
  useExpress.getState().reset();
  useDesignLink.getState().reset();
  settings({ expressDesignLinks: true });
});

// Every test draws a state from the stores; none presses (AGENTS.md, the double-press trap).
describe("Express Files step design links", () => {
  it("offers no link on a GRIDGO that does not keep links on Express, and says to download it", async () => {
    settings();
    await renderScreen(<FilesStep />);
    expect(screen.queryByRole("button", { name: "Paste a link" })).toBeNull();
    expect(screen.getByText("From Drive or Canva? Download it first, then add it here.")).toBeTruthy();
  });

  it("offers Paste a link beside the upload where GRIDGO keeps links", async () => {
    await renderScreen(<FilesStep />);
    expect(screen.getByRole("button", { name: "Paste a link" })).toBeTruthy();
    expect(screen.getByText("Design on Canva or Drive? Add the file, and paste the link too.")).toBeTruthy();
  });

  it("a link alone is listed, and asks for the file the price is counted from", async () => {
    useExpress.setState({ links: [LINK] });
    useDesignLink.setState({ checks: { [checkKey(LINK)]: { phase: "checked", check: PUBLIC } } });
    await renderScreen(<FilesStep />);
    expect(screen.getByText("Canva link")).toBeTruthy();
    expect(screen.getByText("canva.com/design/DAF1/view")).toBeTruthy();
    expect(ticks("Anyone with the link can view it")).toHaveLength(1);
    expect(
      screen.getByText("Add the file too. GRIDGO counts the pages from the file; the link goes to the shop with it."),
    ).toBeTruthy();
  });

  it("lists the file and the link together", async () => {
    useExpress.setState({ files: [FILE], prints: [defaultPrint(FILE)], links: [LINK] });
    await renderScreen(<FilesStep />);
    expect(screen.getByText("flyer.pdf")).toBeTruthy();
    expect(screen.getByText("Canva link")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove Canva link" })).toBeTruthy();
  });

  it("holds a private Canva link in the field with the regular wording, off the order", async () => {
    useExpress.setState({ linkOpen: true });
    useDesignLink.setState({
      drafts: { [EXPRESS_LINK_FIELD]: CANVA },
      committed: { [EXPRESS_LINK_FIELD]: CANVA },
      checks: {
        [checkKey(LINK)]: { phase: "checked", check: { ...PUBLIC, ok: false, access: "sign_in_required", httpStatus: 401 } },
      },
    });
    await renderScreen(<FilesStep />);
    expect(screen.getByLabelText("Design link")).toBeTruthy();
    expect(screen.getByText("This link is private")).toBeTruthy();
    expect(
      screen.getByText(
        "In the Share menu, set access to Anyone with the link, then paste it again. Or upload the file instead.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Canva link")).toBeNull();
  });

  it("says a missing Canva design could not be opened", async () => {
    useExpress.setState({ linkOpen: true });
    useDesignLink.setState({
      drafts: { [EXPRESS_LINK_FIELD]: CANVA },
      committed: { [EXPRESS_LINK_FIELD]: CANVA },
      checks: { [checkKey(LINK)]: { phase: "checked", check: { ...PUBLIC, ok: false, access: "not_found", httpStatus: 404 } } },
    });
    await renderScreen(<FilesStep />);
    expect(screen.getByText("We couldn't open this link")).toBeTruthy();
  });

  it("tells two links from one provider apart by their address (review of #594, F3)", async () => {
    const back: ArtworkLink = { formatCode: "canva_link", url: "https://www.canva.com/design/DABack2/view" };
    useExpress.setState({ files: [FILE], prints: [defaultPrint(FILE)], links: [LINK, back] });
    useDesignLink.setState({
      checks: {
        [checkKey(LINK)]: { phase: "checked", check: PUBLIC },
        [checkKey(back)]: { phase: "checked", check: PUBLIC },
      },
    });
    await renderScreen(<FilesStep />);
    expect(screen.getByText("canva.com/design/DAF1/view")).toBeTruthy();
    expect(screen.getByText("canva.com/design/DABack2/view")).toBeTruthy();
    expect(ticks("Anyone with the link can view it")).toHaveLength(2);
  });

  it.each([
    ["A3", { paper: "a3" as const }],
    ["plans", { product: "plans" as const }],
  ])("keeps the links on a %s draft visible and removable, and still offers one (re-check of #594, N1)", async (_name, print) => {
    useExpress.setState({ files: [FILE], prints: [{ ...defaultPrint(FILE), ...print }], links: [LINK] });
    await renderScreen(<FilesStep />);
    expect(screen.getByText("canva.com/design/DAF1/view")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove Canva link" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Paste a link" })).toBeTruthy();
    expect(screen.queryByText(/listed price/)).toBeNull();
  });

  it("offers no link on a group's files", async () => {
    useExpress.setState({ group: { id: "grp_1" } });
    await renderScreen(<FilesStep />);
    expect(screen.queryByRole("button", { name: "Paste a link" })).toBeNull();
  });
});
