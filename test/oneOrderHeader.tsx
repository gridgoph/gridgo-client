import "react-native-gesture-handler/jestSetup";
import { fireEvent, waitFor } from "@testing-library/react-native";
import { Stack, useNavigationContainerRef } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { createRef, useImperativeHandle } from "react";
import { Platform } from "react-native";
import { expressHeaderOptions } from "@/components/express/ExpressChrome";
import { useOneQuote } from "@/hooks/useOneQuote";
import ServiceRoute from "@/app/services";
import { OrderSummary } from "@/components/oneOrder/OrderSummary";
import * as api from "@/lib/api";
import * as place from "@/lib/expressPlace";
import { pushedScreenOptions, serviceScreenOptions } from "@/lib/navigationHeaders";
import * as orders from "@/lib/oneOrder";
import { usePlatformSettings } from "@/store/platformSettings";
import { holdLegalLibrary } from "@/test/legalGate";
import { completedOrder } from "@/test/receivedOrder";
import { agreed, expressJob, file, service, shop, waiting } from "@/test/serviceOrder";

jest.mock("@/components/express/PrinterMap", () => ({ PrinterMap: () => null }));
jest.mock("@/hooks/useArtworkImage", () => ({ useArtworkImage: () => ({ view: { kind: "unavailable" } }) }));
jest.mock("@/hooks/useAppActive", () => ({ useAppActive: () => false }));
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => {} }));
jest.mock("@/hooks/useOneQuote", () => ({ useOneQuote: jest.fn() }));

const date = "2099-01-01";
const end = date + "T06:00:00Z";
const printer = { ...shop, selectionToken: "selection", isOpenNow: true };
const proposal = {
  ...waiting, status: "discussing", actionBy: "client", date, rush: false,
  acceptStartsAt: end, acceptBy: end, expiresAt: end, fulfillmentModes: ["pickup"],
  events: [{ kind: "price", status: "open", id: "offer", totalMinor: 6600, readyAt: end }],
};
const order = completedOrder();

function OrderRoute() {
  return <OrderSummary order={order} request={waiting.id} />;
}

// Keep the same navigator mounted. Changing which callbacks it runs is the
// part that rendering the screens in isolation does not exercise.
export async function walkOrderHeaders(os: "ios" | "android" | "web", mode: "now" | "dated") {
  if (os !== "web") jest.replaceProperty(Platform, "OS", os);
  const express = mode === "now";
  const product = express ? expressJob.service : service;
  const deal = { ...proposal, mode };
  const navigation = createRef<ReturnType<typeof useNavigationContainerRef>>();
  function Layout() {
    const ref = useNavigationContainerRef();
    useImperativeHandle(navigation, () => ref, [ref]);
    return <Stack>
      <Stack.Screen name="services" options={serviceScreenOptions()} />
      <Stack.Screen name="order/[id]" options={pushedScreenOptions("Order")} />
      <Stack.Screen name="express/order/[id]" options={{ ...pushedScreenOptions("Express order", { bell: false }), ...expressHeaderOptions }} />
    </Stack>;
  }
  const header = (title: string) => waitFor(() => expect(navigation.current?.getCurrentOptions()).toMatchObject({ title }));
  const press = async (label: string) => fireEvent.press(await screen.findByText(label));
  holdLegalLibrary();
  usePlatformSettings.setState({ settings: { oneOrderFlow: { enabled: true } } as api.PlatformSettings });
  jest.spyOn(orders, "oneServices").mockResolvedValue({ services: [product], requests: [] });
  jest.spyOn(api, "listSavedFiles").mockResolvedValue({
    files: [{ fileId: file.fileId, originalFilename: file.originalFilename, size: 4096, purpose: "artwork",
      detectedContentType: "application/pdf", savedAt: end, preview: null, previewUrl: null, downloadUrl: null, expiresAt: null }],
    nextOffset: null, usage: { usedBytes: 4096, limitBytes: 8192 },
  });
  jest.spyOn(api, "getFile").mockResolvedValue(file);
  jest.spyOn(place, "resolveDefaultPlace").mockResolvedValue({ kind: "undecided" });
  jest.mocked(useOneQuote).mockImplementation(route => ({
    fresh: true, loading: false, error: "", retry: jest.fn(), admin: undefined,
    data: route === "calendar" ? {
      days: [{ day: date, status: "secured", readyBy: end, priceMinor: 6600 }],
      today: date, earliestDay: date, earliestSecuredDay: date, expressAvailable: express,
    }
      : { shops: [printer], pick: { supplierId: shop.supplierId, reason: "Nearest" } },
  }));
  jest.spyOn(api, "request").mockImplementation(async (path, options) => {
    if (path.endsWith("/reply")) return { deal: { ...deal, ...agreed } };
    if (path.endsWith("/quote")) return { quoteId: "quote", expiresAt: end, fulfillmentMode: "pickup",
      pickup: { name: shop.name, readyAt: end }, payment: { ...agreed.payment, held: false, expressConfirmation: "review", deliveryFeeMinor: 0 } };
    if (path.endsWith("/checkout")) return { orderId: order.id, express };
    if (path.endsWith("/requests")) return options?.method === "POST" ? { deal } : { requests: [] };
    return { deal: { ...deal, ...agreed } };
  });
  try {
    await renderRouter({ _layout: Layout, services: ServiceRoute, "order/[id]": OrderRoute, "express/order/[id]": OrderRoute }, {
      initialUrl: "/services?category=marketing_collateral",
    });
    await header("What do you want to print?");
    await press(product.name);
    await header("Your files");
    await press("My files");
    await press(file.originalFilename);
    await press("Continue");
    await header("Preview");
    await press("Choose who prints it");
    await header("Who prints it?");
    expect((await screen.findAllByText("Who prints it?")).length).toBeGreaterThan(0);
    await press("Send order to " + shop.name);
    await header("Order request");
    await press("Agree");
    await header("Pay");
    if (express) await press("Looks right");
    await press("I have the right to print this artwork");
    await press("Place order - Pickup");
    await header("Your order");
  } finally {
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
}
