import { act, fireEvent, screen } from "@testing-library/react-native";

import { ReplacementCard } from "@/components/express/ReplacementCard";
import * as api from "@/lib/api";
import { useChangePayment } from "@/store/checkoutPayment";
import { usePlatformSettings } from "@/store/platformSettings";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getSettings: jest.fn(),
  submitOrderChangePayment: jest.fn(),
}));

const record: api.ExpressFileReplacement = { changesLeft: 2, locked: false, latest: null, pending: null };
const props = { now: Date.now(), onResult: jest.fn(), refresh: jest.fn() };
const order = acceptFirstOrder(
  {
    productionItems: [{ id: "line-1" } as api.ProductionItem],
    payments: { initial: { status: "not_submitted" } as api.PaymentInstallment },
  },
  { printSettings: [{ fileId: "old" } as api.ExpressPrintSetting] },
);

it("only offers a new replacement when settings enable it and printing has not started", async () => {
  usePlatformSettings.setState({ settings: null });
  const ui = await renderScreen(<ReplacementCard order={order} {...props} />);
  expect(screen.queryByText("Replace file")).toBeNull();
  await act(async () =>
    usePlatformSettings.setState({ settings: { expressFileReplacementEnabled: true } as api.PlatformSettings }),
  );
  expect(await screen.findByText("Replace file")).toBeTruthy();
  await ui.rerender(
    <ReplacementCard
      order={{ ...order, expressOrder: { ...order.expressOrder!, fileReplacement: { ...record, locked: true } } }}
      {...props}
    />,
  );
  expect(screen.getByText("Printing started, file locked")).toBeTruthy();
  expect(screen.queryByText("Replace file")).toBeNull();
});

it.each(["declined", "timed_out"])(
  "shows the %s decision and the simulated refund without a wallet action",
  async (shopAnswer) => {
    const fileReplacement = {
      ...record,
      latest: { id: "replace", shopAnswer },
      refund: { id: "replace", status: "owed", amountMinor: 8650, simulated: true },
    };
    await renderScreen(
      <ReplacementCard order={{ ...order, expressOrder: { ...order.expressOrder!, fileReplacement } }} {...props} />,
    );
    expect(
      screen.getByText(
        shopAnswer === "declined" ? "The shop refused your replacement." : "The shop timed out on your replacement.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Simulated refund owed · ₱86.50")).toBeTruthy();
    expect(screen.queryByText("View refund")).toBeNull();
  },
);

it("keeps the sample-proof window usable with rollout off and never loads a payment QR", async () => {
  usePlatformSettings.setState({ settings: null });
  const payment = {
    id: "replace",
    changeId: "change",
    version: 1,
    status: "pending_payment",
    amountMinor: 4300,
    simulated: true,
    payBy: new Date(Date.now() + 300000).toISOString(),
  };
  const fileReplacement = { ...record, latest: { id: "replace", shopAnswer: "awaiting_payment" }, payment };
  await renderScreen(
    <ReplacementCard order={{ ...order, expressOrder: { ...order.expressOrder!, fileReplacement } }} {...props} />,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Add sample proof" }));
  expect(await screen.findByText("Sample receipt")).toBeTruthy();
  expect(screen.queryByText("Show payment QR")).toBeNull();
  expect(api.getSettings).not.toHaveBeenCalled();
  jest
    .mocked(api.submitOrderChangePayment)
    .mockResolvedValue({ status: "pending_confirmation", version: 2 } as api.OrderChangeRequest);
  await act(async () => {
    useChangePayment
      .getState()
      .setProof({
        phase: "stored",
        fileId: "sample-file",
        fileName: "sample.png",
        localUri: null,
        error: null,
        progress: 1,
      });
  });
  await fireEvent.changeText(screen.getByLabelText("Sample reference"), "SAMPLE-REPLACEMENT");
  await fireEvent.press(screen.getByRole("button", { name: "Review payment details" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Send receipt for checking" }));
  expect(api.submitOrderChangePayment).toHaveBeenCalledWith(
    order.id,
    payment.changeId,
    {
      expectedVersion: 1,
      proofFileId: "sample-file",
      reference: "SAMPLE-REPLACEMENT",
    },
    expect.any(String),
  );
  expect(props.onResult).toHaveBeenCalledWith(
    expect.objectContaining({
      expressOrder: expect.objectContaining({
        fileReplacement: expect.objectContaining({
          payment: expect.objectContaining({ status: "pending_confirmation", version: 2 }),
        }),
      }),
    }),
  );
});
