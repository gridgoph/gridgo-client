import { fireEvent, screen, within } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import DocsScreen from "@/app/docs";
import { renderScreen } from "@/test/renderScreen";
import { setFlows } from "@/test/flowSwitches";

const mockPush = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/docsScreenHarness").docsRouter((href: unknown) => mockPush(href)));
jest.mock("@/lib/api", () => jest.requireActual("@/test/docsScreenHarness").docsApiMock());
jest.mock("@/lib/shopBoards", () => jest.requireActual("@/test/docsScreenHarness").docsBoardsMock());

// 32D616D3: the line, Express Documents pinned with the bolt, the
// other document products after it with no bolt.
it("draws Express Documents first with the bolt, and the other products without it", async () => {
  await renderScreen(<DocsScreen />);

  // The stack header names the screen and carries Back; the screen draws neither.
  expect(screen.queryByText("Docs")).toBeNull();
  expect(screen.queryByLabelText("Back")).toBeNull();
  expect(await screen.findByText("More print options")).toBeTruthy();
  expect(await screen.findByText("Ready in ~10 min · 2 shops near you")).toBeTruthy();

  const express = screen.getByTestId("docs-express");
  expect(within(express).getByText("Documents")).toBeTruthy();
  expect(within(express).getByText("EXPRESS")).toBeTruthy();
  expect(within(express).getByText("from ₱2.90")).toBeTruthy();
  expect(within(express).getByText("per page")).toBeTruthy();

  const booklets = await screen.findByTestId("docs-row-booklets");
  expect(within(booklets).getByText("Booklets & soft binding")).toBeTruthy();
  // Preserve timing and shop count when the text grows.
  expect(within(booklets).getByText("2 working days · 2 shops").props.numberOfLines).toBeUndefined();
  expect(within(booklets).getByText("from ₱33.00")).toBeTruthy();
  expect(within(booklets).queryByText("EXPRESS")).toBeNull();
  expect(screen.getByTestId("docs-row-binding_hardbound")).toBeTruthy();
  expect(screen.getByTestId("docs-row-id_photos")).toBeTruthy();
  // Listed by nobody: left off rather than drawn empty.
  expect(screen.queryByTestId("docs-row-risograph")).toBeNull();
  expect(screen.getAllByText("EXPRESS")).toHaveLength(1);
});

describe("Documents price", () => {
  const normal = Dimensions.get("window");
  afterAll(() => Dimensions.set({ window: normal }));

  // Jest renders the layout chosen by the component, but does not run Yoga.
  // Check the actual Android line breaks with scripts/check-docs-card.py.
  it.each([320, 360, 390].flatMap(width => [1, 1.35, 2].map(fontScale => [width, fontScale])))(
    "places the full price at %d dp and %sx",
    async (width, fontScale) => {
      Dimensions.set({ window: { width, height: 800, scale: 2, fontScale } });
      await renderScreen(<DocsScreen />);
      const row = within(screen.getByTestId("docs-express"));
      const price = await row.findByText("from ₱2.90");
      const heading = row.getByText("Documents").parent!;
      expect(row.getByTestId("docs-express-bolt").parent).toBe(heading);
      expect(heading.props.className).toContain("flex-wrap");
      expect(price.props.numberOfLines).toBeUndefined();
      expect(row.getByText("per page").parent).toBe(price.parent);
      expect(price.parent!.props.className).toContain("flex-wrap");
      expect(screen.getByTestId("docs-express").props.accessibilityLabel).toContain("from ₱2.90 per page");
      const booklets = await screen.findByTestId("docs-row-booklets");
      expect(booklets.props.accessibilityLabel).toContain("from ₱33.00");
      expect(within(booklets).getByText("from ₱33.00").props.numberOfLines).toBeUndefined();
      expect(within(booklets).getByText("Readings, modules, manuals").props.numberOfLines).toBeUndefined();
    },
  );
});

it("asks how soon from the pinned row before the Express upload", async () => {
  await renderScreen(<DocsScreen />);

  fireEvent.press(await screen.findByTestId("docs-express"));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/request/how-soon", params: {} });
});

it("opens Documents in the one order flow from the pinned row", async () => {
  mockPush.mockClear();
  setFlows({ one: true });
  await renderScreen(<DocsScreen />);

  await fireEvent.press(await screen.findByTestId("docs-express"));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/services", params: { category: "document_publication", product: "ap_document_printing" } });
});
