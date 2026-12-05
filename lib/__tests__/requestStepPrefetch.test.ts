import { deleteAddress, saveAddress, type ClientAddress } from "@/lib/api";
import { setLiveOwner } from "@/lib/live";
import { useSession } from "@/store/session";
import { nextAddresses, nextDeadline, nextSettings } from "@/lib/requestStepPrefetch";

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

it("releases all three prefetch slots at sign-out and ignores a late saved-address response", async () => {
  useSession.setState({ user: { id: "first", role: "client", name: "First", email: "a@example.test" } });
  let finish!: (value: ClientAddress[]) => void;
  nextAddresses.start("", () => new Promise((resolve) => { finish = resolve; }));
  const clear = [nextAddresses, nextDeadline, nextSettings].map((slot) => jest.spyOn(slot, "clear"));
  useSession.setState({ user: null });
  for (const spy of clear) expect(spy).toHaveBeenCalledTimes(1);
  finish([{ id: "previous-address" } as ClientAddress]);
  const fresh = jest.fn(async () => []);
  expect(await nextAddresses.take("", fresh)).toEqual([]);
  expect(fresh).toHaveBeenCalledTimes(1);
});
