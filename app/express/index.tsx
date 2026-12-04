import { usePreventRemove } from "expo-router/react-navigation";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";

import { ExpressStepBar } from "@/components/express/ExpressChrome";
import { FilesStep } from "@/components/express/FilesStep";
import { PayFooter, PayStep } from "@/components/express/PayStep";
import { PreviewFooter, PreviewStep } from "@/components/express/PreviewStep";
import { PrinterStep } from "@/components/express/PrinterStep";
import { usePrinterLocations } from "@/hooks/usePrinterLocations";
import { FormScreen } from "@/components/FormScreen";
import { GuideTarget } from "@/components/GuideTarget";
import * as api from "@/lib/api";
import { peekCurrentLocation } from "@/lib/deviceLocation";
import { expressFileProblem, looksRightHolds } from "@/lib/express";
import { groupFiles } from "@/lib/expressGroup";
import { planTypeParam } from "@/lib/planExpress";
import { useExpressGroup } from "@/store/expressGroup";
import { currentPrinters, preparationKey, printerPickReady, previewsSettled, readsPrintersOnPreview, useExpress, type ExpressStep } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";

const TITLES: Record<ExpressStep, string> = { files: "Your files", preview: "Preview", printer: "Who prints it?", pay: "Pay" };
/** A group member's own files stop at Preview: the host pays for everyone. */
const GROUP_STEPS: ExpressStep[] = ["files", "preview"];

/** Where back goes from a step; Pay skips the printer step on an API without it. */
function previousStep(step: ExpressStep, withPrinter: boolean): ExpressStep | null {
  if (step === "pay") return withPrinter ? "printer" : "preview";
  if (step === "printer") return "preview";
  if (step === "preview") return "files";
  return null;
}
/** Long enough to let a stepper settle, short enough that the price follows the finger. */
const DRAFT_SETTLE_MS = 450;

/**
 * Express document printing (gridgo-client#442): Files → Preview → Who
 * prints it? (gridgo-client#449, where the API offers it) → Pay on
 * one route, so a half-built order never travels through URL params and the
 * back gesture steps back through the flow before it leaves.
 *
 * Opened from Home's Express tile (gridgo-client#441), the Docs page's
 * pinned Express Documents row (32D616D3), and the Whiteprint and Digital
 * Blueprint cards (`plan`, gridgo-client#505), which open every file as Plans
 * of that type.
 * How to order draws its sample on this same route (`sample`).
 */
export default function ExpressScreen() {
  const step = useExpress((state) => state.step);
  const files = useExpress((state) => state.files);
  const uploads = useExpress((state) => state.uploads);
  const prints = useExpress((state) => state.prints);
  const supplierId = useExpress((state) => state.supplierId);
  const chosenShop = useExpress((state) => state.chosenShop);
  const fareLimit = useExpress((state) => state.fareLimit);
  const whoPrints = useExpress((state) => state.whoPrints);
  const printerSort = useExpress((state) => state.printerSort);
  const shopsOnly = useExpress((state) => state.shopsOnly);
  const verifiedOnly = useExpress((state) => state.verifiedOnly);
  const fulfilment = useExpress((state) => state.fulfilment);
  const place = useExpress((state) => state.place);
  const tickedKey = useExpress((state) => state.tickedKey);
  const leaving = useExpress((state) => state.leaving);
  // How to order is drawing its sample here: it moves the steps itself.
  const sample = useExpress((state) => state.sample);
  // Editing one person's files for a group order (gridgo-client#451).
  const group = useExpress((state) => state.group);
  // Picking the next shop for a waiting request: the printer step only.
  const rerouteFor = useExpress((state) => state.rerouteFor);
  // Per-page Preview (CEB14BA0): each prepared result lets the draft and the map quote.
  const printVersion = useExpress((state) => state.printVersion);
  const previews = useExpress((state) => state.previews);
  const groupBusy = useExpressGroup((state) => state.busy === "files");
  const groupError = useExpressGroup((state) => state.error);
  const router = useRouter();
  const planPreset = planTypeParam(useLocalSearchParams<{ plan?: string }>().plan);

  const hasFilePrinters = useExpress((state) => currentPrinters(state).printers !== null);
  const needsLocations = !group && !sample && !rerouteFor && whoPrints !== "off" && !hasFilePrinters;
  const locations = usePrinterLocations(prints, !!planPreset, fulfilment, needsLocations);

  const filesReady = files.length > 0 && uploads.length === 0 && files.every((file) => !expressFileProblem(file));
  const ticked = looksRightHolds(tickedKey, { prints });
  const withPrinter = whoPrints !== "off";
  // A pick whose card is back to "Finding price…" waits for its price before Pay (gridgo-api#543).
  const printerChosen = useExpress(printerPickReady);
  const canGo = (target: ExpressStep) =>
    rerouteFor
      ? target === "printer"
      : target === "files"
    || (target === "preview"
      ? filesReady
      : target === "printer"
        ? filesReady && ticked
        : filesReady && ticked && (!withPrinter || printerChosen));

  usePreventRemove(step !== "files" && !leaving && !sample && !rerouteFor, () => {
    if (useExpress.getState().group) {
      useExpress.getState().goTo("files");
      return;
    }
    const previous = previousStep(useExpress.getState().step, useExpress.getState().whoPrints !== "off");
    if (previous) useExpress.getState().goTo(previous);
  });

  // Where the client is, without asking: the default saved place, else a
  // location the phone already shares. Pay's place row asks on a tap.
  useEffect(() => {
    void usePlatformSettings.getState().load().catch(() => undefined);
    // Whether the Files step offers a group order; an API without groups hides it.
    if (!useExpress.getState().group) void useExpressGroup.getState().loadMine();
    if (sample || useExpress.getState().group || useExpress.getState().place) return;
    let alive = true;
    void (async () => {
      const addresses = await api.listAddresses().catch(() => [] as api.ClientAddress[]);
      const saved = addresses.find((row) => row.isDefault) ?? addresses[0];
      if (!alive || useExpress.getState().place) return;
      if (saved) {
        useExpress.getState().setPlace({
          lat: saved.point.lat,
          lng: saved.point.lng,
          label: saved.addressLine || saved.label,
          addressId: saved.id,
        });
        return;
      }
      const here = await peekCurrentLocation();
      if (alive && here?.status === "ok" && !useExpress.getState().place) {
        useExpress.getState().setPlace({ lat: here.point.lat, lng: here.point.lng, label: "My location", addressId: null });
      }
    })();
    return () => {
      alive = false;
    };
  }, [sample]);

  // A plan card opened this: the files added here open as that plan.
  useEffect(() => {
    if (planPreset) useExpress.getState().presetPlan(planPreset);
  }, [planPreset]);

  // A leftover flow is dropped when the route goes.
  useEffect(() => () => useExpress.getState().reset(), []);

  // Start default page preparation as soon as the upload is stored. Moving
  // between Files, Preview and Printer does not change the rendered document.
  const renderFiles = preparationKey(prints);
  useEffect(() => {
    if (!filesReady || group || sample || printVersion !== 2) return;
    const store = useExpress.getState();
    if (store.step === "files") {
      void store.preparePreview();
      return;
    }
    const timer = setTimeout(() => void useExpress.getState().preparePreview(), DRAFT_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [filesReady, group, sample, printVersion, renderFiles]);

  // Every change makes a fresh draft once the settings settle: that is what
  // prices the order, and what the server's preview fingerprint checks.
  useEffect(() => {
    if (step === "files" || !filesReady || group) return;
    const timer = setTimeout(() => void useExpress.getState().refreshDraft(), DRAFT_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [step, filesReady, group, prints, previews, supplierId, chosenShop, fareLimit, whoPrints, fulfilment, place, shopsOnly, verifiedOnly]);

  // The pending read can start on Files with the saved place. A poll still
  // reporting pending does not restart it. Settled pages get prices at once.
  const prepared = useExpress((state) => previewsSettled(state, state.prints));
  const previewReads = useExpress(readsPrintersOnPreview);
  const readsPrinters = !group && filesReady && (step === "printer" || (step !== "pay" && previewReads));
  useEffect(() => {
    if (!readsPrinters || sample) return;
    const store = useExpress.getState();
    if (prepared || store.step === "files" || store.step === "printer") {
      void store.loadPrinters();
      return;
    }
    const timer = setTimeout(() => void useExpress.getState().loadPrinters(), DRAFT_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [readsPrinters, sample, prints, prepared, fulfilment, place, printerSort]);

  // Saved to the group, then back to the group screen that opened this.
  const saveToGroup = async (empty = false) => {
    const current = useExpress.getState();
    if (!current.group) return;
    useExpressGroup.getState().clearError();
    const saved = await useExpressGroup.getState().saveFiles(current.group.id, empty ? [] : groupFiles(current.prints));
    if (!saved) return;
    useExpress.getState().leave();
    requestAnimationFrame(() => router.back());
  };

  const footer =
    group && step === "files" && files.length === 0 && uploads.length === 0 ? (
      <View className="gap-2 border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
        {groupError ? (
          <Text className="text-caption text-error" accessibilityRole="alert">
            {groupError}
          </Text>
        ) : null}
        <Pressable
          onPress={() => void saveToGroup(true)}
          disabled={groupBusy}
          accessibilityRole="button"
          accessibilityState={{ disabled: groupBusy }}
          className={groupBusy ? "gg-btn-secondary gg-disabled" : "gg-btn-secondary"}
        >
          <Text className="text-button text-text-primary">{groupBusy ? "Saving…" : "Save with no files"}</Text>
        </Pressable>
      </View>
    ) : group && step === "preview" ? (
      <PreviewFooter
        onContinue={() => void saveToGroup()}
        continueLabel={groupBusy ? "Saving…" : "Save my files"}
        priceNote="Your share comes next"
        busy={groupBusy}
        error={groupError}
      />
    ) : step === "files" ? (
      <View className="border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
        <Pressable
          onPress={() => useExpress.getState().goTo("preview")}
          disabled={!filesReady}
          accessibilityRole="button"
          accessibilityState={{ disabled: !filesReady }}
          className={filesReady ? "gg-btn-primary" : "gg-btn-primary gg-disabled"}
        >
          <Text className="text-button text-action-yellow-on">Continue</Text>
        </Pressable>
      </View>
    ) : step === "preview" ? (
      <GuideTarget step="express.preview">
        <PreviewFooter onContinue={() => useExpress.getState().goTo(withPrinter ? "printer" : "pay")} />
      </GuideTarget>
    ) : (
      <PayFooter />
    );

  const stepBar = (
    <ExpressStepBar
      step={step}
      canGo={canGo}
      withPrinter={withPrinter}
      only={group ? GROUP_STEPS : null}
      onStep={(target) => useExpress.getState().goTo(target)}
    />
  );

  // "Who prints it?" is one full-screen map (1A336F51): nothing scrolls, and
  // its own panels sit at the foot, so it does not take the form shell.
  if (step === "printer" && !group) {
    return (
      <View className="flex-1 bg-surface">
        <Stack.Screen options={{ title: TITLES.printer, gestureEnabled: !sample }} />
        {stepBar}
        <PrinterStep locations={locations} />
      </View>
    );
  }

  return (
    <FormScreen footer={footer} contentContainerStyle={{ paddingBottom: 12 }}>
      <Stack.Screen options={{ title: group && step === "files" ? "Your group files" : TITLES[step], gestureEnabled: !sample }} />
      {stepBar}
      <View className="gg-page pt-1">
        {step === "files" ? (
          <FilesStep />
        ) : step === "preview" ? (
          <PreviewStep />
        ) : (
          <PayStep />
        )}
      </View>
    </FormScreen>
  );
}
