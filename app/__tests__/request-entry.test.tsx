import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { PausedRequest, RequestEntry } from "@/components/orderFlow/RequestEntry";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { agreed, expressJob } from "@/test/serviceOrder";

const mockRedirect = jest.fn();
const mockHome = jest.fn();
const mockTitle = jest.fn();
jest.mock("expo-router", () => ({
  Stack: { Screen: ({ options }: { options: unknown }) => { mockTitle(options); return null; } },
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
  expect(mockTitle).toHaveBeenCalledWith(expect.objectContaining({ title: "Request" }));
  expect(screen.getByText("This request is paused.")).toBeTruthy();
  expect(screen.getByText("Nothing was charged.")).toBeTruthy();
  await fireEvent.press(screen.getByText("Go home"));
  expect(mockHome).toHaveBeenCalledWith("/(tabs)/home");
});

it.each([
  ["expired", "This request has expired."],
  ["declined", "This request was declined."],
  ["request_not_found", "Request unavailable."],
  ["waiting", "Request unavailable."],
])("offers Home without a retry loop for %s", async (status, message) => {
  const call = jest.spyOn(api, "request").mockResolvedValueOnce({ requests: [] });
  if (status === "request_not_found") call.mockRejectedValueOnce(new api.ApiError(404, { error: status }));
  else call.mockResolvedValueOnce({ deal: { ...agreed, status } });
  await renderScreen(<RequestEntry id={agreed.id} />);
  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.queryByText("Try again")).toBeNull();
  await fireEvent.press(screen.getByText("Go home"));
  expect(mockHome).toHaveBeenCalledWith("/(tabs)/home");
});

it("keeps retry for temporary errors", async () => {
  const call = jest.spyOn(api, "request").mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ requests: [{ id: "online", categoryCode: "document_publication" }] });
  await renderScreen(<RequestEntry id="online" />);
  await fireEvent.press(await screen.findByText("Try again"));
  expect(call).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith("/services?category=document_publication&requestId=online"));
});
