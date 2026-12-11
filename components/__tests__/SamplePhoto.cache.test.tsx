import { render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { SamplePhoto } from "@/components/SamplePhoto";
import { photoSource } from "@/lib/photoLinks";
import { imageSource } from "@/test/imageSource";

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const inSafeArea = (ui: ReactElement) => (
  <SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>
);

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

// Two reads of the same catalogue photo, as GRIDGO answers them: the same file,
// signed twice, so the links differ only in their signature.
const FIRST = "https://storage.example/catalog_item_photo/file_1.jpeg?X-Amz-Signature=aaa";
const RESIGNED = "https://storage.example/catalog_item_photo/file_1.jpeg?X-Amz-Signature=bbb";

/*
  The reported slowness, reproduced: every board read re-signs each photo, and
  storage answers `no-store`, so a cache keyed by link downloaded the whole
  original again on the wall, the match and the listing sheet in turn. The
  photo is now cached under its file id, which a new signature does not change.
*/
describe("SamplePhoto caching", () => {
  it("keeps one cache key for a photo whose link was signed again", async () => {
    const view = await render(
      inSafeArea(<SamplePhoto url={FIRST} fileId="file_1" expiresAt={minutesFromNow(5)} altText="Flyer sample" />),
    );
    const first = imageSource(screen.getByTestId("sample-photo-image"));
    expect(first).toEqual({ uri: FIRST, cacheKey: "file_1" });
    expect(screen.getByTestId("sample-photo-image").props.cachePolicy).toBe("memory-disk");

    await view.rerender(
      inSafeArea(<SamplePhoto url={RESIGNED} fileId="file_1" expiresAt={minutesFromNow(5)} altText="Flyer sample" />),
    );
    const second = imageSource(screen.getByTestId("sample-photo-image"));
    expect(second?.uri).toBe(RESIGNED);
    expect(second?.cacheKey).toBe(first?.cacheKey);
    await view.unmount();
  });

  it("falls back to the link as the key when the payload names no file", async () => {
    await render(inSafeArea(<SamplePhoto url={FIRST} altText="Flyer sample" interactive={false} />));
    expect(imageSource(screen.getByTestId("sample-photo-thumbnail"))).toEqual({ uri: FIRST });
  });
});

describe("photoSource", () => {
  it("keys a signed link by its file", () => {
    expect(photoSource(FIRST, "file_1")).toEqual({ uri: FIRST, cacheKey: "file_1" });
    expect(photoSource(RESIGNED, "file_1")?.cacheKey).toBe("file_1");
  });

  it("draws nothing without a link", () => {
    expect(photoSource(null, "file_1")).toBeNull();
    expect(photoSource(undefined)).toBeNull();
  });
});
