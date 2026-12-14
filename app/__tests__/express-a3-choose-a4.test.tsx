import { act, fireEvent, screen } from "@testing-library/react-native";

import ExpressScreen from "@/app/express/index";
import type { StoredFile } from "@/lib/api";
import { a3PaperVariants } from "@/lib/expressA3";
import { geometryKey, specKey } from "@/lib/expressPreview";
import { fromKey, useExpress } from "@/store/express";
import { PLACE } from "@/test/expressPreviewFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Stack: { Screen: () => null },
    useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("@/hooks/useExpressDefaultPlace", () => ({ useExpressDefaultPlace: jest.fn() }));
jest.mock("@/hooks/useExpressPrinterRead", () => ({ useExpressPrinterRead: jest.fn() }));
jest.mock("@/hooks/usePrinterLocations", () => ({ usePrinterLocations: () => null }));
jest.mock("@/hooks/useScreenFocused", () => ({ useScreenFocused: () => true }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(async () => []),
  readExpressPrinters: jest.fn(async () => ({ shops: [], sort: "nearby", expanded: false, expandedZones: [], expansionReason: null, fareBands: [] })),
  getFile: jest.fn(() => new Promise(() => undefined)),
  getPagePreviewUrl: jest.fn(() => new Promise(() => undefined)),
  getSettings: jest.fn(async () => ({ deliveryFeeBands: [] })),
}));

// gridgo-client#601: one press per file (see AGENTS.md).

const A3_FILE = {
  fileId: "file_a3",
  originalFilename: "Poster-Deck.pdf",
  state: "ready",
  detectedContentType: "application/pdf",
  size: 520_000,
  detected: { pageCount: 10, pageSize: "A3", widthMilli: 297_000, heightMilli: 420_000 },
} as StoredFile;

it("choosing 'Shrink to fit A4' sets A4 fit-to-page, clears the old warning, and enables Continue", async () => {
  useExpress.getState().reset();
  useExpress.getState().addFile(A3_FILE);
  const print = useExpress.getState().prints[0];
  const where = { place: PLACE, fulfilment: "pickup" as const };
  const variants = a3PaperVariants([print], A3_FILE.fileId);
  const pages = Array.from({ length: 10 }, (_, i) => ({ page: i + 1, strongColourBps: 0, measuredTier: "bw" as const }));
  useExpress.setState({
    step: "files",
    whoPrints: "on",
    place: PLACE,
    fulfilment: "pickup",
    previews: { [specKey(print)]: { fileId: A3_FILE.fileId, analysisKey: "a".repeat(64), status: "ready", pages } },
    measures: { [geometryKey(print)]: pages },
    fromPrices: {
      [fromKey(variants.a3, where)]: { status: "ready", minor: 12000 },
      [fromKey(variants.a4, where)]: { status: "ready", minor: 4500 },
    },
  });

  await renderScreen(<ExpressScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "Shrink to fit A4, From ₱45" }));

  expect(useExpress.getState().prints[0]).toMatchObject({
    paper: "a4",
    layout: "fit_to_paper",
    a3Choice: "a4",
    acceptedWarnings: ["paper_size_mismatch"],
  });
  const continueBtn = await screen.findByRole("button", { name: "Continue" });
  expect(continueBtn.props.accessibilityState).toMatchObject({ disabled: false });
  expect(screen.getByRole("button", { name: "Shrink to fit A4, From ₱45" }).props.accessibilityState).toMatchObject({ selected: true });

  await act(async () => useExpress.getState().goTo("preview"));
  expect(await screen.findByRole("radio", { name: "A4, 210×297 mm" })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "A4, 210×297 mm" }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByText("10 pages · Prints on A4")).toBeTruthy();
  expect(screen.queryByText("10 pages · A3")).toBeNull();
  expect(screen.queryByText("File is A3, printing on A4")).toBeNull();
  expect(screen.getByRole("checkbox", { name: "Looks right" }).props.accessibilityState).toMatchObject({ disabled: false });
});
