import { images } from "@/constants/images";

describe("images", () => {
  it("keeps the bundled receiving QR", () => {
    expect(images.gcashQr).toBeDefined();
  });

  it("keeps all six print shop stages available", () => {
    expect(Object.keys(images.quest.stages)).toHaveLength(6);
    for (const image of Object.values(images.quest.stages)) expect(image).toBeDefined();
  });
});
