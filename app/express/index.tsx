import { useDesignPreview } from "@/store/designPreview";
import { usePreventRemove } from "expo-router/react-navigation";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { documentsHref, oneOrderOn, oneStartHref } from "@/lib/oneOrder";
import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

import { ExpressStepBar } from "@/components/express/ExpressChrome";
import { FilesStep } from "@/components/express/FilesStep";
import { PayFooter, PayStep } from "@/components/express/PayStep";
import { PreviewFooter, PreviewStep } from "@/components/express/PreviewStep";
import { cancelPrinterLocate, PrinterStep } from "@/components/express/PrinterStep";
import { useExpressDefaultPlace } from "@/hooks/useExpressDefaultPlace";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScreenFocused } from "@/hooks/useScreenFocused";
import { usePrinterLocations } from "@/hooks/usePrinterLocations";
import { FormScreen } from "@/components/FormScreen";
import { GuideTarget } from "@/components/GuideTarget";
import { expressFileProblem, fileA3Kind, looksRightHolds, needsA3Choice } from "@/lib/express";
import { takeExpressBack } from "@/lib/expressBack";
import { groupFiles } from "@/lib/expressGroup";
import { planTypeParam } from "@/lib/planExpress";
import { useExpressLinkBusy } from "@/components/express/ExpressLinks";
import { useExpressGroup } from "@/store/expressGroup";
import { currentPrinters, preparationKey, printerPickReady, useExpress, type ExpressStep } from "@/store/express";
import { scanCopyOn } from "@/lib/scanCopy";
import { usePlatformSettings } from "@/store/platformSettings";

const TITLES: Record<ExpressStep, string> = { files: "Your files", preview: "Preview", printer: "Who prints it?", pay: "Review" };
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
  const enabled = usePlatformSettings(s => oneOrderOn(s.settings));
  const special = useExpress(s => !!(s.group || s.sample || s.rerouteFor || s.files.length || s.paperOriginal));
  const preview = useDesignPreview(s => s.enabled);
  const { plan, scanCopy, scannedShop } = useLocalSearchParams<{ plan?: string; scanCopy?: string; scannedShop?: string }>();
  if (enabled && !special && scanCopy !== "1") {
    const target = planTypeParam(plan) ? oneStartHref("", null, true) : documentsHref();
    return <Redirect href={preview && typeof scannedShop === "string"
      ? { ...target, params: { ...target.params, scannedShop } }
      : target} />;
  }
  return <ExpressDraft />;
}

function ExpressDraft() {
  const scrollRef = useRef<{ scrollTo?: (opts: { y: number; animated?: boolean }) => void }>(null);
  const reducedMotion = useReducedMotion();
  const reviewFile = () => scrollRef.current?.scrollTo?.({ y: 0, animated: !reducedMotion });
  const step = useExpress((state) => state.step);
  const files = useExpress((state) => state.files);
  const uploads = useExpress((state) => state.uploads);
  const prints = useExpress((state) => state.prints);
  const paperOriginal = useExpress((state) => state.paperOriginal);
  const supplierId = useExpress((state) => state.supplierId);
  const chosenShop = useExpress((state) => state.chosenShop);
  const fareLimit = useExpress((state) => state.fareLimit);
  const whoPrints = useExpress((state) => state.whoPrints);
  const focused = useScreenFocused();
  // Blur (Alerts opened on top) cancels the map's locate attempt at once,
  // before the focus change reaches the map as a prop (review B2).
  const active = useRef(false);
  useFocusEffect(useCallback(() => {
    active.current = true;
    return () => {
      active.current = false;
      cancelPrinterLocate();
    };
  }, []));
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
  const savedFileCount = useExpressGroup((state) => group ? state.byId[group.id]?.me.fileCount ?? 0 : 0);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const router = useRouter();
  const preview = useDesignPreview(s => s.enabled);
  const routeParams = useLocalSearchParams<{ scannedShop?: string; plan?: string; category?: string; subcategory?: string; from?: string; scheduledDate?: string; scanCopy?: string }>();
  // Opened by "How soon do you need it?": that question is this attempt's parent on the stack.
  const openedFrom = routeParams.from === "how-soon" ? "how-soon" : null;
  const planPreset = planTypeParam(routeParams.plan);
  // The plan card Express was opened from, for "Order the regular way".
  const planCategory = typeof routeParams.category === "string" ? routeParams.category : null;
  const planSubcategory = typeof routeParams.subcategory === "string" ? routeParams.subcategory : null;
  const scheduledDateParam = typeof routeParams.scheduledDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(routeParams.scheduledDate)
    ? routeParams.scheduledDate
    : null;
  const settings = usePlatformSettings((state) => state.settings);

  const hasFilePrinters = useExpress((state) => currentPrinters(state).printers !== null);
  const needsLocations = !group && !sample && !rerouteFor && !paperOriginal && whoPrints !== "off" && !hasFilePrinters;
  const locations = usePrinterLocations(prints, !!planPreset, fulfilment, needsLocations);

  const links = useExpress((state) => state.links);
  // Continue waits for a pasted link's check, so the link is on the order or plainly refused.
  const linkBusy = useExpressLinkBusy();
  const filesReady = paperOriginal != null || (files.length > 0 && uploads.length === 0 && files.every((file) => !expressFileProblem(file)));
  const offersA3 = !group && !sample && !paperOriginal && whoPrints !== "off";
  const hasA3Doc =
    offersA3 &&
    filesReady &&
    prints.some((print) => {
      const file = files.find((row) => row.fileId === print.fileId);
      return file != null && print.product === "documents" && fileA3Kind(file.detected) != null;
    });
  const a3Pending =
    offersA3 &&
    prints.some((print) => {
      const file = files.find((row) => row.fileId === print.fileId);
      return file != null && needsA3Choice(file, print, true);
    });
  const canContinueFiles = filesReady && !linkBusy && !a3Pending;
  const ticked = looksRightHolds(tickedKey, { prints });
  const withPrinter = whoPrints !== "off";
  // A pick whose card is back to "Finding price…" waits for its price before Pay (gridgo-api#543).
  const printerChosen = useExpress(printerPickReady);
  const canGo = (target: ExpressStep) =>
    rerouteFor
      ? target === "printer"
      : target === "files"
    || (target === "preview"
      ? filesReady && !a3Pending
      : target === "printer"
        ? filesReady && !a3Pending && ticked
        : filesReady && !a3Pending && ticked && (!withPrinter || printerChosen));

  usePreventRemove(step !== "files" && !leaving && !sample && !rerouteFor, () => {
    // Something drawn over the step (the shop profile) closes first (N6).
    if (takeExpressBack()) return;
    if (useExpress.getState().group) {
      useExpress.getState().goTo("files");
      return;
    }
    const previous = previousStep(useExpress.getState().step, useExpress.getState().whoPrints !== "off");
    if (previous) useExpress.getState().goTo(previous);
  });

  useEffect(() => {
    void usePlatformSettings.getState().load().catch(() => undefined);
    // Whether the Files step offers a group order; an API without groups hides it.
    if (!useExpress.getState().group) void useExpressGroup.getState().loadMine();
  }, []);

  // Where the client is: the phone's position by default, asked for once at
  // the first step that prices from it (lib/expressPlace.ts); the saved place
  // when location is refused. An A3 document on Files asks for both paper
  // prices straight away, so it resolves the place there too.
  useExpressDefaultPlace(!sample && !group && !rerouteFor, (step !== "files" || hasA3Doc) && focused);

  // A plan card opened this: the files added here open as that plan.
  useEffect(() => {
    if (planPreset) {
      useExpress
        .getState()
        .presetPlan(planPreset, planCategory && planSubcategory ? { category: planCategory, subcategory: planSubcategory } : null);
    }
  }, [planPreset, planCategory, planSubcategory]);

  useEffect(() => {
    useExpress.getState().setOpenedFrom(openedFrom);
  }, [openedFrom]);

  useEffect(() => {
    if (scheduledDateParam) useExpress.getState().setScheduledDate(scheduledDateParam);
  }, [scheduledDateParam]);

  useEffect(() => {
    if (routeParams.scanCopy === "1" && scanCopyOn(settings) && !useExpress.getState().paperOriginal) {
      useExpress.getState().addPaperOriginal(planPreset ? "a1" : "a4");
    }
  }, [routeParams.scanCopy, settings, planPreset]);

  // A leftover flow is dropped when the route goes.
  useEffect(() => () => useExpress.getState().reset(), []);

  // Start default page preparation as soon as the upload is stored. Moving
  // between Files, Preview and Printer does not change the rendered document.
  const renderFiles = preparationKey(prints);
  useEffect(() => {
    if (!filesReady || group || sample || paperOriginal || printVersion !== 2) return;
    const store = useExpress.getState();
    if (store.step === "files") {
      void store.preparePreview();
      return;
    }
    const timer = setTimeout(() => void useExpress.getState().preparePreview(), DRAFT_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [filesReady, group, sample, paperOriginal, printVersion, renderFiles]);

  // Every change makes a fresh draft once the settings settle: that is what
  // prices the order, and what the server's preview fingerprint checks.
  useEffect(() => {
    if (step === "files" || !filesReady || group || paperOriginal) return;
    const timer = setTimeout(() => void useExpress.getState().refreshDraft(), DRAFT_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [step, filesReady, group, paperOriginal, prints, previews, supplierId, chosenShop, fareLimit, whoPrints, fulfilment, place, shopsOnly, verifiedOnly, links]);

  useExpressPrinterRead(filesReady && !group && !sample, focused);

  // Saved to the group, then back to the group screen that opened this.
  const saveToGroup = async (empty = false) => {
    const current = useExpress.getState();
    if (!current.group || current.leaving || useExpressGroup.getState().busy) return;
    if (empty && (!savedFileCount || current.uploads.length || current.files.length)) return;
    useExpressGroup.getState().clearError();
    const saved = await useExpressGroup.getState().saveFiles(current.group.id, empty ? [] : groupFiles(current.prints));
    // A late save after Back cannot pop the next screen or leave a new draft.
    const stillEditing = () => active.current && current.group === useExpress.getState().group;
    if (!saved || !stillEditing()) return;
    useExpress.getState().leave();
    requestAnimationFrame(() => { if (stillEditing()) router.back(); });
  };

  const emptyGroupStep = group && step === "files" && files.length === 0 && uploads.length === 0;
  const footer =
    emptyGroupStep && !savedFileCount ? null : emptyGroupStep ? (
      <View className="gap-2 border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
        {groupError ? (
          <Text className="text-caption text-error" accessibilityRole="alert">
            {groupError}
          </Text>
        ) : null}
        <SecondaryButton
          label={groupBusy ? "Removing…" : "Remove my files"}
          disabled={groupBusy}
          onPress={() => setConfirmRemove(true)}
        />
        <ConfirmDialog
          visible={confirmRemove}
          tone="destructive"
          question="Remove your files?"
          body="Your files won’t print with this group. You can add them again before it closes."
          confirmLabel="Remove from group"
          cancelLabel="Cancel"
          onCancel={() => setConfirmRemove(false)}
          onConfirm={() => {
            setConfirmRemove(false);
            void saveToGroup(true);
          }}
        />
      </View>
    ) : group && step === "preview" ? (
      <PreviewFooter
        onContinue={() => void saveToGroup()}
        continueLabel={groupBusy ? "Saving…" : "Save my files"}
        onReview={reviewFile}
        priceNote="Share shown next"
        busy={groupBusy}
        error={groupError}
      />
    ) : step === "files" ? (
      <View className="border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
        <PrimaryButton
          label="Continue"
          onPress={() => useExpress.getState().goTo("preview")}
          disabled={!canContinueFiles}
          accessibilityHint={a3Pending ? "Choose Print on A3 or Shrink to fit A4 first" : undefined}
        />
      </View>
    ) : step === "preview" ? (
      <GuideTarget step="express.preview">
        <PreviewFooter onReview={reviewFile} onContinue={() => useExpress.getState().goTo(withPrinter ? "printer" : "pay")} />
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
        <PrinterStep locations={locations} focused={focused}
          scannedShop={preview && !group && !sample && !rerouteFor && typeof routeParams.scannedShop === "string" ? routeParams.scannedShop : undefined} />
      </View>
    );
  }

  return (
    <FormScreen scrollRef={scrollRef} footer={footer} contentContainerStyle={{ paddingBottom: 12 }}>
      <Stack.Screen options={{ title: group && step === "files" ? "Your group files" : TITLES[step], gestureEnabled: !sample }} />
      {stepBar}
      <View className="gg-page pt-1">
        {step === "files" ? (
          <FilesStep focused={focused} />
        ) : step === "preview" ? (
          <PreviewStep focused={focused} />
        ) : (
          <PayStep />
        )}
      </View>
    </FormScreen>
  );
}
