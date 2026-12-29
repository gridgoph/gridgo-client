import { renderScreen } from "@/test/renderScreen";
import { fireEvent, screen } from "@testing-library/react-native";
import ScanScreen from "@/app/scan";
import { resolveShopCode } from "@/lib/api";
import { useDesignPreview } from "@/store/designPreview";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRootNavigationState: () => ({ routes: [{ name: "scan" }] }),
  useLocalSearchParams: () => ({ code: "ab1234" }),
  useRouter: () => ({ push: mockPush }),
  Redirect: () => null,
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), resolveShopCode: jest.fn() }));

it("counts the link once, retries as a read and offers the resolved shop to the real order flow", async () => {
  useDesignPreview.setState({ enabled: true });
  const resolve = jest.mocked(resolveShopCode);
  resolve.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({
    code: "AB-1234", status: "open", shop: {
      supplierId: "shop_1", name: "Test printer", closesAt: null, distanceMeters: null,
      services: [{ serviceKey: "docs", name: "Documents", unit: "page", packageQty: 1, fromPriceMinor: 500 }],
    },
  });
  await renderScreen(<ScanScreen />);
  await fireEvent.press(await screen.findByText("Try again"));
  expect(await screen.findByText("Test printer")).toBeTruthy();
  expect(screen.getByText("from ₱5")).toBeTruthy();
  expect(resolve.mock.calls).toEqual([["AB-1234", true], ["AB-1234", false]]);
  await fireEvent.press(screen.getByText("Upload your file"));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/express", params: { scannedShop: "shop_1" } });
});
