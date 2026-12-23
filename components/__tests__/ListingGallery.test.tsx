import { fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ListingGallery } from "@/components/ListingGallery";
import type { CatalogPhoto } from "@/lib/api";

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function photo(n: number, altText: string | null = `Sample ${n}`): CatalogPhoto {
  return {
    fileId: `file_${n}`,
    sortOrder: n,
    altText,
    url: `/catalog/media/file_${n}`,
    downloadUrl: `https://cdn.example/sample-${n}.jpg`,
    downloadUrlExpiresAt: "2999-01-01T00:00:00.000Z",
  };
}

async function renderGallery(photos: CatalogPhoto[], compact = false) {
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ListingGallery compact={compact} photos={photos} name="Glossy flyers" />
    </SafeAreaProvider>,
  );
  return view;
}

async function measure(width = 390) {
  await fireEvent(screen.getByTestId("listing-gallery-pager"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 300 } },
  });
}

// One interaction per test, and the interacting tests go last (AGENTS.md:
// a second press empties every later render in the file).
describe("ListingGallery", () => {
  it("draws one photo alone, with no thumbnails", async () => {
    const view = await renderGallery([photo(1)]);

    expect(screen.getByLabelText("Sample 1")).toBeTruthy();
    expect(screen.queryByTestId("listing-gallery-position")).toBeNull();
    expect(screen.queryByTestId("listing-gallery-thumbs")).toBeNull();
    await view.unmount();
  });

  it("fits the whole print into a compact square beside the listing facts", async () => {
    const view = await renderGallery([photo(1)], true);
    expect(screen.getByTestId("sample-photo-image").props.contentFit).toBe("contain");
    expect(JSON.stringify(view.toJSON())).toContain('"aspectRatio":1}');
    await view.unmount();
  });

  it("says no sample when a listing has no photos, in a short strip", async () => {
    const view = await renderGallery([]);

    expect(screen.getByText("No sample photo")).toBeTruthy();
    // The banner strip, not a full 4:3 well with nothing in it.
    expect(JSON.stringify(view.toJSON())).toContain('"aspectRatio":2.5');
    expect(JSON.stringify(view.toJSON())).not.toContain('"aspectRatio":1.3333');
    await view.unmount();
  });

  it("keeps the full-size frame for a single real photo", async () => {
    const view = await renderGallery([photo(1)]);

    expect(JSON.stringify(view.toJSON())).toContain('"aspectRatio":1.3333');
    await view.unmount();
  });

  it("puts a thumbnail under the gallery for every photo, the first one ringed", async () => {
    const view = await renderGallery([photo(1), photo(2), photo(3)]);

    expect(screen.getByTestId("listing-gallery-thumb-0")).toBeSelected();
    expect(screen.getByTestId("listing-gallery-thumb-1")).not.toBeSelected();
    expect(screen.getByTestId("listing-gallery-thumb-2")).not.toBeSelected();
    expect(screen.queryByTestId("listing-gallery-thumb-3")).toBeNull();
    expect(screen.getByLabelText("Photo 1 of 3")).toBeTruthy();
    await view.unmount();
  });

  it("lays every photo out as its own full-width page once measured", async () => {
    const view = await renderGallery([photo(1), photo(2, null)]);
    await measure();

    expect(screen.getByLabelText("Sample 1")).toBeTruthy();
    // A photo the shop did not describe is named after the listing.
    expect(screen.getByLabelText("Glossy flyers")).toBeTruthy();
    await view.unmount();
  });

  it("moves the thumbnail ring as the client swipes", async () => {
    const view = await renderGallery([photo(1), photo(2), photo(3)]);
    await measure();

    await fireEvent.scroll(screen.getByTestId("listing-gallery-list"), {
      nativeEvent: {
        contentOffset: { x: 390, y: 0 },
        contentSize: { width: 1170, height: 300 },
        layoutMeasurement: { width: 390, height: 300 },
      },
    });

    expect(await screen.findByLabelText("Photo 2 of 3")).toBeTruthy();
    expect(screen.getByTestId("listing-gallery-thumb-1")).toBeSelected();
    expect(screen.getByTestId("listing-gallery-thumb-0")).not.toBeSelected();
    await view.unmount();
  });
});
