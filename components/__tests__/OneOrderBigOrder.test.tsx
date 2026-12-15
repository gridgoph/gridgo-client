import "react-native-gesture-handler/jestSetup";
import { useEffect } from "react";
import { fireEvent, screen } from "@testing-library/react-native";
import { BigOrder } from "@/components/orderFlow/BigOrder";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import * as api from "@/lib/api";
import { adminReview, adminTrigger, type Admin } from "@/lib/oneOrder";
import type { Job } from "@/lib/serviceOrder";
import { renderScreen } from "@/test/renderScreen";
import { file, job, service, waiting } from "@/test/serviceOrder";

jest.mock("expo-router", () => ({ useRouter: () => ({}) }));
jest.mock("@/hooks/useAppActive", () => ({ useAppActive: () => false }));
afterEach(() => jest.restoreAllMocks());

const banner: Job = {
  ...job,
  service: { ...service, serviceId: "listing_tarpaulin_ft", name: "Tarpaulin", quantityStep: 1,
    measureUnit: "ft", rates: [], controls: [
      { key: "box", label: "Product", options: [{ id: "outdoor", label: "Outdoor" }] },
      { key: "option_finish", label: "Finish", options: [{ id: "rope", label: "Rope" }] },
    ] },
  files: [{ formatCode: "pdf", file: { ...file, detected: { ...file.detected!, widthMilli: 609600, heightMilli: 914400,
    printSize: { widthFeet: 2, heightFeet: 3, widthInches: 24, heightInches: 36 } } } }],
  specs: { box: "outdoor", option_finish: "rope" }, quantity: 10, measurement: { width: 4000, height: 6000 },
  sizeOverrideFileIds: ["art"], specialInstructions: "Use the front",
};
const admin: Admin = { target: "admin", triggers: [{
  serviceId: "ap_tarpaulins_banners", serviceName: "Banners", subcategoryCode: "tarpaulins_outdoor_banners",
  orderedQuantity: 10, limitQuantity: 10, limitUnit: "pcs", express: null,
}] };
const settings = { oneOrderFlow: { enabled: true }, newOrderFlow: { enabled: true }, bigOrders: { enabled: true } } as api.PlatformSettings;

function Review() {
  const flow = useServiceOrder("marketing_collateral", settings, undefined, true);
  const { go } = flow;
  useEffect(() => { go("big"); }, [go]);
  return <BigOrder flow={flow} job={banner} initialDate="2099-01-03" />;
}

it("recognizes the selected product's limit but never uses it for another quantity or catalogue service", () => {
  expect(adminTrigger(banner, admin)).toBe(admin.triggers[0]);
  expect(adminTrigger({ ...banner, quantity: 9 }, admin)).toBeUndefined();
  expect(adminTrigger(job, admin)).toBeUndefined();
  expect(adminReview({ ...banner, measurement: undefined }, "Banner").problem).toMatch(/print size/);
  expect(adminReview({ ...banner, sizeOverrideFileIds: [] }, "Banner").problem).toMatch(/confirm/);
});

it("sends one measured Admin request with the selected product, finish and confirmed artwork", async () => {
  const call = jest.spyOn(api, "request").mockResolvedValue({ deal: { ...waiting, supplierId: null } });
  await renderScreen(<Review />);
  expect(screen.getByText(/4 × 6 ft/)).toBeTruthy();
  await fireEvent.press(screen.getByText("Send to GRIDGO"));
  expect(call).toHaveBeenCalledTimes(1);
  const [path, options] = call.mock.calls[0];
  expect(path).toBe("/me/order-flow/requests");
  expect(options?.headers).toHaveProperty("Idempotency-Key");
  expect(JSON.parse(String(options?.body))).toMatchObject({
    target: "admin", date: "2099-01-03", serviceId: "listing_tarpaulin_ft", specs: banner.specs,
    quantity: 10, measurement: { width: 4000, height: 6000, unit: "ft" },
    fileIds: ["art"], sizeOverrideFileIds: ["art"], specialInstructions: "Use the front",
  });
});

it("reuses a lost submission's key and explains when the quantity no longer qualifies", async () => {
  const call = jest.spyOn(api, "request").mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(new api.ApiError(409, { error: "order_flow_target_changed" }));
  await renderScreen(<Review />);
  await fireEvent.press(screen.getByText("Send to GRIDGO"));
  await fireEvent.press(screen.getByText("Send to GRIDGO"));
  expect(call).toHaveBeenCalledTimes(2);
  expect(call.mock.calls[1]).toEqual(call.mock.calls[0]);
  expect(await screen.findByText(/no longer needs GRIDGO review/)).toBeTruthy();
  expect(screen.getByText(/4 × 6 ft/)).toBeTruthy();
});
