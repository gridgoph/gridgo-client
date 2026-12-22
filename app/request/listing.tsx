import { PrimaryButton } from "@/components/PrimaryButton";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { Minus, Plus, TriangleAlert } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, TextInput, useWindowDimensions, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from "react-native-keyboard-controller";
import { useLocalSearchParams, useRouter } from "expo-router";

import { Screen } from "@/components/Screen";
import { KEYBOARD_CARET_GAP } from "@/components/FormScreen";
import { ErrorScreenState } from "@/components/ErrorState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { GridgoPrice, gridgoPriceLabel } from "@/components/GridgoPrice";
import { ListingGallery } from "@/components/ListingGallery";
import { OptionGroupPicker } from "@/components/OptionGroupPicker";
import { PrintLayoutChoice } from "@/components/PrintLayoutChoice";
import { PrintLayoutPreview } from "@/components/PrintLayoutPreview";
import { SecondaryButton } from "@/components/SecondaryButton";
import { ShopHoursLine } from "@/components/ShopHoursLine";
import { SkeletonBlock, SkeletonLine } from "@/components/Skeleton";
import { SpecialInstructionsField } from "@/components/SpecialInstructionsField";
import { StepTrailBar } from "@/components/StepTrail";
import { TableOptionPicker } from "@/components/TableOptionPicker";
import { TourTarget } from "@/components/TourTarget";
import { usePhotoLinkRefresh } from "@/hooks/usePhotoLinkRefresh";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import { useTourScreen } from "@/hooks/useTourScreen";
import * as api from "@/lib/api";
import { ApiError, type CatalogItem, type MeasureUnit, type MeasurementKind, type PrintLayoutCheck, type PrintLayoutCode } from "@/lib/api";
import { attachmentFileIds, lineAttachments } from "@/lib/artworkAttachments";
import { LAYOUT_NEEDS_FILE, layoutAdvice, offeredLayouts, paperGroupId } from "@/lib/printLayout";
import {
  EMPTY_MEASUREMENT,
  belowMinimumOrder,
  fromMilli,
  isMeasurementComplete,
  lineTotalMinor,
  measurementKind,
  measurementPrompt,
  measurementSummary,
  minimumApplies,
  toDraft,
  toMeasurement,
  toMilli,
  unitWord,
  type MeasurementDraft,
} from "@/lib/measurement";
import {
  addOnGroups,
  boundValue,
  fileFormats,
  formatSentence,
  isAddProductsListing,
  isSelectionComplete,
  linkFormats,
  listingSummaryLine,
  clientUnitDisplayMinor,
  minimumOrderNote,
  quantityLine,
  clientLineEstimateMinor,
  printTimeLine,
  selectedOptionIds,
  specGroups,
  unitLine,
  unitPriceMinor,
  type ListingSelection,
} from "@/lib/listing";
import {
  axisSelectionFromOption,
  EMPTY_AXIS_SELECTION,
  pickTableAxis,
  sanitizeAxisSelection,
  tableAxisList,
  tableChoiceModel,
  type TableAxisKey,
  type TableAxisSelection,
} from "@/lib/tableChoices";
import { userFacingError } from "@/lib/copy";
import {
  firstListingProblem,
  isMeasureProblemKey,
  listingProblemMessage,
  listingProblemScrollY,
  listingProblems,
  type ListingProblemKey,
} from "@/lib/listingValidation";
import { holdSheetListing, isFullListing, listingNow, listingTrusted, rereadListing, takeListing } from "@/lib/listingCache";
import {
  STALE_MATCH_MESSAGE,
  isStaleMatchRefusal,
  markMatchSpent,
  matchSelectionFor,
} from "@/lib/matchSelection";
import { recordJobLine } from "@/lib/jobLines";
import { orderFlowNow } from "@/lib/orderFlow";
import {
  printerCapFeet,
  printerCapLine,
  printerWidthProblem,
  requestedWidthFeet,
  type PrinterWidthProblem,
} from "@/lib/printerWidth";
import { type OrderStepId } from "@/lib/orderSteps";
import { designLinkPhrase } from "@/lib/designLink";
import { SHOP_PAUSED_LINE, SHOP_PAUSED_MESSAGE, shopHoursView, shopPaused } from "@/lib/shopHours";
import { FULFILMENT_LOCK_MESSAGE, isFulfilmentLockRefusal, needsFreshBasket } from "@/lib/requestFulfilment";
import { jobTicket, ticketIsCurrent, ticketIsThisAccount, type JobTicket } from "@/lib/jobTicket";
import { REORDER_SHEET_NOTE, reorderApplies, reorderSheet } from "@/lib/reorder";
import { SAMPLE_OFFER_NOTE, sampleOffer } from "@/lib/sampleFirst";
import { useBasketGroupTarget } from "@/store/basketGroup";
import { useCart } from "@/store/cart";
import { useJobFulfilment } from "@/store/jobFulfilment";
import { listingDraftKey, listingDraftNow, useListingDraft } from "@/store/listingDraft";
import { useReorderJob } from "@/store/reorderJob";
import { useListingQuote } from "@/store/listingQuote";
import { usePlatformSettings, useServiceFeeRateBps } from "@/store/platformSettings";

// A step that throws while drawing shows a way on instead of closing the app.
export { ListingErrorBoundary as ErrorBoundary } from "@/components/OrderFlowErrorBoundary";

const MAX_QUANTITY = 500;

/** Where the quantity starts: the least the shop will run, or one. */
function orderFloor(item: CatalogItem | null): number {
  return item?.minimumOrderQuantity ?? 1;
}

/**
 * GRIDGO's order sheet for one thing, filled in.
 *
 * Same reading as the preview a shop sees of its own listing in
 * gridgo-supplier: sample, price, ready-in, what to do before ordering, the
 * numbered steps, then the extras. The difference is that here the boxes tick
 * and the price moves — and the price it moves to is GRIDGO's, the shop figure
 * plus the live service fee, not the press's own rate. Whose press it is stays
 * GRIDGO's business: the eyebrow over the name says GRIDGO, because GRIDGO is
 * who the client is buying from.
 *
 * Nothing is pre-ticked. A sheet that opens with A5 already chosen shows a
 * price the client has not agreed to, and the whole point of the steps is that
 * the shop needs each answer before it can print. A reorder is the one
 * exception: the client gave those answers on the job they asked to repeat, and
 * the sheet says they are carried.
 *
 * The one yellow control in the whole match-and-configure flow is at the bottom
 * of this screen, because this is where a client commits to something.
 */
export default function ListingScreen() {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const { itemId, lineId, sample: sampleParam, replaces, quantity: quantityParam } = useLocalSearchParams<{
    itemId?: string;
    /** Present when reopening a basket row to change it. */
    lineId?: string;
    /** "1" when the client came to order a sample first (gridgo-api#222). */
    sample?: string;
    /** A rejected sample's draft that a new sample replaces. */
    replaces?: string;
    /** The batch size a new sample starts from. */
    quantity?: string;
  }>();
  const stackHeader = width < 350 || fontScale > 1.3;
  const sampleFirst = sampleParam === "1" && !lineId;

  const cart = useCart((state) => state.cart);
  const run = useCart((state) => state.run);
  const adopt = useCart((state) => state.adopt);
  const warmCart = useCart((state) => state.warm);
  const startOver = useCart((state) => state.startOver);
  const reloadCart = useCart((state) => state.load);
  const jobFulfilment = useJobFulfilment((state) => state.choice);
  const editing = lineId ? cart?.lines.find((line) => line.id === lineId) ?? null : null;
  // Answers given and not yet added come back after a crash's "Try again" or
  // a step away (`store/listingDraft.ts`). Read once: it is where this visit starts.
  const draftKey = listingDraftKey(itemId, lineId);
  const [recovered] = useState(() => listingDraftNow(draftKey, useReorderJob.getState().job?.id));

  const [item, setItem] = useState<CatalogItem | null>(
    () =>
      listingNow(itemId) ??
      (isFullListing(editing?.listing) && listingTrusted(itemId) ? editing.listing : null),
  );
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<ListingSelection>(() => recovered?.selection ?? {});
  const [tableAxes, setTableAxes] = useState<Record<string, TableAxisSelection>>({});
  const [quantity, setQuantity] = useState(() => recovered?.quantity ?? startingQuantity(quantityParam));
  // How big it is. Only three of the six pricing units ask for this, and the
  // listing itself decides which — a client ordering flyers never sees it.
  const [measured, setMeasured] = useState<MeasurementDraft>(() => recovered?.measured ?? EMPTY_MEASUREMENT);
  // What the options cannot say, one note per item (report F9FCD485).
  const [note, setNote] = useState(() => recovered?.note ?? "");
  // How the file sits on the paper, for a product whose shop offers the
  // choice (gridgo-client#245). Never preselected.
  const [layout, setLayout] = useState<PrintLayoutCode | null>(() => recovered?.layout ?? null);
  const [showMissing, setShowMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // A sample is ordered on its own: a basket with things in it is asked about first.
  const [sampleAside, setSampleAside] = useState(false);
  const feeRate = useServiceFeeRateBps();
  const loadSettings = usePlatformSettings((state) => state.load);
  useTourScreen("listing", item != null && !error);

  const loadSequence = useRef(0);
  const viewedListing = useRef<string | null>(null);
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  const pageOffset = useRef(0);
  const fieldLocalY = useRef<Partial<Record<ListingProblemKey, number>>>({});
  const groupContainerY = useRef<Record<string, number>>({});
  const measureInputRefs = useRef<Partial<Record<ListingProblemKey, TextInput | null>>>({});
  const registerMeasureInput = useCallback(
    (key: "measure:width" | "measure:height" | "measure:length", node: TextInput | null) => {
      measureInputRefs.current[key] = node;
    },
    [],
  );
  const load = useCallback(() => {
    const sequence = ++loadSequence.current;
    if (!itemId) return;
    const cached = listingNow(itemId);
    const listing = takeListing(itemId).then((read) => {
      if (sequence !== loadSequence.current) return;
      setItem(read);
      setError(null);
      if (viewedListing.current !== itemId) {
        viewedListing.current = itemId;
        void api.recordFunnel({ kind: "listing_viewed", listingId: itemId });
      }
    }).catch((e) => {
      if (sequence !== loadSequence.current) return;
      // A failed refresh must not blank a sheet the match already painted.
      if (listingNow(itemId) || cached) return;
      setItem(null);
      setError(
        userFacingError(
          e,
          "GRIDGO could not open this listing. It may have been taken down — go back and pick another.",
        ),
      );
    });
    const settings = loadSettings({ refresh: true }).catch(() => {
      // Keep the shared cached rate, or wait on a skeleton if none is known.
    });
    return Promise.all([listing, settings]);
  }, [itemId, loadSettings]);

  useLiveRefresh(["catalog", "services", "settings"], load);

  // The sheet's photo links expire five minutes after the read. Coming back to
  // the app on an old read, or a photo failing on an expired link, reads the
  // listing again rather than latching "This photo will not load".
  const heldListings = useMemo(() => (item ? [item] : null), [item]);
  const rereadPhotos = useCallback(async () => {
    if (!itemId) return null;
    const fresh = await rereadListing(itemId);
    setItem(fresh);
    return [fresh];
  }, [itemId]);
  const onStalePhoto = usePhotoLinkRefresh(heldListings, rereadPhotos);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Invalidate the latest request on cleanup; this ref is a sequence counter, not a node.
    return () => { loadSequence.current++; };
  }, [load]);

  /*
    Get the basket out of the way while the client is still ticking options.

    "Add to my order" was two calls deep — create the basket, then put the line
    in it — and the first has nothing to do with anything chosen on this screen.
    Started here, it is long finished by the time anyone taps, so the tap costs
    one round trip and the button stops sitting on "Saving…". A second visit
    already holds a basket and this does nothing at all.
  */
  useEffect(() => {
    warmCart();
  }, [warmCart]);

  const reorderJob = useReorderJob((state) => state.job);
  // Backed out while an add was in the air: the line still lands, but going to
  // its Artwork step from here would replace whatever the client is on now.
  const sheetGone = useRef(false);
  useEffect(() => {
    sheetGone.current = false;
    return () => {
      sheetGone.current = true;
    };
  }, []);

  // The repeated job this sheet's answers came from, kept with its draft.
  const [carriedJobId, setCarriedJobId] = useState<number | null>(() => recovered?.reorderJobId ?? null);

  // Reopening a basket row starts from what was already answered on it, so a
  // client changing the paper does not have to pick the size again.
  const [restoredFrom, setRestoredFrom] = useState<{
    lineId?: string;
    itemId?: string;
  }>({});
  if (restoredFrom.lineId !== editing?.id || restoredFrom.itemId !== item?.id) {
    setRestoredFrom({ lineId: editing?.id, itemId: item?.id });
    setTableAxes({});
    if (recovered && item) {
      // The unfinished answers are newer than the saved line; only the floor
      // still applies, in case the shop raised it meanwhile.
      setQuantity((current) => Math.max(current, orderFloor(item)));
    } else if (editing && item) {
      const restored: ListingSelection = {};
      for (const group of item.optionGroups) {
        const chosen = group.options.find((option) => editing.optionIds.includes(option.id));
        if (chosen) restored[group.id] = chosen.id;
      }
      setSelection(restored);
      setQuantity(editing.quantity);
      setMeasured(toDraft(editing.measurement));
      setNote(editing.specialInstructions ?? "");
      setLayout(editing.printLayout ?? null);
    } else if (item) {
      // A reorder starts from what still applies on this listing, and asks for
      // the rest the usual way (`lib/reorder.ts`).
      // A job carried from Express brings its file only: the sheet asks everything as for anyone.
      const carried =
        !sampleFirst && reorderJob && reorderJob.from !== "express" && reorderApplies(reorderJob, item)
          ? reorderSheet(reorderJob.answers, item)
          : null;
      if (carried && reorderJob) {
        setSelection(carried.selection);
        if (carried.measured) setMeasured(carried.measured);
        if (carried.quantity != null || Object.keys(carried.selection).length) setCarriedJobId(reorderJob.id);
      }
      // A fresh sheet opens at the least the shop will run. Opening at one
      // with a note underneath let a quantity GRIDGO cannot price into the
      // basket, where it showed as "—" and a total of delivery alone.
      setQuantity((current) => Math.max(carried?.quantity ?? current, orderFloor(item)));
    }
  }

  // Held from the moment the sheet has its starting answers — for a basket
  // row, once the row itself has arrived, or a draft would hide what it saved.
  const keepDraft = useListingDraft((state) => state.keep);
  const started = item != null && restoredFrom.itemId === item.id && (!lineId || editing != null);
  useEffect(() => {
    if (draftKey && started) {
      keepDraft(draftKey, { selection, quantity, measured, note, layout, reorderJobId: carriedJobId });
    }
  }, [draftKey, started, keepDraft, selection, quantity, measured, note, layout, carriedJobId]);
  const dropDraft = () => {
    if (draftKey) useListingDraft.getState().drop(draftKey);
  };

  /**
   * Back to GRIDGO's pick for this job, or to the start of choosing what to
   * print.
   *
   * `navigate` rather than `push`: the match screen is already underneath this
   * one, and pushing a second copy would leave the client two backs from where
   * they think they are.
   */
  const goStep = (step: OrderStepId) => {
    if (step !== "shop") return;
    const flow = orderFlowNow();
    if (!flow) {
      router.navigate("/request/category");
      return;
    }
    router.navigate({
      pathname: "/request/match",
      params: { subcategory: flow.subcategoryCode, category: flow.categoryCode },
    });
  };

  /*
    GRIDGO prices the line as it is configured (`POST /me/catalog-quotes`,
    gridgo-api#132): tiers, size minimums and the fee all happen on the server,
    in its order. Asked again a beat after each change, once every required
    step is answered — GRIDGO quotes only a configuration it could print.
    Before that the bar shows the estimate it always did, at GRIDGO's client
    rates (`clientLineEstimateMinor`). A size not yet typed has no price.
  */
  const requestQuote = useListingQuote((state) => state.request);
  const resetQuote = useListingQuote((state) => state.reset);
  useEffect(() => resetQuote, [resetQuote]);
  const quoteAsk = useMemo(() => {
    if (!item || item.pricingUnit === "per_page") return null;
    const measuredNow = toMeasurement(measurementKind(item), measured);
    const input: api.CatalogQuoteInput | null =
      isSelectionComplete(item, selection) && isMeasurementComplete(item, measured)
      ? {
          catalogItemId: item.id,
          quantity,
          optionIds: selectedOptionIds(item, selection),
          measurement: measuredNow,
          structuredSpec: {
            size: boundValue(item, selection, "size"),
            material: boundValue(item, selection, "material"),
            finish: boundValue(item, selection, "finish"),
          },
        }
      : null;
    return { key: JSON.stringify([item.id, item.version, input]), input };
  }, [item, selection, quantity, measured]);
  useEffect(() => {
    if (quoteAsk) requestQuote(quoteAsk.key, quoteAsk.input);
  }, [quoteAsk, requestQuote]);
  /*
    A basket row reopened to change it already has its files, so GRIDGO can
    say what the options on screen would do to them before anything is saved
    (`GET /me/print-layout-check`). A new item has no file yet: the choice is
    asked here and checked on the artwork step.
  */
  const offered = offeredLayouts(item);
  const layoutFileIds = editing && offered.length ? attachmentFileIds(lineAttachments(editing)) : [];
  const probeKey =
    item && layoutFileIds.length
      ? JSON.stringify([item.id, selectedOptionIds(item, selection), layoutFileIds, layout])
      : null;
  const [probe, setProbe] = useState<{ key: string; check: PrintLayoutCheck | null } | null>(null);
  useEffect(() => {
    if (!probeKey || !item) return;
    let alive = true;
    const timer = setTimeout(() => {
      api
        .getPrintLayoutCheck({
          catalogItemId: item.id,
          optionIds: selectedOptionIds(item, selection),
          fileIds: layoutFileIds,
          layout,
        })
        .then((check) => {
          if (alive) setProbe({ key: probeKey, check });
        })
        .catch(() => {
          // Advice only: without it the saved line's check still reads on the artwork step.
          if (alive) setProbe({ key: probeKey, check: null });
        });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [probeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const layoutCheck = probe && probe.key === probeKey ? probe.check : null;

  const quoteStatus = useListingQuote((state) =>
    quoteAsk && state.key === quoteAsk.key ? state.status : "pending",
  );
  const quoted = useListingQuote((state) =>
    quoteAsk && state.key === quoteAsk.key ? state.quote : null,
  );

  if (error) {
    return (
      <Screen edges={["bottom"]}>
        <ErrorScreenState
          label="This listing did not open"
          body={error}
          onRetry={() => void load()}
        />
      </Screen>
    );
  }

  if (!item) {
    return (
      <Screen edges={["bottom"]}>
        <StepTrailBar current="listing" onStep={goStep} showCaption={false} />
        <View
          className="gg-page gap-4 pt-4"
          accessibilityRole="progressbar"
          accessibilityLabel="Opening the listing"
        >
          <SkeletonBlock className="h-56 w-full rounded-card" />
          <SkeletonLine width="w-2/3" height="h-7" />
          <SkeletonLine width="w-1/3" height="h-6" />
          <SkeletonLine width="w-full" />
        </View>
      </Screen>
    );
  }

  const specs = specGroups(item);
  const addOns = addOnGroups(item);
  const specSteps = specs.map((group) => {
    const model = tableChoiceModel(item, group);
    return { group, model, count: model ? tableAxisList(model).length : 1 };
  });
  const totalSpecSteps = specSteps.reduce((sum, entry) => sum + entry.count, 0);
  const complete = isSelectionComplete(item, selection);
  const paperGroup = paperGroupId(item);
  const advice = layoutAdvice(layoutCheck, {
    layout,
    listing: item,
    paperPicked: paperGroup ? Boolean(selection[paperGroup]) : true,
  });
  const shopUnit = unitPriceMinor(item, selection);
  const kind = measurementKind(item);
  // Page count comes from the artwork. The customer chooses copies here.
  const quantityCaption = kind === "pages"
    ? quantity === 1 ? "1 copy" : `${quantity} copies`
    : quantityLine(item, quantity);
  // The header's price of one, at GRIDGO's figures when the listing carries
  // them; an older payload is marked up from the shop's. For an Add products
  // listing with a complete pick, wait for the server quote rather than
  // summing base + modifier locally (which diverges under bracket fees).
  const quoteDrivesHeader = isAddProductsListing(item) && complete && kind !== "pages";
  const headerPending = quoteDrivesHeader && (quoteStatus === "pending" || quoteStatus === "idle");
  const clientUnit = quoteDrivesHeader
    ? quoteStatus === "priced"
      ? (quoted?.clientUnitRateMinor ?? null)
      : null
    : clientUnitDisplayMinor(item, selection);
  const headerSupplierUnit = quoteDrivesHeader
    ? quoteStatus === "unsupported"
      ? shopUnit
      : null
    : shopUnit;
  const measurement = kind === "pages" ? null : toMeasurement(kind, measured);
  // Only an API without the quote route falls back to working the line out
  // here (shop first, then GRIDGO's fee). Null — a measured listing with no
  // measurement, a refused configuration — is drawn as "—", never as zero,
  // because a zero in the price line reads as free.
  const shopTotal =
    quoteStatus === "unsupported" ? lineTotalMinor(item, quantity, measurement, shopUnit) : null;
  const estimate = complete ? null : clientLineEstimateMinor(item, quantity, measurement, selection);
  const shopEstimate = complete ? null : lineTotalMinor(item, quantity, measurement, shopUnit);
  // GRIDGO prices the whole line once every choice is made, and can land a centavo away.
  const estimated = kind !== "pages" && (estimate ?? shopEstimate) != null;
  const atMinimum = minimumApplies(item, measurement);
  const runMinimum = belowMinimumOrder(item, quantity);
  const uploads = fileFormats(item);
  const links = linkFormats(item);
  const summaryLine = listingSummaryLine(item);
  const pressTime = printTimeLine(item);
  const metaLine = summaryLine ?? pressTime;
  const minNote = minimumOrderNote(item);
  const capLine = printerCapLine(item);
  const hours = shopHoursView(item.shopHours);
  // Closed for now takes no new orders: GRIDGO would refuse the line at
  // checkout, so the sheet says so before the tap rather than after it.
  const paused = shopPaused(item.shopHours);
  const blocked = busy || paused;
  const sizeValue = boundValue(item, selection, "size");
  // Said before the tap, because GRIDGO refuses the line otherwise
  // (`printer_cap_exceeded`) and the client would learn it from an error.
  // Read from the typed width alone, so the warning lands as soon as the
  // width does rather than waiting on the height.
  const typedSize =
    kind === "area"
      ? { width: toMilli(measured.width) ?? undefined, height: toMilli(measured.height) ?? undefined }
      : measurement;
  const tooWide = printerWidthProblem(
    item,
    requestedWidthFeet(item, typedSize, selection, sizeValue),
    typedSize,
  );
  const problems = listingProblems({
    item,
    selection,
    tableAxes,
    layout,
    measured,
    quantity,
    note,
    offeredLayouts: offered,
    tooWide,
  });
  const shownProblems = showMissing ? problems : [];
  const groupError = (groupId: string) =>
    listingProblemMessage(shownProblems, `group:${groupId}`);
  const axisErrorFor = (groupId: string) => (axis: TableAxisKey) =>
    listingProblemMessage(shownProblems, `axis:${groupId}:${axis}`);

  // A listing picked on the match goes in by its pick token, so GRIDGO keeps
  // the job's date on the line through checkout. A basket row reopened to
  // change it has nothing to pick.
  const picked = editing ? null : matchSelectionFor(item.id);

  const lineInput = (mode: "batch" | "sample" = "batch") => ({
    ...(mode === "sample"
      ? { sample: true, ...(replaces ? { replacesSampleBatchId: replaces } : {}) }
      : {}),
    catalogItemId: item.id,
    ...(picked
      ? { matchRequestId: picked.matchRequestId, selectToken: picked.selectToken }
      : {}),
    optionIds: selectedOptionIds(item, selection),
    quantity,
    structuredSpec: {
      size: sizeValue,
      material: boundValue(item, selection, "material"),
      finish: boundValue(item, selection, "finish"),
    },
    measurement,
    // Only where the shop offers the choice: GRIDGO refuses it on any other.
    ...(offered.length ? { printLayout: layout } : {}),
    // Only when written: an API from before notes is never sent the field.
    ...(note.trim() ? { specialInstructions: note.trim() } : {}),
  });

  // The pick ran out or no longer fits — the token's fifteen minutes are up,
  // or the listing or its queue moved. Nothing was added; the match screen
  // asks again when the client goes back to it.
  const staleMatch = (e: unknown): boolean => {
    if (!picked || !isStaleMatchRefusal(e)) return false;
    markMatchSpent(picked.matchRequestId);
    setSaveError(STALE_MATCH_MESSAGE);
    return true;
  };

  const add = async (mode: "batch" | "sample" = "batch", basketAside = false) => {
    if (busy || paused) return;
    const blocking = firstListingProblem({
      item,
      selection,
      tableAxes,
      layout,
      measured,
      quantity,
      note,
      offeredLayouts: offered,
      tooWide,
    });
    if (blocking) {
      setShowMissing(true);
      setSaveError(null);
      const local = fieldLocalY.current[blocking.key];
      if (local != null) {
        scrollRef.current?.scrollTo?.({
          y: listingProblemScrollY(pageOffset.current + local),
          animated: !reducedMotion,
        });
      }
      if (isMeasureProblemKey(blocking.key)) {
        measureInputRefs.current[blocking.key]?.focus();
      }
      return;
    }
    // A sample goes into a basket of its own. One already holding things is
    // set aside only once the client says so (the same ask a quote makes).
    const sampling = mode === "sample" && !editing;
    if (sampling && !basketAside && (useCart.getState().cart?.lines.length ?? 0) > 0) {
      setSampleAside(true);
      return;
    }
    setSampleAside(false);
    setBusy(true);
    setSaveError(null);
    const ticket = jobTicket();
    try {
      const { optionIds, structuredSpec } = lineInput();
      if (editing) {
        // Empty clears a note the line had; a line that never had one is left alone.
        const noteChange =
          note.trim() !== (editing.specialInstructions ?? "") ? { specialInstructions: note.trim() } : {};
        const layoutChange = offered.length ? { printLayout: layout } : {};
        const updated = await run((cartId) =>
          api.updateCartLine(cartId, editing.id, { optionIds, quantity, structuredSpec, measurement, ...noteChange, ...layoutChange }),
        );
        setBusy(false);
        if (!stillThisJob(updated, ticket)) return;
        adopt(updated);
        dropDraft();
        if (!sheetGone.current) router.back();
        return;
      }
      if (sampling && basketAside) {
        // The basket on this phone is replaced; the old one stays on GRIDGO untouched.
        const basket = await api.createCart();
        leaveForArtwork(await api.addCartLine(basket.id, lineInput("sample")), ticket);
        return;
      }
      // An emptied basket still carries the way its old lines were travelling.
      // A job chosen another way goes into a fresh basket rather than being
      // refused (#158).
      const fresh = picked && needsFreshBasket(useCart.getState().cart, useJobFulfilment.getState().choice);
      const updated = fresh
        ? await startOver((cartId) => api.addCartLine(cartId, lineInput(mode)))
        : await run((cartId) => api.addCartLine(cartId, lineInput(mode)));
      leaveForArtwork(updated, ticket);
    } catch (e) {
      // Refused after the client moved on: nothing to tell them, nothing to retry.
      if (!ticketIsCurrent(ticket)) return;
      // The basket travels another way than this job was matched for. Empty,
      // it simply gives way to a new one; with something in it, everything in
      // one order travels together, so the client is told how to go on.
      if (!editing && isFulfilmentLockRefusal(e)) {
        await reloadCart();
        if (!ticketIsCurrent(ticket)) return;
        if (!(useCart.getState().cart?.lines.length ?? 0)) {
          try {
            leaveForArtwork(await startOver((cartId) => api.addCartLine(cartId, lineInput(mode))), ticket);
          } catch (retry) {
            if (!staleMatch(retry)) {
              setSaveError(userFacingError(retry, "GRIDGO could not add this to your order. Try again."));
            }
          }
          return;
        }
        setSaveError(FULFILMENT_LOCK_MESSAGE);
        return;
      }
      if (staleMatch(e)) return;
      // The shop changed which layouts it prints while this was open: read the
      // listing again and ask afresh, with nothing ticked.
      if (e instanceof ApiError && e.message === "print_layout_not_supported") {
        setLayout(null);
        void load();
      }
      // Only a request that never reached GRIDGO is worded as a connection
      // problem, and `userFacingError` says that itself. An answer GRIDGO did
      // give must not be blamed on the phone's signal.
      setSaveError(userFacingError(e, "GRIDGO could not add this to your order. Try again."));
    } finally {
      setBusy(false);
    }
  };

  // The client can leave while this is in the air. A line added for this account
  // is still in its basket, but the screens and the job have moved on, so nothing
  // here may navigate or write to them. Another account's basket is not adopted.
  const stillThisJob = (updated: api.Cart, ticket: JobTicket): boolean => {
    if (ticketIsCurrent(ticket)) return true;
    const held = useCart.getState().cartId;
    if (ticketIsThisAccount(ticket) && (!held || held === updated.id)) adopt(updated);
    return false;
  };

  // Leave as soon as the line exists. Compact add is the basket; a fat
  // re-hydrate or photo signing is what kept the control on "Saving…".
  const leaveForArtwork = (updated: api.Cart, ticket: JobTicket) => {
    const added = updated.lines.at(-1);
    if (!added?.id) {
      throw new Error("GRIDGO did not return the new line.");
    }
    setBusy(false);
    if (!stillThisJob(updated, ticket)) return;
    // The add answers with a compact listing stub; hold this sheet so the
    // line is drawn from it, whatever emptied the cache while the add ran.
    if (item) holdSheetListing(item);
    adopt(updated);
    dropDraft();
    // This job's line: cancelling the job from the match takes it back out.
    recordJobLine(ticket.generation, added.id);
    // Added: an "add more from Shop A" errand is done.
    useBasketGroupTarget.getState().clear();
    // A repeated job's artwork goes onto the line it just became.
    const job = useReorderJob.getState().job;
    if (job && !editing && !sampleFirst && item && reorderApplies(job, item)) {
      useReorderJob.getState().update(job.id, { lineId: added.id });
    }
    if (!sheetGone.current) router.replace({ pathname: "/request/artwork", params: { lineId: added.id } });
  };

  // A job matched for pick-up is not delivered; the footer says what it is.
  const pickingUp = !editing && jobFulfilment?.fulfillmentMode === "pickup";

  // "Order a sample first" (gridgo-api#222): beside the order button whenever
  // the shop offers one, and leading when the client came for a sample.
  const offer = editing ? null : sampleOffer(item);
  const samplePrice = offer ? gridgoPriceLabel(offer.supplierMinor, feeRate, offer.clientMinor) : null;
  const sampleLeads = offer != null && sampleFirst;
  const sampleGone = sampleFirst && offer == null && !editing;
  const primaryLabel = busy
    ? "Saving…"
    : editing
      ? "Save this change"
      : sampleLeads
        ? `Order a sample · ${samplePrice}`
        : "Add to my order";

  return (
    <Screen edges={["bottom"]}>
      {/* Fixed under the header: the trail is how a client gets back, so it
          must not scroll away with the sheet it is describing. */}
      <StepTrailBar current="listing" onStep={goStep} showCaption={false} />

      {/*
        Keyboard-aware rather than plain, because a measured listing asks the
        client to type a size. Not `FormScreen`: the commit bar has to stay
        outside the scroll — it is what shows the running total while the sheet
        is being filled in, and inside the scroll it would leave with it.
      */}
      <KeyboardAwareScrollView
        ref={scrollRef}
        className="gg-screen"
        overScrollMode="never"
        contentContainerClassName="pb-8"
        bottomOffset={KEYBOARD_CARET_GAP}
        keyboardShouldPersistTaps="handled"
      >
        {item.photos.length > 1 ? (
          <ListingGallery photos={item.photos} name={item.name} onStale={onStalePhoto} />
        ) : null}

        <View
          className="gg-page pt-3"
          testID="listing-page"
          onLayout={(event) => {
            pageOffset.current = event.nativeEvent.layout.y;
          }}
        >
          {/* A single photo should share the first viewport with the choices.
              Keep a full gallery when the client can browse multiple photos. */}
          <View className={stackHeader ? "gap-3" : "flex-row items-start gap-3"}>
            {item.photos.length === 1 ? (
              <View className={stackHeader ? "w-28" : "w-24"}>
                <ListingGallery compact photos={item.photos} name={item.name} onStale={onStalePhoto} />
              </View>
            ) : null}
            <View className={stackHeader ? "w-full" : "min-w-0 flex-1"}>
              <Text className="text-overline text-text-secondary">GRIDGO</Text>
              <Text accessibilityRole="header" className="text-h2 text-text-primary">{item.name}</Text>

              {/* GRIDGO's price for one unit as configured — the shop's figure
                  plus GRIDGO's charge, never the shop's figure on its own. */}
              <View testID="listing-unit-price" className="mt-1 flex-row flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                <GridgoPrice
                  clientMinor={clientUnit}
                  supplierMinor={headerSupplierUnit}
                  pending={headerPending}
                  className="text-h3 text-text-primary"
                  waitingWidth="w-28"
                />
                <Text className="text-body text-text-secondary">{unitLine(item)}</Text>
              </View>
              {metaLine ? (
                <Text className="mt-1 text-body text-text-secondary">{metaLine}</Text>
              ) : null}
              {/* The widest this press goes. A peer of the press-time line: both are
                  facts about the press a client plans the job around. */}
              {capLine ? (
                <Text className="mt-1 text-body text-text-secondary">{capLine}</Text>
              ) : null}
              {/* Whether the shop is open, from GRIDGO's read. Closed tonight still
                  takes the order — the ready-by waits for it to open. */}
              {hours ? (
                <View className="mt-2">
                  <ShopHoursLine view={hours} />
                </View>
              ) : null}
              {item.photos.length === 0 ? (
                <Text className="mt-1 text-caption text-text-secondary">No sample photo</Text>
              ) : null}
            </View>
          </View>

          {item.description ? (
            <Text className="mt-3 text-body text-text-secondary">{item.description}</Text>
          ) : null}

          {item.prepSteps.length ? (
            <View className="mt-8 gap-3">
              <Text className="text-overline text-text-muted">BEFORE YOU ORDER</Text>
              <View className="gg-panel gap-4">
                {item.prepSteps.map((step, position) => (
                  <View key={step.id} className="flex-row gap-3">
                    <Text className="text-body font-bold text-text-muted">
                      {position + 1}
                    </Text>
                    <View className="min-w-0 flex-1 gap-1">
                      <Text className="text-body font-medium text-text-primary">
                        {step.title}
                      </Text>
                      {step.body ? (
                        <Text className="text-caption text-text-secondary">{step.body}</Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {carriedJobId != null ? (
            <Text className="mt-6 text-body text-text-secondary">{REORDER_SHEET_NOTE}</Text>
          ) : null}

          {specSteps.map(({ group, model }, index) => {
            const stepStart =
              1 + specSteps.slice(0, index).reduce((sum, entry) => sum + entry.count, 0);
            if (model) {
              const currentAxes = sanitizeAxisSelection(
                model,
                tableAxes[group.id] ?? axisSelectionFromOption(model, selection[group.id]),
              );
              return (
                <View
                  key={group.id}
                  className="mt-5"
                  testID={`listing-field-group:${group.id}`}
                  collapsable={false}
                  onLayout={(event) => {
                    const y = event.nativeEvent.layout.y;
                    groupContainerY.current[group.id] = y;
                    fieldLocalY.current[`group:${group.id}`] = y;
                  }}
                >
                  <TableOptionPicker
                    model={model}
                    stepStart={stepStart}
                    axes={currentAxes}
                    selectedOptionId={selection[group.id]}
                    axisError={axisErrorFor(group.id)}
                    onAxisLayout={(axis, y) => {
                      fieldLocalY.current[`axis:${group.id}:${axis}`] =
                        (groupContainerY.current[group.id] ?? 0) + y;
                    }}
                    onPickAxis={(axis, key) => {
                      const pickedAxis = pickTableAxis(model, currentAxes, axis, key);
                      setTableAxes((current) => ({ ...current, [group.id]: pickedAxis.next }));
                      setSelection((current) => {
                        const next = { ...current };
                        if (pickedAxis.optionId) next[group.id] = pickedAxis.optionId;
                        else delete next[group.id];
                        return next;
                      });
                    }}
                    onClearUnavailable={() => {
                      setTableAxes((current) => ({ ...current, [group.id]: EMPTY_AXIS_SELECTION }));
                      setSelection((current) => {
                        const next = { ...current };
                        delete next[group.id];
                        return next;
                      });
                    }}
                  />
                </View>
              );
            }
            return (
              <View
                key={group.id}
                className="mt-5"
                testID={`listing-field-group:${group.id}`}
                collapsable={false}
                onLayout={(event) => {
                  fieldLocalY.current[`group:${group.id}`] = event.nativeEvent.layout.y;
                }}
              >
                <OptionGroupPicker
                  group={group}
                  priceUnit={unitLine(item)}
                  step={stepStart}
                  selectedId={selection[group.id]}
                  error={groupError(group.id)}
                  onSelect={(optionId) =>
                    setSelection((current) => {
                      const next = { ...current };
                      if (optionId) next[group.id] = optionId;
                      else delete next[group.id];
                      return next;
                    })
                  }
                />
              </View>
            );
          })}

          {/* How the file sits on the paper: only where the shop offers the choice. */}
          {offered.length ? (
            <View
              className="mt-8 gap-3"
              testID="listing-field-layout"
              collapsable={false}
              onLayout={(event) => {
                fieldLocalY.current.layout = event.nativeEvent.layout.y;
              }}
            >
              <PrintLayoutChoice
                layouts={offered}
                selected={layout}
                onSelect={setLayout}
                step={totalSpecSteps + 1}
                disabled={busy}
                scaleNote={advice.scale}
                error={listingProblemMessage(shownProblems, "layout")}
              />
              {editing && layoutFileIds.length ? (
                <PrintLayoutPreview
                  check={layoutCheck}
                  layout={layout}
                  previewFileId={editing.artworkPreviewFileId}
                  advice={advice}
                  onSwitchPaper={(paper) => {
                    const group = item.optionGroups.find((entry) => entry.options.some((option) => option.id === paper.optionId));
                    if (group) setSelection((current) => ({ ...current, [group.id]: paper.optionId }));
                  }}
                />
              ) : (
                <Text className="text-caption text-text-muted">{LAYOUT_NEEDS_FILE}</Text>
              )}
            </View>
          ) : null}

          {/* Right under the choices it explains: what the options cannot say. */}
          <View
            className="mt-5"
            testID="listing-field-note"
            collapsable={false}
            onLayout={(event) => {
              fieldLocalY.current.note = event.nativeEvent.layout.y;
            }}
          >
            <SpecialInstructionsField
              value={note}
              onChange={setNote}
              disabled={busy}
              invalid={Boolean(listingProblemMessage(shownProblems, "note"))}
              subcategoryCode={item?.subcategoryCode ?? null}
            />
          </View>

          {/* A width read from a size option rather than typed. A measured
              listing says this under its own fields instead. */}
          {tooWide && kind === "none" ? (
            <View className="mt-6">
              <PrinterWidthWarning problem={tooWide} />
            </View>
          ) : null}

          {addOns.length ? (
            <View className="mt-5 gap-5">
              {addOns.map((group) => (
                <View
                  key={group.id}
                  testID={`listing-field-group:${group.id}`}
                  collapsable={false}
                  onLayout={(event) => {
                    fieldLocalY.current[`group:${group.id}`] = event.nativeEvent.layout.y;
                  }}
                >
                  <OptionGroupPicker
                    group={group}
                    priceUnit={unitLine(item)}
                    step={null}
                    selectedId={selection[group.id]}
                    error={groupError(group.id)}
                    onSelect={(optionId) =>
                      setSelection((current) => {
                        const next = { ...current };
                        if (optionId) next[group.id] = optionId;
                        else delete next[group.id];
                        return next;
                      })
                    }
                  />
                </View>
              ))}
            </View>
          ) : null}

          {/*
            How big it is, asked only where the shop prices by size. It sits
            above the quantity because the two mean different things here and
            reading them the other way round invites the classic mistake: a
            client who puts 15 in the quantity because the banner is 15 square
            feet buys fifteen banners.
          */}
          {kind !== "none" && kind !== "pages" ? (
            <View
              className="mt-10 gap-3"
              testID="listing-field-measure"
              collapsable={false}
              onLayout={(event) => {
                const y = event.nativeEvent.layout.y;
                fieldLocalY.current["measure:width"] = y;
                fieldLocalY.current["measure:height"] = y;
                fieldLocalY.current["measure:length"] = y;
              }}
            >
              <Text className="text-overline text-text-muted">
                HOW BIG
              </Text>
              <MeasurementFields
                kind={kind}
                unit={item.measureUnit}
                draft={measured}
                onChange={setMeasured}
                errors={{
                  width: listingProblemMessage(shownProblems, "measure:width"),
                  height: listingProblemMessage(shownProblems, "measure:height"),
                  length: listingProblemMessage(shownProblems, "measure:length"),
                }}
                onInputRef={registerMeasureInput}
              />
              {measurement ? (
                <Text className="text-body text-text-secondary">
                  {measurementSummary(item, measurement)}
                </Text>
              ) : (
                <Text className="text-body text-text-secondary">
                  {measurementPrompt(kind, item.measureUnit)}
                </Text>
              )}
              {tooWide ? (
                <PrinterWidthWarning problem={tooWide} />
              ) : kind === "area" && printerCapFeet(item) != null ? (
                <Text className="text-caption text-text-muted">
                  The first number is the width — up to {printerCapFeet(item)} ft on this
                  printer.
                </Text>
              ) : null}
              {atMinimum ? (
                <Text className="text-caption text-text-muted">
                  This shop charges a minimum of{" "}
                  {kind === "area"
                    ? `${fromMilli(item.minimumWidthMilli)} × ${fromMilli(item.minimumHeightMilli)} ${unitWord(item.measureUnit)}`
                    : `${fromMilli(item.minimumLengthMilli)} ${unitWord(item.measureUnit)}`}
                  , so that is what this is priced at. A smaller job uses the same material.
                </Text>
              ) : null}
            </View>
          ) : null}

          <View
            className="mt-6 gap-3"
            testID="listing-field-quantity"
            collapsable={false}
            onLayout={(event) => {
              fieldLocalY.current.quantity = event.nativeEvent.layout.y;
            }}
          >
            <Text className="text-overline text-text-secondary">{kind === "pages" ? "COPIES" : "HOW MANY"}</Text>
            <Stepper
              value={quantity}
              min={orderFloor(item)}
              onChange={setQuantity}
              caption={quantityCaption}
              error={listingProblemMessage(shownProblems, "quantity")}
            />
            {!listingProblemMessage(shownProblems, "quantity") &&
            (minNote || orderFloor(item) > 1) ? (
              <Text
                className={
                  runMinimum ? "text-caption text-warning" : "text-caption text-text-muted"
                }
              >
                {minNote ?? `This shop takes orders of ${orderFloor(item)} and up.`}
              </Text>
            ) : null}
          </View>

          <View className="mt-6 gap-2">
            <Text className="text-overline text-text-muted">SEND YOUR ARTWORK AS</Text>
            {uploads.length ? (
              <Text className="text-body text-text-secondary">
                Upload {formatSentence(uploads)}.
              </Text>
            ) : null}
            {designLinkPhrase(links) ? (
              <Text className="text-body text-text-secondary">
                {uploads.length ? "Or paste" : "Paste"} {designLinkPhrase(links)} on the next step.
                GRIDGO checks that anyone with the link can open it.
              </Text>
            ) : links.length ? (
              <Text className="text-body text-text-secondary">
                Or send {formatSentence(links)}. Operations will ask you for it.
              </Text>
            ) : null}
            {!uploads.length && !links.length ? (
              <Text className="text-body text-text-secondary">
                GRIDGO has not published what artwork this takes. Operations will ask you for
                it.
              </Text>
            ) : null}
          </View>
        </View>
      </KeyboardAwareScrollView>

      {/*
        The commit bar. It stays on screen because the sheet is longer than a
        phone and the running total is the thing a client keeps checking as they
        tick — scrolling back to the top to see what it costs is how people lose
        track of what they picked.
      */}
      <TourTarget step="listing" className="border-t border-outline bg-surface px-4 pb-2 pt-3">
        <View testID="listing-printing" className="flex-row items-baseline justify-between gap-3">
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-body text-text-secondary">{sampleLeads ? "Your batch" : estimated ? "Estimated print" : "Printing"}</Text>
            <Text className="text-caption text-text-muted">
              {quantityCaption}
              {measurement ? ` · ${measurementSummary(item, measurement)}` : ""}
            </Text>
          </View>
          {kind === "pages" ? (
            <Text className="max-w-48 text-right text-body text-text-secondary">
              Total after artwork
            </Text>
          ) : (
          <GridgoPrice
            clientMinor={!complete ? estimate : quoteStatus === "priced" ? quoted?.clientLineSubtotalMinor : null}
            supplierMinor={!complete && estimate == null ? shopEstimate : shopTotal}
            pending={complete && (quoteStatus === "pending" || quoteStatus === "idle")}
            className="text-h3 text-text-primary"
            waitingWidth="w-24"
          />
          )}
        </View>

        <PrimaryButton
          label={primaryLabel}
          accessibilityLabel={editing ? "Save this change" : sampleLeads ? "Order a sample" : "Add to my order"}
          disabled={blocked}
          onPress={() => void add(sampleLeads ? "sample" : "batch")}
          className="mt-3"
        />

        {offer ? (
          <View className="mt-2 gap-1">
            <SecondaryButton
              label={sampleLeads ? "Add the full batch instead" : `Order a sample first · ${samplePrice}`}
              disabled={blocked}
              onPress={() => void add(sampleLeads ? "batch" : "sample")}
            />
            <Text className="text-center text-caption text-text-muted">{SAMPLE_OFFER_NOTE}</Text>
          </View>
        ) : null}

        <Text
          className={
            saveError
              ? "mt-2 text-center text-caption text-error"
              : paused || sampleGone
                ? "mt-2 text-center text-caption text-warning"
                : "mt-2 text-center text-caption text-text-muted"
          }
        >
          {saveError
            ? saveError
            : paused
              ? editing
                ? SHOP_PAUSED_LINE
                : SHOP_PAUSED_MESSAGE
            : sampleGone
              ? "This shop no longer offers a sample of this product. You can still order the full batch."
            : pickingUp
                ? "You collect at GRIDGO Office. Checkout shows any pick-up fee."
                : "Delivery is added at checkout."}
        </Text>
        {saveError === STALE_MATCH_MESSAGE ? (
          <View className="mt-2">
            <SecondaryButton label="Back to the match" onPress={() => router.back()} />
          </View>
        ) : null}
      </TourTarget>

      <ConfirmDialog
        visible={sampleAside}
        question="Set your basket aside?"
        body={sampleAsideLine(useCart.getState().cart?.lines.length ?? 0)}
        confirmLabel="Order the sample"
        cancelLabel="Keep my basket"
        busy={busy}
        onConfirm={() => void add("sample", true)}
        onCancel={() => setSampleAside(false)}
      />
    </Screen>
  );
}

/** Where a fresh sheet's quantity starts: the batch a new sample carries on, else one. */
function startingQuantity(param: string | undefined): number {
  const value = Number(param);
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}

function sampleAsideLine(count: number): string {
  const items = count === 1 ? "1 item" : `${count} items`;
  return `Your basket has ${items}. A sample is ordered on its own, so the basket on this phone is replaced.`;
}

/**
 * The job is wider than this press prints.
 *
 * Icon, words and colour together, the same callout the artwork step uses for
 * a file that will print badly — a warning the client can act on in place.
 */
function PrinterWidthWarning({ problem }: { problem: PrinterWidthProblem }) {
  const colors = useThemeColors();
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLabel={`${problem.title}. ${problem.body}`}
      className="flex-row items-start gap-3 rounded-field border border-warning bg-surface p-3"
    >
      <View className="pt-0.5">
        <TriangleAlert size={16} color={colors.warning} strokeWidth={2} aria-hidden />
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-body font-medium text-text-primary">{problem.title}</Text>
        <Text className="text-caption text-text-secondary">{problem.body}</Text>
      </View>
    </View>
  );
}

/**
 * The one or two numbers a measured listing needs.
 *
 * Plain numeric fields rather than a stepper: a banner is 3.5 feet as readily
 * as 3, and a stepper forces a client to guess what one press is worth. The
 * unit is the shop's own and is stated beside the field rather than offered as
 * a choice — a shop that prices in feet does not want a number in millimetres,
 * and converting silently is how a 5-metre banner becomes a 5-foot one.
 */
function MeasurementFields({
  kind,
  unit,
  draft,
  onChange,
  errors,
  onInputRef,
}: {
  kind: MeasurementKind;
  unit: MeasureUnit | null;
  draft: MeasurementDraft;
  onChange: (next: MeasurementDraft) => void;
  errors?: Partial<Record<"width" | "height" | "length", string | null>>;
  onInputRef?: (
    key: "measure:width" | "measure:height" | "measure:length",
    node: TextInput | null,
  ) => void;
}) {
  if (kind === "length") {
    return (
      <MeasureInput
        value={draft.length}
        onChange={(length) => onChange({ ...draft, length })}
        suffix={unitWord(unit)}
        label="How long it is"
        error={errors?.length}
        inputRef={(node) => onInputRef?.("measure:length", node)}
      />
    );
  }
  return (
    <View className="flex-row items-start gap-3">
      <View className="min-w-0 flex-1">
        <MeasureInput
          value={draft.width}
          onChange={(width) => onChange({ ...draft, width })}
          suffix={unitWord(unit)}
          label="How wide it is"
          error={errors?.width}
          inputRef={(node) => onInputRef?.("measure:width", node)}
        />
      </View>
      <Text className="pt-3 text-body-lg text-text-muted">×</Text>
      <View className="min-w-0 flex-1">
        <MeasureInput
          value={draft.height}
          onChange={(height) => onChange({ ...draft, height })}
          suffix={unitWord(unit)}
          label="How tall it is"
          error={errors?.height}
          inputRef={(node) => onInputRef?.("measure:height", node)}
        />
      </View>
    </View>
  );
}

function MeasureInput({
  value,
  onChange,
  suffix,
  label,
  wholeNumbers = false,
  error,
  inputRef,
}: {
  value: string;
  onChange: (next: string) => void;
  suffix: string;
  label: string;
  wholeNumbers?: boolean;
  error?: string | null;
  inputRef?: (node: TextInput | null) => void;
}) {
  const colors = useThemeColors();
  return (
    <View className="gap-2">
      <View className={error ? "gg-field flex-row items-center border-error" : "gg-field flex-row items-center"}>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={(text) =>
            // Only what a measurement can be made of. A stray letter here is a
            // field that silently reads as no size at all.
            onChange(text.replace(wholeNumbers ? /[^0-9]/g : /[^0-9.]/g, ""))
          }
          keyboardType={wholeNumbers ? "number-pad" : "decimal-pad"}
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={label}
          className="min-w-0 flex-1 text-body-lg text-text-primary"
          style={{ paddingStart: 16, paddingEnd: 8, includeFontPadding: false }}
        />
        <Text className="pe-4 text-body text-text-muted">{suffix}</Text>
      </View>
      {error ? (
        <Text accessibilityRole="alert" className="text-caption text-error">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Stepper({
  value,
  min = 1,
  onChange,
  caption,
  error,
}: {
  value: number;
  /** The least the shop will run; the minus stops here. */
  min?: number;
  onChange: (next: number) => void;
  caption: string;
  error?: string | null;
}) {
  const atMin = value <= min;
  const max = Math.max(MAX_QUANTITY, min);
  const atMax = value >= max;

  return (
    <View className={error ? "gap-2 rounded-field border border-error p-3" : "gap-2"}>
      <View className="flex-row items-center gap-4">
        <StepButton
          icon="minus"
          disabled={atMin}
          label="One fewer"
          onPress={() => onChange(Math.max(min, value - 1))}
        />
        <Text className="min-w-16 text-center text-h2 text-text-primary">{value}</Text>
        <StepButton
          icon="plus"
          disabled={atMax}
          label="One more"
          onPress={() => onChange(Math.min(max, value + 1))}
        />
      </View>
      <Text className="text-caption text-text-muted">
        {caption}
        {atMax ? ` · ${max} is the most you can order in one line` : ""}
      </Text>
      {error ? (
        <Text accessibilityRole="alert" className="text-caption text-error">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function StepButton({
  icon,
  disabled,
  label,
  onPress,
}: {
  icon: "minus" | "plus";
  disabled: boolean;
  label: string;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const Icon = icon === "minus" ? Minus : Plus;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      className={
        disabled
          ? "gg-btn-secondary gg-disabled h-11 w-11 px-0"
          : "gg-btn-secondary h-11 w-11 px-0"
      }
      style={({ pressed }) => (pressed && !disabled ? { opacity: 0.8 } : undefined)}
    >
      <Icon size={18} color={colors.textPrimary} strokeWidth={2.5} />
    </Pressable>
  );
}
