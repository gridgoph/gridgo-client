import { screen } from "@testing-library/react-native";

import ShopChatScreen from "@/app/order/shop-chat";
import * as api from "@/lib/api";
import { expressChatFrom } from "@/lib/expressChat";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";
import { OPEN_CHAT, seedRequest } from "@/test/expressChatHarness";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ orderId: "order_1" }),
    useRouter: () => router,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("react-native-keyboard-controller", () => {
  const { View } = jest.requireActual("react-native");
  return { KeyboardAvoidingView: View };
});
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  getFile: jest.fn(),
  getExpressShopChat: jest.fn(),
}));

// UX review C-15: the header named GRIDGO's prepared copy ("print-ready.pdf")
// and called a mostly B&W file "Colour". It names the client's upload and
// says the colour is set page by page.
it("names the client's own file and its colour by page", async () => {
  seedRequest();
  const prepared = {
    fileId: "file_ready",
    sourceFileId: "file_upload",
    pages: { printed: 5 },
    copies: 1,
    colour: "colour",
    paper: "a4",
    sides: "one",
    layout: "",
    note: "",
    acceptedWarnings: [],
    printVersion: 2,
    colourMode: "auto",
  };
  jest.mocked(api.getOrder).mockResolvedValue(
    acceptFirstOrder({ artworkName: "print-ready.pdf" } as Partial<api.Order>, { printSettings: [prepared] as never }),
  );
  jest.mocked(api.getFile).mockResolvedValue({ fileId: "file_upload", originalFilename: "Research-Paper-Draft.pdf" } as api.StoredFile);
  jest.mocked(api.getExpressShopChat).mockResolvedValue({ chat: expressChatFrom(OPEN_CHAT), messages: [], nextAfter: null });
  await renderScreen(<ShopChatScreen />);

  expect(await screen.findByText("Research-Paper-Draft.pdf · 12 pages · A4 · Colour by page")).toBeTruthy();
  expect(api.getFile).toHaveBeenCalledWith("file_upload");
  expect(screen.queryByText(/print-ready\.pdf/)).toBeNull();
});

// Review of #517: an older payload names GRIDGO's prepared copy and has no
// upload behind it. The bar draws the pages and settings instead.
it("draws the pages and settings when the only name is the prepared copy's", async () => {
  seedRequest();
  const prepared = {
    fileId: "file_ready",
    pages: { printed: 5 },
    copies: 1,
    colour: "colour",
    paper: "a4",
    sides: "one",
    layout: "",
    note: "",
    acceptedWarnings: [],
    printVersion: 2,
    colourMode: "auto",
  };
  jest.mocked(api.getOrder).mockResolvedValue(
    acceptFirstOrder({ artworkName: "print-ready.pdf" } as Partial<api.Order>, { printSettings: [prepared] as never }),
  );
  jest.mocked(api.getFile).mockResolvedValue({ fileId: "file_ready", originalFilename: "print-ready.pdf" } as api.StoredFile);
  jest.mocked(api.getExpressShopChat).mockResolvedValue({ chat: expressChatFrom(OPEN_CHAT), messages: [], nextAfter: null });
  await renderScreen(<ShopChatScreen />);

  expect(await screen.findByText("12 pages · A4 · Colour by page")).toBeTruthy();
  expect(screen.queryByText(/print-ready\.pdf/)).toBeNull();
});
