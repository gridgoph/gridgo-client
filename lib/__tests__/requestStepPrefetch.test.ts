import { deleteAddress, saveAddress, type ClientAddress } from "@/lib/api";
import { setLiveOwner } from "@/lib/live";
import { nextAddresses } from "@/lib/requestStepPrefetch";

afterEach(() => {
  jest.restoreAllMocks();
  nextAddresses.clear();
  setLiveOwner(null);
});

it("shares the product tap's read on arrival and re-reads on a later visit", async () => {
  const load = jest.fn(async (): Promise<ClientAddress[]> => []);
  nextAddresses.start("", load);
  await nextAddresses.take("", load);
  expect(load).toHaveBeenCalledTimes(1);
  await nextAddresses.take("", load);
  expect(load).toHaveBeenCalledTimes(2);
});

it.each(["save", "delete", "account switch"])("discards the held addresses after %s", async (change) => {
  const load = jest.fn(async (): Promise<ClientAddress[]> => []);
  nextAddresses.start("", load);
  jest.spyOn(global, "fetch").mockResolvedValue({ ok: true, text: async () => "{}" } as Response);
  if (change === "save") await saveAddress({ label: "Work", addressLine: "Office", point: { lat: 7, lng: 125 } });
  else if (change === "delete") await deleteAddress("old");
  else setLiveOwner("other");
  await nextAddresses.take("", load);
  expect(load).toHaveBeenCalledTimes(2);
});
