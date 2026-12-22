import { fireEvent, screen } from "@testing-library/react-native";

import { FiltersPanel } from "@/components/express/PrinterPanels";
import { NO_FILTERS } from "@/lib/printerMap";
import { renderScreen } from "@/test/renderScreen";

it("keeps selections while searching and moving between filter groups until Apply", async () => {
  const onApply = jest.fn();
  const onClose = jest.fn();
  await renderScreen(
    <FiltersPanel open cards={[]} counting={false} filters={NO_FILTERS} onApply={onApply} onClose={onClose} />,
  );
  await fireEvent.press(screen.getByRole("checkbox", { name: "Verified" }));
  await fireEvent.press(screen.getByRole("radio", { name: "Shop" }));
  await fireEvent.press(screen.getByRole("radio", { name: "Per page" }));
  await fireEvent.changeText(screen.getByLabelText("Search all filters"), "bind");
  await fireEvent.press(screen.getByRole("checkbox", { name: "Binding" }));
  await fireEvent.press(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.getByLabelText("Services: Binding")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: /^Payment:/ }));
  await fireEvent.press(screen.getByRole("checkbox", { name: "QR Ph" }));
  await fireEvent.press(screen.getByRole("button", { name: "Back to filters" }));
  expect(screen.getByLabelText("Payment: QR Ph")).toBeTruthy();
  expect(onApply).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Show printers" }));
  expect(onApply).toHaveBeenCalledWith({
    ...NO_FILTERS, verified: true, printerType: "shop", priceBasis: "perPage", services: ["binding"], payments: ["qr_ph"],
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("clears the filter draft without pretending an unavailable shop can take an order", async () => {
  const onApply = jest.fn();
  const onOrderRegular = jest.fn();
  await renderScreen(
    <FiltersPanel open cards={[]} filters={{ ...NO_FILTERS, openNow: true }} noShopSummary="Nearby shops are closed."
      onApply={onApply} onClose={jest.fn()} onOrderRegular={onOrderRegular} />,
  );
  await fireEvent.press(screen.getByText("Clear all"));
  expect(screen.getByRole("checkbox", { name: "Open now" }).props.accessibilityState.checked).toBe(false);
  expect(screen.getByText("Nearby shops are closed.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
  expect(onOrderRegular).toHaveBeenCalledTimes(1);
  expect(onApply).not.toHaveBeenCalled();
});
