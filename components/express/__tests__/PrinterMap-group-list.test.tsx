import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { PrinterMap } from "@/components/express/PrinterMap";
import type { ExpressShop } from "@/lib/api";
import type { PrinterMapFrameProps } from "@/components/express/PrinterMapFrame";
import { printerCard } from "@/test/whoPrintsFixtures";

// A building with more shops than a fan can show on a phone lists them just
// above the bottom panel (review of #565, finding 1). A row opens that shop
// exactly as its pin does.

const frames: PrinterMapFrameProps[] = [];
jest.mock("@/components/express/PrinterMapFrame", () => ({
  PrinterMapFrame: (props: PrinterMapFrameProps) => {
    frames.push(props);
    return null;
  },
}));

const AT = { lat: 7.06555, lng: 125.59595 };

function shop(id: string, name: string, totalMinor: number, overrides: Partial<ExpressShop> = {}): ExpressShop {
  return printerCard({
    supplierId: id,
    name,
    location: AT,
    price: { totalMinor, printedPages: 1, perPageMinor: totalMinor, perPageMixed: false },
    quote: { clientItemSubtotalMinor: totalMinor } as ExpressShop["quote"],
    ...overrides,
  });
}

it("does not regroup when the screen re-renders with a fresh list of the same shops", async () => {
  const props = { place: null, selectedId: null, minimumMinor: null, padBottom: 200, recenterKey: 0, onPrinter: jest.fn() };
  const view = await render(<PrinterMap {...props} cards={[shop("s1", "Shop One", 300), shop("s2", "Shop Two", 4350)]} />);
  const first = frames.at(-1)!.model.printerGroups;
  await view.rerender(<PrinterMap {...props} cards={[shop("s1", "Shop One", 300), shop("s2", "Shop Two", 4350)]} />);
  expect(frames.at(-1)!.model.printerGroups).toBe(first);
  await view.rerender(<PrinterMap {...props} cards={[shop("s1", "Shop One", 250), shop("s2", "Shop Two", 4350)]} />);
  expect(frames.at(-1)!.model.printerGroups).not.toBe(first);
});

it("lists a too-big group's shops as their pins say them, and a row opens that shop", async () => {
  const onPrinter = jest.fn();
  const cards = [shop("s1", "Shop One", 300), shop("s2", "Shop Two", 4350)];
  await render(
    <PrinterMap place={null} cards={cards} selectedId={null} minimumMinor={null} padBottom={200} recenterKey={0} onPrinter={onPrinter} />,
  );
  await act(async () => frames.at(-1)!.onGroup!(["s1", "s2"]));
  expect(await screen.findByText("2 shops here")).toBeTruthy();
  expect(screen.getByLabelText("Shop One, ₱3 · Open")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("Shop Two, ₱43.50 · Open"));
  expect(onPrinter).toHaveBeenCalledWith("s2");
});
