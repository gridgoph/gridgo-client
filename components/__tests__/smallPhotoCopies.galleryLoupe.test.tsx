import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ListingGallery } from "@/components/ListingGallery";
import type { CatalogPhoto } from "@/lib/api";
import { imageSource } from "@/test/imageSource";

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function photo(n: number): CatalogPhoto {
  return {
    fileId: `file_${n}`,
    sortOrder: n,
    altText: `Sample ${n}`,
    url: `/catalog/media/file_${n}`,
    downloadUrl: `https://storage.example/orig_${n}.jpg?sig=1`,
    downloadUrlExpiresAt: "2999-01-01T00:00:00.000Z",
    thumbUrl: `https://storage.example/thumb_${n}.webp?sig=1`,
    thumbCacheKey: `file_${n}:thumb-v1`,
    mediumUrl: `https://storage.example/medium_${n}.webp?sig=1`,
    mediumCacheKey: `file_${n}:medium-v1`,
    hasSmallCopy: true,
  };
}

// One press in its own file (AGENTS.md): tapping the gallery's medium main photo
// opens the full-screen loupe with the original downloadUrl and fileId.
it("opens the listing gallery loupe on the original photo while the gallery draws mediumUrl", async () => {
  const view = await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ListingGallery photos={[photo(1), photo(2)]} name="Glossy Flyers" />
    </SafeAreaProvider>,
  );

  await fireEvent(screen.getByTestId("listing-gallery-pager"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 300 } },
  });

  const mainPhotos = screen.getAllByTestId("sample-photo-image");
  expect(imageSource(mainPhotos[0])).toEqual({
    uri: "https://storage.example/medium_1.webp?sig=1",
    cacheKey: "file_1:medium-v1",
  });

  await fireEvent.press(screen.getByLabelText("Open Sample 2 larger"));

  expect(await screen.findByTestId("sample-photo-viewer")).toBeTruthy();
  expect(imageSource(screen.getByTestId("sample-photo-viewer-image"))).toEqual({
    uri: "https://storage.example/orig_2.jpg?sig=1",
    cacheKey: "file_2",
  });
  await view.unmount();
});
