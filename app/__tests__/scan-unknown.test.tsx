import { screen } from "@testing-library/react-native";
import ScanScreen from "@/app/scan";
import { ApiError, resolveShopCode } from "@/lib/api";
import { useDesignPreview } from "@/store/designPreview";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ code: "ab1234" }),
  useRouter: () => ({ back: jest.fn() }),
  Redirect: () => null,
}));
jest.mock("@/hooks/useScreenFocused", () => ({ useScreenFocused: () => true }));
jest.mock("@/lib/nativeModules", () => ({ ...jest.requireActual("@/lib/nativeModules"), getCameraNative: () => null }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), resolveShopCode: jest.fn() }));

it("never looks up a sign as an ordinary account", async () => {
  await renderScreen(<ScanScreen />);
  expect(resolveShopCode).not.toHaveBeenCalled();
  expect(screen.queryByText("Enter shop code")).toBeNull();
});

it("reopens the scanner on a genuine unknown code, with a manual fallback", async () => {
  useDesignPreview.setState({ enabled: true });
  jest.mocked(resolveShopCode).mockRejectedValueOnce(new ApiError(404, { error: "shop_code_not_found" }));
  await renderScreen(<ScanScreen />);
  expect(await screen.findByText(/Shop code not found/)).toBeTruthy();
  expect(screen.getByText("Enter shop code")).toBeTruthy();
});
