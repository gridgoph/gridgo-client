import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { IssueWindowCard } from "@/components/IssueWindowCard";
import * as api from "@/lib/api";
import { useProblemReport } from "@/store/problemReport";
import { useSurvey } from "@/store/survey";
import { renderInSafeArea } from "@/test/checkoutVoucherHarness";
import { receivedOrder } from "@/test/receivedOrder";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listIssues: jest.fn(async () => []),
  reportIssue: jest.fn(async (orderId: string) => ({
    issue: { orderId, id: "issue", status: "open", kind: "material_quality", createdAt: new Date().toISOString() },
  })),
}));

it("blocks release after a report and requests the latest payment status", async () => {
  const order = receivedOrder();
  order.heldPayment = {
    status: "held", releaseDueAt: order.issueWindowExpiresAt ?? null, releasedAt: null, releasedBy: null,
  };
  const onRefresh = jest.fn();
  useSurvey.setState({ reportIntent: order.id });
  useProblemReport.setState({ orderId: order.id, photos: [
    { key: "p1", phase: "stored", fileName: "photo.jpg", fileId: "photo", localUri: null, progress: 1, error: null },
  ] });
  await renderInSafeArea(<IssueWindowCard order={order} onUpdated={jest.fn()} onRefresh={onRefresh} />);

  const description = "The flyers arrived with torn corners.";
  fireEvent.changeText(await screen.findByLabelText("Describe the issue"), description);
  await waitFor(() => expect(screen.getByLabelText("Describe the issue").props.value).toBe(description));
  fireEvent.press(screen.getByText("Review report"));
  fireEvent.press(await screen.findByText("Send report"));

  await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
  expect(api.reportIssue).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Issue under review")).toBeTruthy();
  expect(screen.queryByText("Got it")).toBeNull();
  expect(screen.queryByText("Report a problem")).toBeNull();
});
