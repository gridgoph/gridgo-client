import { fireEvent, screen } from "@testing-library/react-native";
import { ScannedShop } from "@/components/ScannedShop";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));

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
