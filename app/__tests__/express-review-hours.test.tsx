import { act, fireEvent, screen } from "@testing-library/react-native";

import { EXPRESS_RIGHTS_SCOPE, PayFooter } from "@/components/express/PayStep";
import { PreviewFooter } from "@/components/express/PreviewStep";
import { PrinterCard } from "@/components/express/PrinterCard";
import { expressPaymentLine, paymentOpening } from "@/lib/printerMap";
import { resetServerClock } from "@/lib/serverClock";
import * as api from "@/lib/api";
import { choicesKey } from "@/lib/express";
import { expressChoices, useExpress } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";
import { seedPreview } from "@/test/expressPreviewFixtures";
import { agreeArtworkRights } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: jest.fn() }) }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), checkoutExpress: jest.fn(), getCart: jest.fn(), readExpressPrinters: jest.fn() }));

const now = Date.parse("2026-12-15T12:00:00Z");
const opens = "2026-12-16T00:00:00Z";
const tomorrow = "Orders this size can be paid from 8 AM tomorrow.";
const fallback = "This order can't be paid at this hour. Try again in the morning. Your files are saved.";
const individual: api.User = { id: "client", role: "client", name: "Sample", email: "", accountType: "individual" };
const cardProps = { shopPrices: true, revealedOn: "accept" as const, onSend: jest.fn(), onClose: jest.fn() };

function priced(totalMinor: number, qrOpensAt?: string) {
  return printerCard({ quote: { totalMinor, qrOpensAt } as api.ExpressQuote, paymentMethods: ["qr_ph"] });
}

afterEach(() => resetServerClock(0, false));

beforeEach(() => {
  resetServerClock(now - Date.now());
  useSession.setState({ user: individual });
  usePlatformSettings.getState().adopt({
    cash: { enabled: true, limitMinor: 87000 },
    deliveryFeeBands: [],
    serviceFeeRateBps: 0,
    issueWindowHours: 24,
  });
});

it("shows the next opening on Preview and clears it when fresh quotes allow payment", async () => {
  const print = seedPreview();
  const read = jest.mocked(api.readExpressPrinters);
  read.mockResolvedValueOnce(printersRead([priced(87000, opens)]));
  await useExpress.getState().loadFromPrice([print]);
  await renderScreen(<PreviewFooter onContinue={jest.fn()} />);
  expect(screen.getByText(tomorrow)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose who prints it" })).toBeEnabled();

  read.mockResolvedValueOnce(printersRead([priced(87000)]));
  await act(async () => { await useExpress.getState().loadFromPrice([print]); });
  expect(screen.queryByText(tomorrow)).toBeNull();
  expect(screen.getByText("From ₱870 nearby")).toBeTruthy();
});

it("does not warn when any priced option can be paid now, or on an older response", async () => {
  expect(paymentOpening([priced(98000, opens), priced(92000)], "pickup")).toBeUndefined();
  const print = seedPreview();
  jest.mocked(api.readExpressPrinters).mockResolvedValueOnce(printersRead([priced(92000)]));
  await useExpress.getState().loadFromPrice([print]);
  await renderScreen(<PreviewFooter onContinue={jest.fn()} />);
  expect(screen.queryByText(/Orders this size|review hours|needs QR/)).toBeNull();
});

it.each([40000, 92000])("shows the opening on delivery Preview and card even if cash is listed (%i)", async (amount) => {
  const print = seedPreview();
  useExpress.setState({ fulfilment: "delivery" });
  const card = { ...priced(amount, opens), paymentMethods: ["cash", "qr_ph"] };
  expect(paymentOpening([card], "delivery")).toEqual({ qrOpensAt: opens, counterMinor: null });
  jest.mocked(api.readExpressPrinters).mockResolvedValueOnce(printersRead([card]));
  await useExpress.getState().loadFromPrice([print]);
  const { rerender } = await renderScreen(<PreviewFooter onContinue={jest.fn()} />);
  expect(screen.getByText(tomorrow)).toBeTruthy();
  await rerender(<PrinterCard {...cardProps} fulfilment="delivery" card={card} />);
  expect(screen.getByText(tomorrow)).toBeTruthy();
});

it.each(["business", "organization", undefined] as const)("requires an individual account for counter cash (%s)", async (accountType) => {
  useSession.setState({ user: { ...individual, accountType } });
  await renderScreen(<PrinterCard {...cardProps} fulfilment="pickup" card={priced(40000, opens)} />);
  expect(screen.getByText(tomorrow)).toBeTruthy();
});

it.each([40000, 92000])("keeps the pickup notice when cash settings are missing (%i)", async (amount) => {
  usePlatformSettings.setState({ settings: null });
  await renderScreen(<PrinterCard {...cardProps} fulfilment="pickup" card={priced(amount, opens)} />);
  expect(screen.getByText(tomorrow)).toBeTruthy();
});

it("keeps Preview quiet for an affordable pickup until counter cash is switched off", async () => {
  const print = seedPreview();
  jest.mocked(api.readExpressPrinters).mockResolvedValueOnce(printersRead([priced(87000, opens), priced(86999, opens)]));
  await useExpress.getState().loadFromPrice([print]);
  await renderScreen(<PreviewFooter onContinue={jest.fn()} />);
  expect(screen.queryByText(tomorrow)).toBeNull();
  const { settings, adopt } = usePlatformSettings.getState();
  await act(async () => { adopt({ ...settings!, cash: { enabled: false, limitMinor: 87000 } }); });
  expect(screen.getByText(tomorrow)).toBeTruthy();
});

it("keeps counter cash quiet below the limit and lets the client send from the card at the limit", async () => {
  const props = { ...cardProps, fulfilment: "pickup" as const };
  const { rerender } = await renderScreen(<PrinterCard {...props} card={priced(86999, opens)} />);
  expect(screen.queryByText(tomorrow)).toBeNull();
  await rerender(<PrinterCard {...props} card={priced(87000, opens)} />);
  expect(screen.getByText(tomorrow)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Review order" })).toBeEnabled();
  await rerender(<PrinterCard {...props} card={priced(92000, opens)} />);
  expect(screen.getByText(tomorrow)).toBeTruthy();
  await rerender(<PrinterCard {...props} card={priced(87000)} />);
  expect(screen.queryByText(tomorrow)).toBeNull();
});

it("uses the price only without a quote, and formats the actual opening day in Davao", () => {
  const price = { totalMinor: 87000, printedPages: 1, perPageMinor: 87000, perPageMixed: false, qrOpensAt: opens };
  expect(paymentOpening([printerCard({ price })], "delivery")?.qrOpensAt).toBe(opens);
  expect(paymentOpening([{ ...priced(87000), price }], "delivery")).toBeUndefined();
  expect(expressPaymentLine("2026-12-15T13:15:00Z", now)).toBe("Orders this size can be paid from 9:15 PM.");
  expect(expressPaymentLine("2026-12-18T00:30:00Z", now)).toBe("Orders this size can be paid from 8:30 AM on Fri, Dec 18.");
  expect(expressPaymentLine(opens, Date.parse(opens))).toBeNull();
  expect(expressPaymentLine("invalid", now)).toBeNull();
});

it.each([
  { qrOpensAt: opens, expected: tomorrow + " Your files are saved." },
  { qrOpensAt: undefined, expected: fallback },
  { qrOpensAt: new Date(now).toISOString(), expected: fallback },
])("explains a refused send ($qrOpensAt) and keeps the priced draft, files and confirmation", async ({ qrOpensAt, expected }) => {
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
  jest.mocked(api.getCart).mockResolvedValue({ state: "draft", clientQuote: draft.quote } as never);
  jest.mocked(api.checkoutExpress).mockRejectedValue(new api.ApiError(409, { error: "express_payment_unavailable", qrOpensAt }));

  await renderScreen(<PayFooter />);
  await fireEvent.press(screen.getByText("Send order · ₱920.00"));
  expect(await screen.findByText(expected)).toBeTruthy();
  expect(screen.queryByText(/another printer|fewer pages/i)).toBeNull();
  expect(useExpress.getState()).toMatchObject({ step: "pay", draft: { status: "ready", draft }, files, tickedKey });
  await act(async () => {
    const fresh = { ...draft, quote: { ...draft.quote } };
    useExpress.setState({ draft: { status: "ready", key, draft: fresh } });
  });
  expect(screen.queryByText(expected)).toBeNull();
});
