import * as api from "@/lib/api";
import { oneServices } from "@/lib/oneOrder";
import { readRequest } from "@/lib/oneRequest";
import { usePlatformSettings } from "@/store/platformSettings";

const load = usePlatformSettings.getState().load;
const read = jest.fn(async () => undefined);
const refuse = (error: string) => jest.spyOn(api, "request").mockRejectedValue(new api.ApiError(404, { error }));
beforeEach(() => { read.mockClear(); usePlatformSettings.setState({ load: read as never }); });
afterEach(() => jest.restoreAllMocks());
afterAll(() => usePlatformSettings.setState({ load }));

// GRIDGO answers not_found on the whole flow once it is switched off. The screen then offered Try again for ever.
it.each([["the product list", () => oneServices("marketing_collateral")], ["a request", () => readRequest("ofr_1")]])(
  "reads the switches again when %s is gone", async (_what, call) => {
    refuse("not_found");
    await expect(call()).rejects.toThrow();
    expect(read).toHaveBeenCalledWith({ refresh: true });
  });

it("leaves the switches alone for a request that isn't this client's", async () => {
  refuse("request_not_found");
  await expect(readRequest("ofr_1")).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();
});
