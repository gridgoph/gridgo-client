import { act, fireEvent, screen } from "@testing-library/react-native";

import ExpressScreen from "@/app/express/index";
import * as api from "@/lib/api";
import { geometryKey, specKey } from "@/lib/expressPreview";
import { useExpress } from "@/store/express";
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
  prepareExpressPreview: jest.fn(),
  readExpressPrinters: jest.fn(),
  getFile: jest.fn(() => new Promise(() => undefined)),
  getPagePreviewUrl: jest.fn(() => new Promise(() => undefined)),
  getSettings: jest.fn(async () => ({ deliveryFeeBands: [] })),
}));

// gridgo-client#601: live loadFromPrice for a mixed file where A3 has no listed
// nearby price (Ask-price shop only) and A4 has a listed price. One press.

const MIXED_FILE = {
  fileId: "file_mixed",
  originalFilename: "Thesis-With-Charts.pdf",
  state: "ready",
  detectedContentType: "application/pdf",
  size: 640_000,
  detected: {
    pageCount: 10,
    pageSize: "A4",
    widthMilli: 210_000,
    heightMilli: 297_000,
    pageEnvelope: { shortSideMilli: 297_000, longSideMilli: 420_000, mixed: true },
  },
} as api.StoredFile;

const PAGES = Array.from({ length: 10 }, (_, i) => ({ page: i + 1, strongColourBps: 0, measuredTier: "bw" as const }));

it("loads A4 and A3 prices from POST /express/shops, shows 'Shop prices it' when A3 is ask-price only, and chooses A3 cleanly", async () => {
  jest.mocked(api.prepareExpressPreview).mockImplementation(async (body) =>
    body.files.map((row) => ({
      fileId: row.fileId,
      analysisKey: row.paper === "a3" ? "b".repeat(64) : "a".repeat(64),
      status: "ready",
      pages: PAGES,
    })),
  );
  jest.mocked(api.readExpressPrinters).mockImplementation(async (body) => {
    const paper = body.files[0]?.paper;
    if (paper === "a3") {
      // Shops price A3 themselves (askPrice, no totalMinor): never invent a peso figure.
      return {
        shops: [{ supplierId: "shop_a3", askPrice: true, selectable: false } as unknown as api.ExpressShop],
        sort: "nearby",
        expanded: false,
        expandedZones: [],
        expansionReason: null,
        fareBands: [],
      };
    }
    return {
      shops: [
        { supplierId: "shop_1", selectable: true, quote: { totalMinor: 4500 } } as unknown as api.ExpressShop,
        { supplierId: "shop_2", selectable: true, quote: { totalMinor: 5200 } } as unknown as api.ExpressShop,
      ],
      sort: "nearby",
      expanded: false,
      expandedZones: [],
      expansionReason: null,
      fareBands: [],
    };
  });

  useExpress.getState().reset();
  useExpress.getState().addFile(MIXED_FILE);
  const print = useExpress.getState().prints[0];
  useExpress.setState({
    step: "files",
    whoPrints: "on",
    place: PLACE,
    fulfilment: "pickup",
    previews: { [specKey(print)]: { fileId: MIXED_FILE.fileId, analysisKey: "a".repeat(64), status: "ready", pages: PAGES } },
    measures: { [geometryKey(print)]: PAGES },
  });

  await renderScreen(<ExpressScreen />);

  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  expect(screen.getByRole("button", { name: "Print on A3, Shop prices it" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Shrink to fit A4, From ₱45" })).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: "Print on A3, Shop prices it" }));
  expect(useExpress.getState().prints[0]).toMatchObject({ paper: "a3", a3Choice: "a3" });

  await act(async () => {
    useExpress.getState().goTo("preview");
  });
  expect(await screen.findByRole("radio", { name: "A3, 297×420 mm" })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "A3, 297×420 mm" }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByText("10 pages · Prints on A3")).toBeTruthy();
  expect(screen.queryByText("10 pages · A4")).toBeNull();
  expect(screen.queryByText(/File is /)).toBeNull();
});
