import { fireEvent, screen } from "@testing-library/react-native";
import { ScannedShop } from "@/components/ScannedShop";
import { renderScreen } from "@/test/renderScreen";
import { usePlatformSettings } from "@/store/platformSettings";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

it.each([false, true])("opens Plans for a scanned plan printer without documents (one flow %s)", async one => {
  const original = usePlatformSettings.getState().settings;
  usePlatformSettings.setState({ settings: { ...original, oneOrderFlow: { enabled: one } } as NonNullable<typeof original> });
  try {
    const services = ["blueprint_cad_plotting", "flyers"].map(serviceKey =>
      ({ serviceKey, name: serviceKey, unit: "sheet", packageQty: 1, fromPriceMinor: 4000 }));
    await renderScreen(<ScannedShop result={{ code: "AB-1234", status: "open", shop: {
      name: "Plan printer", supplierId: "plan_shop", services, closesAt: null, distanceMeters: null,
    } }} back={jest.fn()} refresh={jest.fn()} />);
    await fireEvent.press(screen.getByText("Upload your file"));
    expect(mockPush).toHaveBeenLastCalledWith(one
      ? { pathname: "/services", params: { scannedShop: "plan_shop", category: "specialized_prototyping", product: "ap_plans" } }
      : { pathname: "/express", params: { scannedShop: "plan_shop", plan: "whiteprint" } });
  } finally {
    usePlatformSettings.setState({ settings: original });
  }
});

it("opens the nearest shop while leaving an unavailable counter unnamed", async () => {
  await renderScreen(<ScannedShop result={{ code: "AB-1234", status: "unavailable", nearest: {
    name: "Alternative printer", supplierId: "other", services: [], closesAt: null, distanceMeters: 1200,
  } }} back={jest.fn()} refresh={jest.fn()} />);
  expect(screen.getByText("Not taking orders right now")).toBeTruthy();
  expect(screen.getByText("1.2 km")).toBeTruthy();
  expect(screen.queryByText("Upload your file")).toBeNull();
  await fireEvent.press(screen.getByText("Alternative printer"));
  expect(await screen.findByText("Upload your file")).toBeTruthy();
});
