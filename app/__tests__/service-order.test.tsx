import { fireEvent, screen } from "@testing-library/react-native";
import ServiceRoute from "@/app/services";
import { BigNotice } from "@/components/orderFlow/BigOrder";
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
import { renderScreen } from "@/test/renderScreen";
import { agreed, job, service, shop, waiting } from "@/test/serviceOrder";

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
  useArtworkImage: () => ({ view: { kind: "image" }, uri: "https://example.test/preview" }),
}));
jest.mock("@/components/express/GroupOrderCard", () => ({ GroupOrderCard: () => null }));
jest.mock("@/store/expressGroup", () => ({ useExpressGroup: { getState: () => ({ loadMine: jest.fn() }) } }));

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
  expect(screen.getByText(/60 seconds/)).toBeTruthy();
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
  await fireEvent.press(screen.getByRole("button", { name: "Send request" }));
  expect(submit).toHaveBeenCalledWith({ target: "shop", supplierId: shop.supplierId, ...proposal });
  read.mockRestore();
});
