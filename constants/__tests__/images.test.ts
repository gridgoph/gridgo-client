import { images } from "@/constants/images";

describe("images", () => {
  it("keeps the bundled receiving QR", () => {
    expect(images.gcashQr).toBeDefined();
  });

  it("keeps the original onboarding prints available in the asset collection", () => {
    for (const image of Object.values(images.onboarding)) expect(image).toBeDefined();
  });
});
