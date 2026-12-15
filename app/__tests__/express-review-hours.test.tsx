import { fireEvent, screen } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import { PreviewFooter } from "@/components/express/PreviewStep";
import * as api from "@/lib/api";
import { choicesKey } from "@/lib/express";
import { expressChoices, useExpress } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";
import { seedPreview } from "@/test/expressPreviewFixtures";
import { agreeArtworkRights } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";
import { printerCard } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: jest.fn() }) }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), checkoutExpress: jest.fn() }));

beforeEach(() => {
  usePlatformSettings.getState().adopt({
    cash: { enabled: true, limitMinor: 87000 },
    deliveryFeeBands: [],
    serviceFeeRateBps: 0,
    issueWindowHours: 24,
  });
});

it("explains QR review before choosing a printer when even the lowest quote reaches the cash limit", async () => {
  seedPreview({ prices: [{ prints: {}, minor: 87000 }] });
  await renderScreen(<PreviewFooter onContinue={jest.fn()} />);
  expect(screen.getByText(/QR.*review hours/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose who prints it" })).toBeEnabled();
});

it.each([86999, 0, null])("leaves Preview alone for a lower or unknown price (%s)", async (minor) => {
  seedPreview({ prices: [{ prints: {}, minor }] });
  await renderScreen(<PreviewFooter onContinue={jest.fn()} />);
  expect(screen.queryByText(/review hours/)).toBeNull();
});

it("explains a refused send and keeps the priced draft, files and confirmation", async () => {
  seedPreview();
  const shop = printerCard();
  useExpress.setState({ step: "pay", shops: [shop], supplierId: shop.supplierId });
  const key = choicesKey(expressChoices(useExpress.getState()));
  const draft = {
    cartId: "cart_review",
    confirmation: "conf_review",
    shop,
    acceptFirst: true,
    paymentTiming: "after_acceptance",
    quote: { totalMinor: 92000, downpaymentMinor: 92000, clientItemSubtotalMinor: 92000 },
  } as api.ExpressDraft;
  useExpress.setState({ draft: { status: "ready", key, draft } });
  useExpress.getState().setTicked(true);
  const { files, tickedKey } = useExpress.getState();
  agreeArtworkRights(EXPRESS_RIGHTS_SCOPE);
  jest.mocked(api.checkoutExpress).mockRejectedValue(new api.ApiError(409, { error: "express_payment_unavailable" }));

  await renderScreen(<PayFooter />);
  await fireEvent.press(screen.getByText("Send order · ₱920.00"));
  expect(await screen.findByText(/QR review is closed.*try again during review hours/i)).toBeTruthy();
  expect(screen.queryByText(/another printer|fewer pages/i)).toBeNull();
  expect(useExpress.getState()).toMatchObject({ step: "pay", draft: { status: "ready", draft }, files, tickedKey });
});
