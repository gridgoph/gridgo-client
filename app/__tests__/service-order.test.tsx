import "react-native-gesture-handler/jestSetup";
import { DateCalendar } from "@/components/orderFlow/RequestDate";
import * as serverClock from "@/lib/serverClock";
import { chosenLabel } from "@/lib/deadlineCalendar";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useKeyboardState } from "react-native-keyboard-controller";
import { Dimensions, StyleSheet } from "react-native";
import ServiceRoute from "@/app/services";
import { BigNotice, BigOrder } from "@/components/orderFlow/BigOrder";
import { Discussion } from "@/components/orderFlow/Discussion";
import { Files } from "@/components/orderFlow/Files";
import { Payment } from "@/components/orderFlow/Payment";
import { Preview } from "@/components/orderFlow/Preview";
import { Services } from "@/components/orderFlow/Services";
import { ShopMap } from "@/components/orderFlow/ShopMap";
import { profileOf } from "@/test/shopProfileFixtures";
import type { Flow } from "@/hooks/useServiceOrder";
import * as api from "@/lib/api";
import { usePlatformSettings } from "@/store/platformSettings";
import { agreementScope, dateInput, dateWords } from "@/lib/serviceOrder";
import { agreeArtworkRights, holdLegalLibrary } from "@/test/legalGate";
import { renderScreen } from "@/test/renderScreen";
import { agreed, expressDeal, expressJob, job, service, shop, waiting } from "@/test/serviceOrder";

const mockArtwork = jest.fn();
const mockRedirect = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({}),
  useLocalSearchParams: () => ({ category: "document_publication" }),
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
}));
jest.mock("@/hooks/useArtworkImage", () => ({
  useArtworkImage: (...args: unknown[]) => {
    mockArtwork(...args);
    return { view: { kind: "image" }, uri: "https://example.test/preview" };
  },
}));
jest.mock("@/components/express/GroupOrderCard", () => ({ GroupOrderCard: () => null }));
jest.mock("@/store/expressGroup", () => ({ useExpressGroup: { getState: () => ({ loadMine: jest.fn() }) } }));

beforeEach(holdLegalLibrary);

const flow = {
  services: [service, { ...service, serviceId: "future", name: "Future print", status: "soon" }],
  requests: [],
  category: "marketing_collateral",
  job,
  shops: [shop],
  selection: { shop },
  settings: {},
  error: "",
} as unknown as Flow;

it("redirects a deep link on an old deployment without requesting new data", async () => {
  usePlatformSettings.getState().reset();
  const call = jest.spyOn(api, "request");
  await renderScreen(<ServiceRoute />);
  expect(mockRedirect).toHaveBeenCalledWith("/docs");
  expect(call).not.toHaveBeenCalled();
  call.mockRestore();
});

it("shows the entire from-unit and keeps SOON rows untappable", async () => {
  await renderScreen(<Services flow={flow} />);
  expect(screen.getByText("per pack of 50")).toBeTruthy();
  expect(screen.getByText("SOON")).toBeTruthy();
  expect(screen.getAllByRole("button")).toHaveLength(1);
});

it("offers checked design links beside a file, and preserves both pickers", async () => {
  const link: api.AcceptedFormat = {
    code: "canva_link",
    active: true,
    inputKind: "url",
    displayName: "Canva",
    extensions: [],
    mimeTypes: [],
  };
  await renderScreen(<Files flow={flow} job={{ ...job, service: { ...service, formats: [...service.formats, link] } }} />);
  for (const label of ["Paste a link", "This phone", "My files", "Sample.pdf"]) expect(screen.getByText(label)).toBeTruthy();
});

it("expands the artwork and only asks the controls offered by the chosen product", async () => {
  await renderScreen(<Preview flow={flow} job={job} />);
  expect(screen.getByLabelText("Expand preview")).toBeTruthy();
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  expect(screen.queryByText("Paper")).toBeNull();
  expect(screen.getByLabelText("Quantity")).toHaveStyle({ width: 44 });
  expect(screen.getByLabelText("Increase quantity")).toBeEnabled();
  expect(screen.getByRole("button", { name: "Choose who prints it" })).toBeDisabled();
});

it("uses the checked quantity and both big-order exits", async () => {
  await renderScreen(
    <BigNotice
      flow={flow}
      hit={{
        serviceId: service.serviceId,
        serviceName: service.name,
        subcategoryCode: "flyers",
        orderedQuantity: 550,
        limitQuantity: 500,
        limitUnit: "pcs",
        express: null,
      }}
    />,
  );
  expect(screen.getByText(/550 pcs/)).toBeTruthy();
  expect(screen.queryByText(/inspect|quality checked/i)).toBeNull();
  expect(screen.getByText("Let GRIDGO handle it")).toBeTruthy();
  expect(screen.getByText("Lower my quantity")).toBeTruthy();
});

const offer = { id: "offer", kind: "schedule" as const, status: "open" as const, totalMinor: 6600, readyAt: shop.readyAt };
it("keeps offers, edits and payment separate while awaiting agreement", async () => {
  await renderScreen(<Discussion flow={flow} deal={{ ...waiting, events: [offer] }} job={job} name={shop.name} />);
  for (const label of ["Accept", "Counter", "Change request"]) expect(screen.getByText(label)).toBeTruthy();
  expect(screen.queryByText("Proceed to payment")).toBeNull();
});

it("suppresses offers and the composer during fixed Express acceptance", async () => {
  await renderScreen(
    <Discussion
      flow={flow}
      deal={{ ...waiting, events: [offer] }}
      job={{ ...job, service: { ...service, express: "documents" } }}
      name={shop.name}
    />,
  );
  expect(screen.getByText(/Waiting for the shop to accept/)).toBeTruthy();
  expect(screen.queryByText("Counter")).toBeNull();
  expect(screen.queryByLabelText("Message")).toBeNull();
});

it("shows the shop, real pickup point, adjustments and QR before folded details, without claiming a hold", async () => {
  await renderScreen(<Payment flow={flow} deal={agreed} />);
  for (const label of [shop.name, "Rush (agreed in chat)", "Total", "Pay by QR", "View details"])
    expect(screen.getByText(label)).toBeTruthy();
  expect(screen.getByText(/GRIDGO Office/)).toBeTruthy();
  expect(screen.queryByText("Sample.pdf")).toBeNull();
  expect(screen.queryByText("Cash on delivery")).toBeNull();
  expect(screen.queryByText(/holding your payment/)).toBeNull();
});

it("uses confirmed hold wording only on a held projection", async () => {
  await renderScreen(<Payment flow={flow} deal={{ ...agreed, payment: { ...agreed.payment!, held: true } }} />);
  expect(screen.getByText(/holding your payment/)).toBeTruthy();
  expect(screen.queryByText("Pay by QR")).toBeNull();
  expect(screen.queryByText(/^Pay ₱/)).toBeNull();
});

it.each([true, false])("keeps the Express design link switch at %s", async (enabled) => {
  const link: api.AcceptedFormat = {
    code: "canva_link",
    active: true,
    inputKind: "url",
    displayName: "Canva",
    extensions: [],
    mimeTypes: [],
  };
  const express = { ...service, express: "documents" as const, formats: [...service.formats, link] };
  await renderScreen(
    <Files
      flow={{ ...flow, settings: { ...flow.settings, expressDesignLinks: enabled } }}
      job={{ ...job, service: express }}
    />,
  );
  expect(!!screen.queryByText("Paste a link")).toBe(enabled);
});

it("opens the existing profile only in the sheet and sends only on request", async () => {
  const read = jest.spyOn(api, "getShopProfile").mockResolvedValue(profileOf());
  const open = jest.fn();
  const submit = jest.fn();
  const card = { ...shop, deliveryAvailable: false };
  const proposal = { date: "2099-01-02", addressId: null };
  const state = {
    ...flow,
    open,
    submit,
    shops: [card],
    sheet: false,
    selection: { shop: card, proposal },
    settings: { ...flow.settings, shopProfile: { enabled: true } },
  };
  const view = await renderScreen(<ShopMap flow={state} job={job} />);
  expect(read).not.toHaveBeenCalled();
  expect(screen.getByText("Nearest first")).toBeTruthy();
  await fireEvent.press(screen.getByText(shop.name));
  expect(open).toHaveBeenCalledWith(card);
  await view.rerender(<ShopMap flow={{ ...state, sheet: true }} job={job} />);
  expect(await screen.findByTestId("shop-sheet-preview")).toBeTruthy();
  expect(read).toHaveBeenCalledWith(shop.supplierId);
  for (const label of ["File", "Specs", "Date you need it", "Get it"])
    expect(screen.getByLabelText("Change " + label)).toBeTruthy();
  expect(submit).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText("Change Date you need it"));
  expect(screen.getByText("Propose a date")).toBeTruthy();
  await fireEvent.press(screen.getByText("Cancel"));
  await fireEvent.press(screen.getByRole("button", { name: "Send request" }));
  expect(submit).toHaveBeenCalledWith({ target: "shop", supplierId: shop.supplierId, ...proposal });
  read.mockRestore();
});

it("shows a page count and size for single images instead of a MIME type", async () => {
  const png = { ...job.files[0].file, detectedContentType: "image/png" };
  await renderScreen(<Preview flow={flow} job={{ ...job, files: [{ file: png, formatCode: "png" }] }} />);
  expect(screen.getByText("1 page · 4 KB")).toBeTruthy();
  expect(screen.queryByText("image/png")).toBeNull();
});

it("keeps the typed Admin form through Change file and explains invalid quantities", async () => {
  const saveBigForm = jest.fn(),
    go = jest.fn();
  const draft = { ...flow, saveBigForm, go };
  const view = await renderScreen(<BigOrder flow={draft} job={job} />);
  await fireEvent.changeText(screen.getByLabelText("Quantity"), "501");
  expect(screen.getByText(/whole multiple of 50/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send to GRIDGO" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Quantity"), "550");
  await fireEvent.press(screen.getByLabelText("Needed by"));
  const day = dateInput(new Date().toISOString());
  await fireEvent.press(screen.getByLabelText(chosenLabel(day)));
  await fireEvent.changeText(screen.getByLabelText("What do you need?"), "Fold each print");
  await fireEvent.press(screen.getByText("Change"));
  expect(go).toHaveBeenCalledWith("files");
  const form = { ...draft, bigForm: saveBigForm.mock.calls[0][0] };
  await view.rerender(<Files flow={form} job={job} />);
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  expect(go).toHaveBeenLastCalledWith("big");
  await view.rerender(<BigOrder flow={form} job={job} />);
  expect(screen.getByText(dateWords(day))).toBeTruthy();
  expect(form.bigForm.date).toBe(day);
  for (const text of ["550", "Fold each print"]) expect(screen.getByDisplayValue(text)).toBeTruthy();
  expect(screen.queryByText(/whole multiple/)).toBeNull();
});

it("explains invalid counters and only closes the editor on a successful reply", async () => {
  const reply = jest.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce(true);
  const day = dateInput(new Date().toISOString());
  await renderScreen(
    <Discussion flow={{ ...flow, reply }} job={job} deal={{ ...waiting, events: [offer] }} name={shop.name} />,
  );
  await fireEvent.press(screen.getByText("Counter"));
  const amount = screen.getByLabelText("Counter offer in pesos"),
    date = screen.getByLabelText("Counter date");
  expect(amount.props.placeholderTextColor).toBeTruthy();
  expect(date.props.accessibilityRole).toBe("button");
  await fireEvent.changeText(amount, "0");

  expect(screen.getByText(/positive amount/)).toBeTruthy();

  expect(screen.getByRole("button", { name: "Send counter" })).toBeDisabled();
  await fireEvent.changeText(amount, "65.25");
  await fireEvent.press(date);
  await fireEvent.press(screen.getByLabelText(chosenLabel(day)));
  await fireEvent.press(screen.getByRole("button", { name: "Send counter" }));
  expect(screen.getByDisplayValue("65.25")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Send counter" }));
  expect(reply).toHaveBeenCalledWith({ action: "counter", offerId: offer.id, totalMinor: 6525, date: day });
  expect(screen.queryByLabelText("Counter date")).toBeNull();
});

it("caps the request panel above a native keyboard and explains why a closed shop cannot receive a request", async () => {
  const card = { ...shop, selectable: true, isOpenNow: false, deliveryAvailable: false };
  const state = {
    ...flow,
    sheet: true,
    shops: [card],
    selection: { shop: card, proposal: { date: "2099-01-02", addressId: null } },
  };
  const view = await renderScreen(<ShopMap flow={state} job={job} />);
  expect(screen.getByText(/· Closed/)).toBeTruthy();
  expect(screen.getByText(/This shop is closed/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send request" })).toBeDisabled();
  const panel = () => StyleSheet.flatten(screen.getByTestId("request-panel").props.style);
  const prior = panel().maxHeight;
  const height = Dimensions.get("window").height;
  jest.mocked(useKeyboardState).mockReturnValueOnce(height / 2);
  await view.rerender(<ShopMap flow={state} job={job} />);
  expect(panel().maxHeight).toBeLessThan(prior);
  expect(panel().maxHeight).toBeLessThan(height / 2);
  expect(panel().height).toBeUndefined();
});

it("offers Preview for ended Admin requests without promising a quote or suggesting shops", async () => {
  const edit = jest.fn();
  const state = {
    ...flow,
    edit,
    sheet: false,
    selection: null,
    deal: { ...waiting, status: "declined" as const, supplierId: null },
  };
  const view = await renderScreen(<ShopMap flow={state} job={job} />);
  expect(screen.queryByText(/send your quote/)).toBeNull();
  expect(screen.getByText("This request has ended.")).toBeTruthy();
  await view.rerender(<Discussion flow={state} job={job} deal={state.deal} name="GRIDGO" />);
  expect(screen.queryByText(/another shop/i)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Return to Preview" }));
  expect(edit).toHaveBeenCalledWith("preview");
});

it("keeps the first saved page when loading more files", async () => {
  const page = (fileId: string, nextOffset: number | null): api.SavedFilesPage => ({
    files: [
      {
        fileId,
        originalFilename: fileId + ".pdf",
        size: 123,
        purpose: "artwork",
        detectedContentType: "application/pdf",
        savedAt: "2099-01-02",
        preview: null,
        previewUrl: null,
        downloadUrl: null,
        expiresAt: null,
      },
    ],
    nextOffset,
    usage: { usedBytes: 246, limitBytes: 1000 },
  });
  const read = jest
    .spyOn(api, "listSavedFiles")
    .mockResolvedValueOnce(page("First", 1))
    .mockResolvedValueOnce(page("Second", null));
  await renderScreen(<Files flow={{ ...flow, setError: jest.fn() }} job={job} />);
  await fireEvent.press(screen.getByText("My files"));
  await fireEvent.press(await screen.findByText("More files"));
  expect(await screen.findByText("Second.pdf")).toBeTruthy();
  expect(screen.getByText("First.pdf")).toBeTruthy();
  expect(screen.queryByText("More files")).toBeNull();
  read.mockRestore();
});

it("includes attached design links in folded details without displaying the private URL", async () => {
  const linked = { ...job, links: [{ formatCode: "google_drive", url: "https://drive.google.com/file/d/example" }] };
  await renderScreen(<Payment flow={{ ...flow, job: linked }} deal={agreed} />);
  await fireEvent.press(screen.getByText("View details"));
  expect(screen.getByText(/Sample.pdf, .*link/)).toBeTruthy();
  expect(screen.queryByText(/drive.google.com/)).toBeNull();
});

it.each([
  [{ deliveryAddress: "Saved destination" }, "Deliver to Saved destination"],
  [{ pickup: "office" as const }, "Pick up at GRIDGO Office"],
  [{ pickup: "shop" as const }, "Pick up at shop"],
])("shows the Admin destination before acceptance %j", async (destination, label) => {
  const deal = { ...waiting, supplierId: null, events: [{ ...offer, ...destination }] };
  await renderScreen(<Discussion flow={flow} deal={deal} job={job} name="GRIDGO" />);
  expect(screen.getByText(label)).toBeTruthy();
  expect(screen.getByText("Accept")).toBeEnabled();
});

it("blocks Admin acceptance without a destination", async () => {
  const deal = { ...waiting, supplierId: null, events: [offer] };
  await renderScreen(<Discussion flow={flow} deal={deal} job={job} name="GRIDGO" />);
  expect(screen.getByText("Accept")).toBeDisabled();
});

it("leaves a clear retry when page preparation stalls", async () => {
  await renderScreen(<Preview flow={{ ...flow, shops: null, approved: true, retry: jest.fn(), error: "Still preparing" }} job={job} />);
  expect(screen.getByText("Try again")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose who prints it" })).toBeDisabled();
});

it("keeps Express approval unticked on a resumed quote and offers the file preview again", async () => {
  await renderScreen(<Payment flow={{ ...flow, job: expressJob, approved: true }} deal={expressDeal} />);
  expect(screen.getByLabelText("Looks right")).not.toBeChecked();
  expect(screen.getByText(/Pay by .*Jan/)).toBeTruthy();
  expect(screen.getByText(/^Pay ₱/)).toBeDisabled();
  mockArtwork.mockClear();
  expect(screen.getByText("View preview").props.className).toContain("text-text-primary");
  await fireEvent.press(screen.getByText("View preview"));
  expect(screen.getByText("Hide preview")).toBeTruthy();
  expect(screen.getAllByText("Sample.pdf")).toHaveLength(1);
  expect(mockArtwork).toHaveBeenCalledWith("art", undefined);
  expect(screen.getByLabelText("Expand preview")).toBeTruthy();
});

it("removes payment actions when the agreement expires", async () => {
  await renderScreen(<Payment flow={flow} deal={{ ...agreed, expiresAt: new Date(0).toISOString() }} />);
  expect(screen.getByText("This request has expired.")).toBeTruthy();
  expect(screen.getByText(shop.name)).toBeTruthy();
  expect(screen.queryByText("Pay by QR")).toBeNull();
});

it("disables Pay while opening the placed order", async () => {
  agreeArtworkRights(agreementScope(agreed));
  const view = await renderScreen(<Payment flow={flow} deal={agreed} />);
  expect(screen.getByText(/^Pay ₱/)).toBeEnabled();
  const placed = { orderId: "order", express: false, receipt: false };
  await view.rerender(<Payment flow={{ ...flow, placed }} deal={agreed} />);
  expect(screen.getByText(/^Pay ₱/)).toBeDisabled();
});

it("keeps an explicitly disabled switch on the existing route", async () => {
  usePlatformSettings.setState({ settings: { newOrderFlow: { enabled: false } } as api.PlatformSettings });
  const call = jest.spyOn(api, "request");
  await renderScreen(<ServiceRoute />);
  expect(mockRedirect).toHaveBeenCalledWith("/docs");
  expect(call).not.toHaveBeenCalled();
  call.mockRestore();
});

it("offers cash at pickup and shows the replacement rule only for cash", async () => {
  const state = {
    ...flow, job: expressJob,
    settings: { ...flow.settings, expressFileReplacementEnabled: true, expressFileReplacementAcknowledgementRequired: true },
  };
  await renderScreen(<Payment flow={state} deal={expressDeal} />);
  expect(screen.queryByText(/printing locks my file/)).toBeNull();
  await fireEvent.press(screen.getByText("Cash at pickup"));
  expect(screen.getByText(/printing locks my file/)).toBeTruthy();
  expect(screen.getByText("Place cash order")).toBeDisabled();
  expect(screen.queryByText(/delivery/i)).toBeNull();
});

it("shows signature and artwork rights for custom merchandise without offering counter cash", async () => {
  const state = { ...flow, category: "corporate_event_merch", settings: { ...flow.settings, approvalProofRequired: true } };
  await renderScreen(<Payment flow={state} deal={agreed} />);
  expect(screen.getByText("Sign to approve")).toBeTruthy();
  expect(screen.getByLabelText("I have the right to print this artwork")).not.toBeChecked();
  expect(screen.queryByText("Cash at pickup")).toBeNull();
});

it("shows a calendar button on the big order instead of asking for a date string", async () => {
  await renderScreen(<BigOrder job={job} flow={flow} />);
  expect(screen.getByRole("button", { name: "Needed by" })).toBeTruthy();
  expect(screen.queryByText(/checks quality|splits the job/i)).toBeNull();
  expect(screen.getByText(/find a shop and agree on the price and date/i)).toBeTruthy();
  expect(screen.queryByPlaceholderText("YYYY-MM-DD")).toBeNull();
});

it("shows the offered terms, included delivery and readable counter", async () => {
  const message = { id: "m", kind: "message" as const, text: "Counter · PHP 1000.00 · 2099-01-02", mine: true,
    sentAt: shop.readyAt, counterMinor: 100000, date: "2099-01-02" };
  const deal = { ...waiting, fileChecked: true, events: [message, { ...offer, kind: "price" as const, deliveryAddress: "Lobby" }] };
  await renderScreen(<Discussion flow={flow} deal={deal} job={job} name={shop.name} />);
  expect(screen.queryByText("Pending")).toBeNull();
  expect(screen.getByText("PRICE OFFER").props.className).toContain("text-text-primary");
  expect(screen.getByRole("button", { name: "Accept" }).props.className).toContain("gg-btn-primary");
  expect(screen.getByRole("button", { name: "Counter" }).props.className).toContain("gg-btn-secondary");
  expect(screen.getByText("Delivery included")).toBeTruthy();
  expect(screen.getByText(/Counter · ₱1,000 · .*Jan/)).toBeTruthy();
  await fireEvent.press(screen.getByText("Counter"));
  expect(screen.getByRole("button", { name: "Counter date" })).toBeTruthy();
});

it("keeps the single Express confirmation at payment and singular units in Preview", async () => {
  const preview = { ...flow, limit: { quantity: 100, unit: "pages" } };
  await renderScreen(<Preview flow={preview} job={{ ...expressJob, quantity: 1, service: { ...expressJob.service, quantityStep: 1 } }} />);
  expect(screen.getByText("GRIDGO can handle it for you.").props.className).toContain("text-text-primary");
  expect(screen.getByText("1 shop fits")).toBeTruthy();
  expect(screen.getByText("copy")).toBeTruthy();
  expect(screen.queryByText("Looks right")).toBeNull();
  expect(screen.queryByText("Hanapin sa mapa")).toBeNull();
});

it("shows a signed perk amount before the peso symbol", async () => {
  const payment = { ...agreed.payment!, items: [{ label: "Flyers", amountMinor: 6770 }, { label: "Discount", amountMinor: -170 }] };
  await renderScreen(<Payment flow={flow} deal={{ ...agreed, payment }} />);
  expect(screen.getByText("Member perk")).toBeTruthy();
  expect(screen.getByText("−₱1.70")).toBeTruthy();
  expect(screen.getByText("₱67.70")).toBeTruthy();
  expect(screen.getByText("₱66.00")).toBeTruthy();
  expect(screen.getByText("Pay ₱66.00")).toBeTruthy();
});

it("counts down an Express answer and keeps the only confirmation at checkout", async () => {
  jest.useFakeTimers();
  try {
    const deal = { ...waiting, priceMode: "fixed" as const, expiresAt: new Date(Date.now() + 60000).toISOString() };
    await renderScreen(<Discussion flow={flow} deal={deal} job={expressJob} name={shop.name} />);
    expect(screen.getByText("1:00")).toBeTruthy();
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(screen.getByText("0:59")).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

it("splits sticker options into linked choices and submits only an existing box", async () => {
  const options = [
    { id: "matte.print.a4", label: "A4 · Matte · Print only" },
    { id: "vinyl.cut.a4", label: "A4 · Vinyl · Die cut" },
    { id: "vinyl.cut.a3", label: "A3 · Vinyl · Die cut" },
  ];
  const stickers = { ...service, serviceId: "ap_stickers", quantityStep: 1,
    rates: [{ unit: "per sheet", clientBasePriceMinor: 1000 }], controls: [{ key: "box", label: "Print options", options }] };
  const change = jest.fn();
  await renderScreen(<Preview flow={{ ...flow, change }} job={{ ...job, service: stickers, specs: { box: options[0].id } }} />);
  for (const label of ["Size", "Paper", "Finish", "sheets"]) expect(screen.getByText(label)).toBeTruthy();
  expect(screen.queryByText("Die cut")).toBeNull();
  await fireEvent.press(screen.getByText("A3"));
  expect(change).toHaveBeenCalledWith(expect.objectContaining({ specs: { box: "vinyl.cut.a3" } }));
});

it("offers the next available Express shop without sending another request", async () => {
  const open = jest.fn();
  const nextShop = { ...shop, supplierId: "next", name: "Next Press" };
  const deal = { ...waiting, status: "expired" as const, priceMode: "fixed" as const };
  await renderScreen(<Discussion flow={{ ...flow, open, nextShop }} deal={deal} job={expressJob} name={shop.name} />);
  expect(screen.getByText("Nothing was charged.")).toBeTruthy();
  expect(screen.queryByText("Find another shop")).toBeNull();
  await fireEvent.press(screen.getByText("Try Next Press"));
  expect(open).toHaveBeenCalledWith(nextShop);
});

it("shows whose turn it is in the category and still opens older summaries", async () => {
  const resume = jest.fn();
  const requests = [
    { id: "mine", summary: "Flyers", status: "discussing", actionBy: "client" },
    { id: "theirs", summary: "Stickers", status: "waiting", actionBy: "supplier" },
    { id: "legacy", summary: "Cards" },
  ] as Flow["requests"];
  await renderScreen(<Services flow={{ ...flow, requests, resume }} />);
  expect(screen.getByText("Review offer")).toBeTruthy();
  expect(screen.getByText("Waiting for shop")).toBeTruthy();
  expect(screen.getByText("Review offer").props.className).toContain("font-bold");
  await fireEvent.press(screen.getByText("View request"));
  expect(resume).toHaveBeenCalledWith("legacy");
});

it("states the selected minimum in shirts and prevents stepping below it", async () => {
  const shirts = { ...service, serviceId: "ap_shirts", quantityStep: 1,
    rates: [{ unit: "per shirt", clientBasePriceMinor: 15000 }],
    controls: [{ key: "box", label: "Print options", options: [
      { id: "plain.front", label: "Plain shirt / Front only", minimumOrderPieces: 10 },
    ] }],
  };
  await renderScreen(<Preview flow={flow} job={{ ...job, service: shirts, specs: { box: "plain.front" }, quantity: 10 }} />);
  expect(screen.getByText("Minimum 10 shirts")).toBeTruthy();
  expect(screen.getByLabelText("Decrease quantity")).toBeDisabled();
});

it("blocks dates before the shop's Manila ready day", async () => {
  const card = { ...shop, readyAt: "2099-01-08T18:00:00Z", deliveryAvailable: false };
  const state = { ...flow, sheet: true, shops: [card], selection: { shop: card, proposal: { date: "2099-01-08", addressId: null } } };
  await renderScreen(<ShopMap flow={state} job={job} />);
  await fireEvent.press(screen.getByLabelText("Change Date you need it"));
  expect(screen.getByLabelText(chosenLabel("2099-01-08"))).toBeDisabled();
  expect(screen.getByLabelText(chosenLabel("2099-01-09"))).toBeEnabled();
  expect(screen.getByLabelText("Previous month")).toBeDisabled();
  expect(screen.getByText("Cancel").parent?.props.className).toContain("px-");
  await fireEvent.press(screen.getByText("Cancel"));
  expect(screen.getByRole("button", { name: "Send request" })).toBeDisabled();
});

it("stops at the end of the 120-day deadline window even within a month", async () => {
  const clock = jest.spyOn(serverClock, "serverNow").mockReturnValue(new Date("2027-01-01T02:00:00Z"));
  try {
    await renderScreen(<DateCalendar value="2027-05-01" onChange={jest.fn()} close={jest.fn()} />);
    expect(screen.getByLabelText("Next month")).toBeDisabled();
    expect(screen.getByLabelText(chosenLabel("2027-05-01"))).toBeEnabled();
    expect(screen.getByLabelText(chosenLabel("2027-05-02"))).toBeDisabled();
  } finally {
    clock.mockRestore();
  }
});

it("shows the Express page rate and fee minimum, keeping the previous rate on older servers", async () => {
  const rate = { clientBasePriceMinor: 800, unit: "per page", perPageMinor: 300,
    gridgoFeeRule: { minimumMinor: 500, rateBasisPoints: 2000, applied: "minimum" } };
  const docs = { ...expressJob.service, rates: [rate] };
  const view = await renderScreen(<Services flow={{ ...flow, services: [docs] }} />);
  expect(screen.getByText("from ₱3")).toBeTruthy();
  expect(screen.getByText("GRIDGO adds 20% (min ₱5)")).toBeTruthy();
  await view.rerender(<Services flow={{ ...flow, services: [
    { ...docs, rates: [{ clientBasePriceMinor: 800, unit: "per page" }] },
  ] }} />);
  expect(screen.getByText("from ₱8")).toBeTruthy();
  expect(screen.queryByText(/GRIDGO adds/)).toBeNull();
});

it("shows a fixed photo choice as text", async () => {
  const photos = { ...service, serviceId: "ap_id_photos", controls: [{ key: "box", label: "Print options", options: [
    { id: "one.print", label: "1×1 / Print my photo" }, { id: "two.print", label: "2×2 / Print my photo" },
  ] }] };
  await renderScreen(<Preview flow={flow} job={{ ...job, service: photos, specs: { box: "one.print" } }} />);
  expect(screen.getByText("Print my photo")).toBeTruthy();
  expect(screen.getAllByRole("radio")).toHaveLength(2);
});
