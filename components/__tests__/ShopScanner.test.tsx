import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { ShopScanner } from "@/components/ShopScanner";
import { cameraMock } from "@/test/cameraMock";
import { renderScreen } from "@/test/renderScreen";

jest.mock("@/hooks/useScreenFocused", () => ({ useScreenFocused: () => true }));
jest.mock("@/hooks/useAppActive", () => ({ useAppActive: () => true }));
jest.mock("expo-camera", () => {
  const mock = jest.requireActual("@/test/cameraMock");
  const module = mock.expoCameraModule();
  module.Camera.getCameraPermissionsAsync = async () => mock.cameraMock.permission;
  return { ...module, scanFromURLAsync: async () => [{ data: "https://gridgo.talasora.com/s/AB-1234" }] };
});
jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: "file:///test.jpg" }] }),
}));

it("accepts one sign despite repeated camera frames", async () => {
  const open = jest.fn();
  await renderScreen(<ShopScanner notice="" open={open} back={jest.fn()} />);
  await waitFor(() => expect(cameraMock.scanner?.onBarcodeScanned).toBeDefined());
  const frame = { data: "https://gridgo.talasora.com/s/ab-1234" };
  await act(async () => {
    cameraMock.scanner?.onBarcodeScanned?.(frame);
    cameraMock.scanner?.onBarcodeScanned?.(frame);
  });
  expect(open.mock.calls).toEqual([["AB-1234"]]);
});

it("can read the selected photo without camera permission", async () => {
  cameraMock.permission = { granted: false, canAskAgain: false };
  const open = jest.fn();
  await renderScreen(<ShopScanner notice="" open={open} back={jest.fn()} />);
  await fireEvent.press(await screen.findByText("Choose a photo"));
  await waitFor(() => expect(open).toHaveBeenCalledWith("AB-1234"));
});

it("recovers from an unknown code by entering a new one", async () => {
  const open = jest.fn();
  await renderScreen(<ShopScanner notice="Shop code not found." open={open} back={jest.fn()} />);
  expect(screen.getByText("Shop code not found.")).toBeTruthy();
  await fireEvent.press(screen.getByText("Enter shop code"));
  await fireEvent.changeText(await screen.findByLabelText("Shop code"), "xy 0001");
  await fireEvent.press(screen.getByText("Open the shop"));
  expect(open.mock.calls).toEqual([["XY-0001", "typed"]]);
});
