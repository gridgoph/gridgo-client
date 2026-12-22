import { fireEvent, render, screen } from "@testing-library/react-native";

import { ProofDecision } from "@/components/ProofDecision";
import type { Order } from "@/lib/api";
import { proofArtwork } from "@/lib/orderArtwork";

/** Which of an order's files the proof is drawn from, and on what paper. */

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getFile: jest.fn(async (fileId: string) => ({
    fileId, purpose: "artwork", originalFilename: `${fileId}.png`, detectedContentType: "image/png", size: 40_960,
    detected: { kind: "raster", pageCount: 1 },
    preview: { status: "ready", downloadUrlPath: `/files/${fileId}/preview-url`, retryPath: `/files/${fileId}/preview` },
  })),
  getFilePreviewUrl: jest.fn(async (fileId: string) => ({
    fileId, contentType: "image/png", page: 1, url: `https://storage.test/${fileId}.png`,
    expiresAt: new Date(Date.now() + 300_000).toISOString(), expiresInSeconds: 300,
  })),
}));

const file = (fileId: string) => ({ kind: "file" as const, fileId });
const order = {
  id: "ord_1", state: "proof_approval", title: "Flyers", quantity: 1, size: "A4", deadline: null, priceRange: null,
  artworkName: "second.png", artworkFileIds: ["main", "second"],
  productionItems: [{
    id: "item_1", itemName: "Flyers", subcategoryCode: "flyers", quantity: 1, structuredSpec: { size: "A4" }, options: [],
    artworkFileId: "main", mockupFileId: null, artworkAttachments: [file("main"), file("second")],
  }],
} as unknown as Order;

it("draws the main file on paper turned its way, and says there are more", async () => {
  await render(<ProofDecision order={order} family={null} unit="pcs" materialLabel="Matte" finishLabel={null} onUpdated={jest.fn()} />);
  const picture = await screen.findByLabelText("Mockup of Your artwork");
  expect(picture.props.source).toEqual([expect.objectContaining({ uri: "https://storage.test/main.png" })]);
  await fireEvent(picture, "load", { nativeEvent: { source: { width: 1600, height: 900 } } });
  expect(screen.getByTestId("preview-sheet")).toHaveStyle({ aspectRatio: 297 / 210 });
  expect(screen.getByText("This preview shows 1 of 2 files. Open Details to check the rest before you approve.")).toBeTruthy();
});

it("prefers a correction sent after the order was placed, and still reads older orders", () => {
  expect(proofArtwork({ ...order, artworkFileIds: ["main", "second", "corrected"] })).toMatchObject({ fileId: "corrected", item: { id: "item_1" } });
  expect(proofArtwork({ artworkFileIds: ["old", "newer"] })).toEqual({ fileId: "newer", item: null });
  expect(proofArtwork({})).toEqual({ fileId: null, item: null });
});
