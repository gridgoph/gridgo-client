import { act, fireEvent, screen } from "@testing-library/react-native";
import { ScannedShop } from "@/components/ScannedShop";
import { renderScreen } from "@/test/renderScreen";
import { usePlatformSettings } from "@/store/platformSettings";
import { useExpress } from "@/store/express";

const mockPush = jest.fn();
const mockStack = { routes: [{ name: "scan" }] };
jest.mock("expo-router", () => ({
  useRootNavigationState: () => mockStack,
  useRouter: () => ({ push: mockPush }),
}));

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
    await act(async () => { usePlatformSettings.setState({ settings: original }); });
  }
});

it.each(["flyers", ""])("never starts a paper order for another or unknown service (%s)", async serviceKey => {
  const back = jest.fn();
  mockPush.mockClear();
  await renderScreen(<ScannedShop result={{ code: "AB-1234", status: "open", shop: {
    name: "Other services", supplierId: "other", closesAt: null, distanceMeters: null,
    services: serviceKey ? [{ serviceKey, name: "Flyers", unit: "sheet", packageQty: 1, fromPriceMinor: 1200 }] : [],
  } }} back={back} refresh={jest.fn()} />);
  expect(screen.queryByText("Upload your file")).toBeNull();
  await fireEvent.press(screen.getByText("Go back"));
  expect(back).toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();
});

it.each(["files", "pay", "link", "picker"] as const)("keeps an existing Express draft at %s intact on a warm sign link", async step => {
  const back = jest.fn();
  mockPush.mockClear();
  const original = useExpress.getState();
  const settings = usePlatformSettings.getState().settings;
  usePlatformSettings.setState({ settings: null });
  if (step === "picker") mockStack.routes.unshift({ name: "express/index" });
  useExpress.setState({
    step: step === "pay" ? "pay" : "files",
    planPreset: step === "files" ? "whiteprint" : null,
    linkOpen: step === "link",
  });
  const before = useExpress.getState();
  try {
    await renderScreen(<ScannedShop result={{ code: "AB-1234", status: "open", shop: {
      name: "Paper printer", supplierId: "paper", closesAt: null, distanceMeters: null,
      services: [{ serviceKey: "document_printing", name: "Documents", unit: "page", packageQty: 1, fromPriceMinor: 300 }],
    } }} back={back} refresh={jest.fn()} />);
    expect(screen.queryByText("Upload your file")).toBeNull();
    expect(screen.getByText(/Finish or close/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Go back"));
    expect(back).toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    expect(useExpress.getState()).toBe(before);
  } finally {
    if (step === "picker") mockStack.routes.shift();
    await act(async () => {
      useExpress.setState(original, true);
      usePlatformSettings.setState({ settings });
    });
  }
});

it("opens the nearest shop while leaving an unavailable counter unnamed", async () => {
  await renderScreen(<ScannedShop result={{ code: "AB-1234", status: "unavailable", nearest: {
    name: "Alternative printer", supplierId: "other", closesAt: null, distanceMeters: 1200,
    services: [{ serviceKey: "document_printing", name: "Documents", unit: "page", packageQty: 1, fromPriceMinor: 300 }],
  } }} back={jest.fn()} refresh={jest.fn()} />);
  expect(screen.getByText("Not taking orders right now")).toBeTruthy();
  expect(screen.getByText("1.2 km")).toBeTruthy();
  expect(screen.queryByText("Upload your file")).toBeNull();
  await fireEvent.press(screen.getByText("Alternative printer"));
  expect(await screen.findByText("Upload your file")).toBeTruthy();
});
