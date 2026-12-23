import { fireEvent, screen } from "@testing-library/react-native";

import { PaymentProofRow } from "@/components/PaymentProofRow";
import { renderScreen } from "@/test/renderScreen";

it("opens a stored screenshot once and closes it without replacing or removing the upload", async () => {
  const onPick = jest.fn();
  const onReset = jest.fn();
  await renderScreen(
    <PaymentProofRow
      state={{ phase: "stored", fileId: "fixture", localUri: "file:///sample.png", progress: 1, fileName: "sample.png", error: null }}
      reading={false}
      error={null}
      onPick={onPick}
      onReset={onReset}
    />,
  );
  expect(screen.getAllByRole("button", { name: /View screenshot/ })).toHaveLength(1);
  await fireEvent.press(screen.getByLabelText("View screenshot"));
  expect(await screen.findByTestId("receipt-proof-stage")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Close receipt" }));
  expect(screen.queryByTestId("receipt-proof-stage")).toBeNull();
  expect(screen.getByLabelText("View screenshot")).toBeTruthy();
  expect(onPick).not.toHaveBeenCalled();
  expect(onReset).not.toHaveBeenCalled();
});
