import { act, screen } from "@testing-library/react-native";

import { MapBackdrop } from "@/components/express/AcceptFirstScreen";
import { usePickerResume } from "@/store/pickerResume";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));

// gridgo-client#548: the map behind the pay panel steps aside while a picker is in front. No presses.

it("rests the map for one picker attempt and brings it back when that attempt ends", async () => {
  usePickerResume.setState({ owner: null, attempt: null });
  const order = acceptedOrder([QR_OPTION]);
  await renderScreen(<MapBackdrop order={order} context={null} pickupPoint={null} />);
  expect(screen.queryByTestId("express-map-resting")).toBeNull();

  let attempt: string | null = null;
  await act(async () => {
    attempt = await usePickerResume.getState().begin({ kind: "express_receipt", orderId: order.id });
  });
  expect(screen.getByTestId("express-map-resting")).toBeTruthy();

  await act(async () => {
    await usePickerResume.getState().end(attempt as unknown as string);
  });
  expect(screen.queryByTestId("express-map-resting")).toBeNull();
});
