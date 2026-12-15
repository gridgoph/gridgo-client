import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { PausedRequest, RequestEntry } from "@/components/orderFlow/RequestEntry";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { agreed, expressJob } from "@/test/serviceOrder";

const mockRedirect = jest.fn();
const mockHome = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ dismissTo: mockHome }),
  Redirect: ({ href }: { href: unknown }) => { mockRedirect(href); return null; },
}));

afterEach(() => jest.restoreAllMocks());

it("looks up the current client's category before resuming a notification", async () => {
  const call = jest.spyOn(api, "request").mockResolvedValue({ requests: [
    { id: "other", categoryCode: "marketing_collateral" },
    { id: "req", categoryCode: "corporate_event_merch" },
  ] });
  await renderScreen(<RequestEntry id="req" />);
  await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith("/services?category=corporate_event_merch&requestId=req"));
  expect(call).toHaveBeenCalledWith("/me/order-flow/requests");
});

it("opens the resulting order when it already left the request list", async () => {
  jest.spyOn(api, "request").mockResolvedValueOnce({ requests: [] })
    .mockResolvedValueOnce({ deal: { ...agreed, orderId: "placed" }, request: { job: expressJob } });
  await renderScreen(<RequestEntry id={agreed.id} />);
  await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "placed" } }));
});

it("explains the pause and takes the client Home", async () => {
  await renderScreen(<PausedRequest />);
  expect(screen.getByText("This request is paused.")).toBeTruthy();
  expect(screen.getByText("Nothing was charged.")).toBeTruthy();
  await fireEvent.press(screen.getByText("Go home"));
  expect(mockHome).toHaveBeenCalledWith("/(tabs)/home");
});
