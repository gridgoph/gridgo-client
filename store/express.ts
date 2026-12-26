import { create } from "zustand";

import * as api from "@/lib/api";
import { artworkErrorMessage, artworkPickRefusal, normalizeFileName, wrongTypeRefusal } from "@/lib/artworkUpload";
import {
  changePrint,
  choicesKey,
  chooseA3Paper,
  defaultPrint,
  defaultPrintV2,
  EXPRESS_MAX_FILES,
  planPrint,
  previewKey,
  EXPRESS_TYPE_REFUSAL,
  expressFileProblem,
  expressLimitProblem,
  expressTypeProblem,
  sortExpressShops,
  type ExpressChoices,
  type ExpressFulfilment,
  type ExpressPlanType,
  type ExpressPrint,
  type ExpressShop,
  type ExpressShopSort,
  type ExpressWarningCode,
} from "@/lib/express";
import { discardPickerCopy } from "@/lib/expressPicker";
import { liveGeneration } from "@/lib/live";
import { EXPRESS_LINK_FIELD, EXPRESS_MAX_LINKS, withExpressLinks } from "@/lib/expressDesignLinks";
import { useDesignLink } from "@/store/designLink";
import { userFacingError } from "@/lib/copy";
import { FILE_FORMAT_NOT_ACCEPTED, fileFormatRefusalLine, refusedFile } from "@/lib/expressFileRefusal";
import type { PreparedAsset } from "@/lib/upload/compress";
import { EXPRESS_LIMIT_BYTES } from "@/lib/upload/limits";
import { isLocalRefusal, startUpload, uploadErrorCode } from "@/lib/upload/send";
import {
  COLOUR_MODE_OPTIONS,
  geometryKey,
  ORIENTATION_OPTIONS,
  orderProduct,
  PLAN_SIZES,
  PLAN_TYPES,
  previewFile,
  specKey,
} from "@/lib/expressPreview";
import { clearThumbCache } from "@/lib/expressPageThumbs";
import { VOUCHER_ON_ANYWAY, voucherNotKeptLine } from "@/lib/vouchers";
import { SAMPLE_FILE, SAMPLE_PLACE, SAMPLE_SHOP, sampleDraft } from "@/lib/expressGuide";
import { useExpressGuide } from "@/store/expressGuide";
import { useExpressShops } from "@/store/expressShops";
import { useNewTotals } from "@/store/newTotals";
import { useVouchers } from "@/store/vouchers";
import type { ReorderPrint } from "@/store/reorderJob";
import {
  apiErrorCode,
  A3_PICK_YOURSELF,
  NO_PRINTER_WITHIN_LIMIT,
  printerChoiceMissing,
  usesShopPrices,
} from "@/lib/whoPrints";
import { cardTotal, isAskPrice, isExpressUnavailable, isPricePending, mapSort, NO_FILTERS, paymentOpening, sortShops, type ExpressPaymentOpening, type MapFilters } from "@/lib/printerMap";
import {
  clampScanCopySheets,
  PAPER_ORIGINAL_FILE_ID,
  paperOriginalDefaultPrint,
  paperOriginalSyntheticFile,
  scanCopyRequestBody,
  scanCopyShopToExpressShop,
  type PaperOriginal,
} from "@/lib/scanCopy";

/** "printer" is "Who prints it?" — shown only when the API offers the printer choice. */
export type ExpressStep = "files" | "preview" | "printer" | "pay";

/**
 * Whether this API offers "Who prints it?" (gridgo-api B26328C8). Unknown until
 * the first `POST /express/shops` answers; an older API answers 404 and the flow
 * keeps today's three steps and shop sheet.
 */
export type WhoPrints = "unknown" | "on" | "off";

/** How long the Files step offers Undo after a file is removed. */
export const REMOVED_FILE_UNDO_MS = 6000;
/** Longer Undo window when a screen reader (TalkBack or VoiceOver) is on. */
export const REMOVED_FILE_UNDO_SCREEN_READER_MS = 15_000;

export function removedFileUndoMs(screenReaderEnabled: boolean): number {
  return screenReaderEnabled ? REMOVED_FILE_UNDO_SCREEN_READER_MS : REMOVED_FILE_UNDO_MS;
}

/**
 * The file the client last removed, kept so one stray tap on its X does not
 * cost the copies, pages and paper they had set. The file itself is still
 * stored on GRIDGO: removing it from an order deletes nothing.
 */
export type RemovedExpressFile = {
  file: api.StoredFile;
  print: ExpressPrint | null;
  /** Where it sat in the list. */
  index: number;
  /** It was the file Preview was showing. */
  wasActive: boolean;
  at: number;
};

export type ExpressUpload = {
  key: string;
  name: string;
  progress: number | null;
  error: string | null;
  /**
   * Refused for its size (over Express's 64 MB, or empty) before or as it was
   * sent: the same file would meet the same answer, so the row offers another
   * file rather than Try again.
   */
  refused?: boolean;
};

/** Where the client is: the point shops are measured from, and the drop-off when delivering. */
/** `measured`: read from the phone, so the map may draw it as "you are here"; a saved or pinned place is a pin. */
export type ExpressPlace = { lat: number; lng: number; label: string; addressId: string | null; measured?: boolean };

/** The client's own voucher choice is not on this draft, and why. `retry`: GRIDGO never answered, so asking again may work. */
type VoucherNote = { text: string; retry: boolean };

type DraftState =
  | { status: "idle" }
  | { status: "loading"; key: string }
  | { status: "ready"; key: string; draft: api.ExpressDraft; voucherNote?: VoucherNote | null }
  | { status: "error"; key: string; message: string; code: string | null };

type ExpressState = {
  step: ExpressStep;
  files: api.StoredFile[];
  /**
   * Design links sent beside the files (`lib/expressDesignLinks.ts`), each
   * proven public by the regular link check before it lands here.
   */
  links: api.ArtworkLink[];
  /** The Files step's "Paste a link" field is open. */
  linkOpen: boolean;
  uploads: ExpressUpload[];
  prints: ExpressPrint[];
  /** The file last removed on the Files step, while Undo is offered for it. */
  removed: RemovedExpressFile | null;
  /** The file the Preview step is showing. */
  activeFileId: string | null;
  fulfilment: ExpressFulfilment;
  place: ExpressPlace | null;
  /**
   * Who set `place` (precedence in lib/expressPlace.ts): the client
   * ("chosen": a tap, a saved place, a pin, a request's own place) or the
   * default ("default": the measured location, else the saved fallback).
   */
  placeSource: "chosen" | "default" | null;
  /** Counts the client's own place choices in this draft; a default never moves it. */
  placeChoice: number;
  /** This draft's generation: a reset starts a new one (hooks re-arm on it). */
  draftId: number;
  /** The phone's position is being read for the default place. */
  locating: boolean;
  /** Why no default place was found (location off, no saved place): said where the place is asked for. */
  placeNote: string | null;
  shops: ExpressShop[] | null;
  shopsError: string | null;
  sort: ExpressShopSort;
  supplierId: string | null;
  /** The card the client picked, kept even when a later sort no longer lists it. */
  chosenShop: ExpressShop | null;
  /**
   * The prints (`printsKey`) the chosen card was read for. A pick read for
   * other prints carries another price: Pay and the draft wait until a read
   * for these prints brings its card back. Null where no printer read made
   * the pick (an older GRIDGO, the sample, a repick): those are not bound.
   */
  chosenFor: string | null;
  whoPrints: WhoPrints;
  /** "Just print it" and how far GRIDGO may go for the fare. Null when the client picks the printer. */
  fareLimit: api.ExpressFareLimit | null;
  printerSort: api.ExpressPrinterSort;
  /** The map's Filters panel and its Verified / Open now chips; applied to the read on the phone. */
  printerFilters: MapFilters;
  shopsOnly: boolean;
  verifiedOnly: boolean;
  /** The last `POST /express/shops` answer, for the widening line and the fare bands. */
  printers: api.ExpressPrintersRead | null;
  /**
   * The prints `printers` was read for (`printsKey`). A read for other prints
   * is not this order's list: the step treats it as absent until the read for
   * these prints lands. Null where nothing recorded it.
   */
  printersFor: string | null;
  /**
   * Where `printers` was read from (`printerQuery`): the place, Pick up or
   * Deliver, and the sort. A read for another place is not this map's answer:
   * the step says it is still looking until this one lands (gridgo-client#546).
   * Null where nothing recorded it.
   */
  printersQuery: string | null;
  /**
   * The printer read for the map as it is asked now (`printerRequestKey`):
   * out, or failed with its reason. Null once it answered, or when nothing
   * was asked. A read for other inputs never lands here (gridgo-client#546).
   */
  printerRequest: PrinterRequest | null;
  printersLoading: boolean;
  /**
   * Whether the printer read is sent while files are still preparing
   * (`allowPendingPreviews`, gridgo-api#543). An API without it answers
   * `409 express_preview_pending`; then printers wait for the preview, as before.
   */
  shopsWhilePreparing: boolean;
  draft: DraftState;
  /** The choices the client ticked "Looks right" on; any change clears it. */
  tickedKey: string | null;
  /** A voucher the client chose by hand, re-applied to every new draft. */
  voucherId: string | null;
  voucherOff: boolean;
  /** Set once the order is placed, so the back guard lets the route go. */
  leaving: boolean;
  /**
   * How to order is drawing sample data on these screens (gridgo-client#441):
   * nothing uploads, no shop list or draft is read, and nothing can be placed.
   */
  sample: boolean;
  /**
   * Editing one person's own files for a group order (gridgo-client#451):
   * Files and Preview only. Nothing is priced here; GRIDGO works out the
   * share against the whole group once the files are saved.
   */
  group: { id: string } | null;
  /**
   * "Pick a shop myself" on a waiting accept-first request (DCF1099B): the
   * same files on "Who prints it?", and the chosen shop is sent the request
   * through the reroute route instead of a new order.
   */
  /**
   * Ask price sends still without a definitive answer (gridgo-api#530), by
   * the draft part of their body (files, place and shop): the exact body and
   * Idempotency-Key that went out, kept across step changes so a retry of
   * the same send is the same request, whatever was sent in between.
   */
  askSends: Record<string, { body: Parameters<typeof api.askExpressPrice>[0]; key: string }>;
  /** The shop the map's one send is out to right now (`claimMapSend`). */
  asking: string | null;
  /**
   * Checkouts GRIDGO has not answered for sure, by cart id (claimed at the
   * tap, in flight, or uncertain): any of them may be an order. Each leaves
   * only on its own answer in the Pay step.
   */
  checkouts: Record<string, CheckoutAttempt>;
  /** Where this Express attempt was opened from: the question, so "Order the regular way" removes it too. */
  openedFrom: "how-soon" | null;
  /** The product a plan card opened Express for, so "Order the regular way" orders that card. */
  planTarget: { category: string; subcategory: string } | null;
  /** Picking the next shop for a waiting request; `excluded` are shops already asked, kept off the map. */
  rerouteFor: {
    orderId: string;
    requestId: string;
    excluded?: string[];
    /** After a price discussion: GRIDGO lists this request's choices itself (`/express/reroute/shops`). */
    scoped?: boolean;
  } | null;
  /**
   * 2 is the one-screen Preview (CEB14BA0): every file prepared by
   * `POST /express/preview` and priced per page. 1 is the released whole-file
   * colour switch, kept for group files and for an API without the route.
   */
  printVersion: 1 | 2;
  /**
   * Opened from a Whiteprint or Digital Blueprint card (gridgo-client#505):
   * every file added opens as Plans of this type. Null opens as today.
   */
  planPreset: ExpressPlanType | null;
  /**
   * Whether this GRIDGO takes a plan's Portrait or Landscape (gridgo-client#512).
   * An API from before that answers `400 invalid_express_plan`; Plans then
   * print Auto, which still follows each page, and the forced choices lock.
   */
  planOrientation: boolean;
  /** Prepared results by `specKey`: a change of settings reads its own. */
  previews: Record<string, api.ExpressPreviewFile>;
  /**
   * Measured pages by `geometryKey`: a page's colour does not depend on the
   * colour mode, so Choose redraws from these while its own result is prepared.
   */
  measures: Record<string, api.ExpressPreviewPage[]>;
  previewError: string | null;
  /** The settings view, or every page's colour (a longer document opens here). */
  previewView: "settings" | "pages";
  /** "From" totals by `fromKey`: the cheapest near-you checkout total for those exact settings. */
  fromPrices: Record<string, FromPrice>;
  /** Paper original added on the Files step (Scan and copy). Null for normal digital orders. */
  paperOriginal: PaperOriginal | null;
  /** Optional YYYY-MM-DD when opened from "Plan it for later". Kept on paper-original drop-off. */
  scheduledDate: string | null;

  /** Fills the flow with the guide's sample file, shop and price. */
  startSample: () => void;
  setScheduledDate: (date: string | null) => void;
  addPaperOriginal: (size?: api.ScanCopyOriginalSize) => void;
  setPaperSize: (size: api.ScanCopyOriginalSize) => void;
  setPaperSheets: (sheets: number) => void;
  removePaperOriginal: () => void;

  leave: () => void;
  goTo: (step: ExpressStep) => void;
  /** Send one picked file. `size` is the picker's (or the file system's) byte count, when known. */
  upload: (asset: PreparedAsset, idempotencyKey?: string | null) => void;
  /** Send a failed row's file again: the same file, the same idempotency key. */
  retryUpload: (key: string) => void;
  addFile: (file: api.StoredFile) => void;
  addSavedFile: (fileId: string) => Promise<string | null>;
  /** Take a file off the order. It can be put back for `REMOVED_FILE_UNDO_MS` (`undoRemove`). */
  removeFile: (fileId: string) => void;
  /** Put the file `removeFile` last took off back where it was, with its print settings. */
  undoRemove: () => void;
  /** The Undo offer for this file ran out; a newer removal's offer is left alone. */
  forgetRemoved: (fileId: string) => void;
  dismissUpload: (key: string) => void;
  showFile: (fileId: string) => void;
  changePrint: (fileId: string, change: Partial<ExpressPrint>) => void;
  /** Answers the A3 file prompt: full-size A3 or shrink to fit A4 (gridgo-client#601). */
  chooseA3Paper: (fileId: string, choice: "a3" | "a4") => void;
  acceptWarning: (fileId: string, code: ExpressWarningCode) => void;
  setTicked: (ticked: boolean) => void;
  setFulfilment: (fulfilment: ExpressFulfilment) => void;
  /** The client's own choice: always wins, and outranks every later default. */
  setPlace: (place: ExpressPlace) => void;
  /** A default (lib/expressPlace.ts): never over a client choice; a measured point outranks the saved fallback. */
  adoptDefaultPlace: (place: ExpressPlace | null, note?: string | null) => void;
  setLocating: (locating: boolean) => void;
  loadShops: () => Promise<void>;
  setSort: (sort: ExpressShopSort) => void;
  chooseShop: (supplierId: string, card?: ExpressShop) => void;
  loadPrinters: () => Promise<void>;
  setFareLimit: (fareLimit: api.ExpressFareLimit) => void;
  setPrinterSort: (sort: api.ExpressPrinterSort) => void;
  setFilter: (filter: "shopsOnly" | "verifiedOnly", on: boolean) => void;
  setPrinterFilters: (filters: MapFilters) => void;
  /** An A3 shop declined or timed out: the same files, back on "Who prints it?". */
  startRepick: (order: Pick<api.Order, "fulfillmentMode" | "expressOrder">) => Promise<string | null>;
  /** A waiting accept-first request: the same files, to pick the next shop by hand. */
  startRequestPick: (
    order: Pick<api.Order, "id" | "fulfillmentMode" | "expressOrder">,
    place: ExpressPlace | null,
  ) => Promise<string | null>;
  refreshDraft: () => Promise<void>;
  /** Opens the flow on a group's files, filled in with what the caller already saved. */
  startGroupFiles: (groupId: string, saved: api.ExpressGroupFile[]) => Promise<string | null>;
  /** A past document again: its files and print settings on the Files step, priced and checked as new. */
  startReorder: (prints: ReorderPrint[]) => Promise<void>;
  adoptQuote: (cartId: string, quote: api.ExpressQuote) => void;
  /** Prepares the current prints (and polls while GRIDGO works). */
  /** `retry`: ask GRIDGO to prepare afresh the files it said it could not prepare. */
  preparePreview: (options?: { retry?: boolean }) => Promise<void>;
  /** The cheapest near-you total for these exact prints, read once per settings. */
  loadFromPrice: (prints: ExpressPrint[]) => Promise<void>;
  setPreviewView: (view: "settings" | "pages") => void;
  /** Opens the files the client adds next as Plans of this type (gridgo-client#505). */
  presetPlan: (planType: ExpressPlanType | null, target?: { category: string; subcategory: string } | null) => void;
  setOpenedFrom: (from: "how-soon" | null) => void;
  /** A checkout of this cart is going out now. */
  beginExpressCheckout: (cartId: string, at: number) => void;
  /**
   * It is an order now (`placed`); GRIDGO refused it for sure, or nothing left
   * the phone (`settled`); or the phone stopped waiting (`unknown`).
   */
  settleExpressCheckout: (cartId: string, outcome: "settled" | "placed" | "unknown") => void;
  /** Documents or Plans, for every file in the order. */
  setProduct: (product: ExpressPrint["product"]) => void;
  chooseVoucher: (voucherId: string | null) => void;
  /** A voucher change is going out for this draft, before its answer is known. */
  noteVoucherSent: (cartId: string, voucherId: string | null) => void;
  /** Prices these same choices again, with the voucher choice that did not reach GRIDGO. */
  retryVoucher: () => Promise<void>;
  addLink: (link: api.ArtworkLink) => string | null;
  removeLink: (link: api.ArtworkLink) => void;
  setLinkOpen: (open: boolean) => void;
  reset: () => void;
};

/** How long a "from" quote may stay out before it reads "Could not check". */
export const FROM_PRICE_LIMIT_MS = 30_000;

export type FromPrice =
  | { status: "loading" }
  | { status: "ready"; minor: number | null; opening?: ExpressPaymentOpening }
  | { status: "error" };

const handles = new Map<string, api.UploadHandle>();
/** Each row's picked file and idempotency key, kept so Try again never asks to pick it again. */
const pickedFiles = new Map<string, { asset: PreparedAsset; idempotencyKey: string | null }>();

function forgetPick(key: string) {
  discardPickerCopy(pickedFiles.get(key)?.asset.uri);
  pickedFiles.delete(key);
}

/** A second pick can interrupt an upload. Keep its cache pointer and retry key, never its bytes. */
export function activeExpressUploads() {
  return Array.from(handles.keys()).flatMap((key) => {
    const picked = pickedFiles.get(key);
    return picked?.idempotencyKey ? [{ asset: picked.asset, idempotencyKey: picked.idempotencyKey }] : [];
  });
}

let previewRead: AbortController | null = null;
/**
 * Short adaptive backoff while fast previews settle, then `PREVIEW_POLL_MS`
 * for every later poll (about two minutes total).
 */
export const PREVIEW_POLL_BACKOFF_MS = [150, 250, 400, 750] as const;
export const PREVIEW_POLL_MS = 1500;
export const PREVIEW_POLL_LIMIT = 80;
/** Said when the pages are still pending after every poll: the step offers Try again. */
export const PREVIEW_STALLED = "Your pages are taking longer than usual to prepare.";

/** Wait after poll `attempt` (0-based): 150, 250, 400, 750, then 1500 ms. */
export function previewPollDelayMs(attempt: number): number {
  return PREVIEW_POLL_BACKOFF_MS[attempt] ?? PREVIEW_POLL_MS;
}

export function waitForPreviewPoll(signal?: AbortSignal, delayMs = PREVIEW_POLL_MS) {
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, delayMs);
    if (signal?.aborted) finish();
    else signal?.addEventListener("abort", finish);
  });
}

let uploadSeq = 0;
let draftSeq = 0;

/** A checkout of one cart: `open` while its request is still out (or about to go). */
export type CheckoutAttempt = { at: number; open: boolean };
/** One Express flow, from opening to reset: a late answer checks it is still the flow that sent. */
let flowSeq = 0;

export function expressFlow(): number {
  return flowSeq;
}

/**
 * Claims the map's one send (Ask price or a priced pick), synchronously, so a
 * second tap finds it taken. Answers this flow's id, or null when a send is out.
 */
export function claimMapSend(supplierId: string): number | null {
  // Leaving: a send already landed and its screen is on the way, so the old map takes no other.
  const state = useExpress.getState();
  if (state.asking || state.leaving) return null;
  useExpress.setState({ asking: supplierId });
  return flowSeq;
}

/** Lets the claim go, unless the flow it belonged to is gone (a new flow owns the guard now). */
export function releaseMapSend(flow: number): void {
  if (flow === flowSeq) useExpress.setState({ asking: null });
}

/** Draft requests still out when the client left Express: their carts are discarded on arrival. */
const abandonedDraftSeqs = new Set<number>();

function discardLate(seq: number, cartId: string): boolean {
  if (!abandonedDraftSeqs.has(seq)) return false;
  abandonedDraftSeqs.delete(seq);
  void api.discardExpressDraft(cartId).catch(() => undefined);
  return true;
}

/**
 * Drafts that hold a voucher the client added, or may (the request went out).
 * GRIDGO refuses that voucher on every other draft until the one holding it is
 * discarded or 30 minutes pass, so each is kept here, past a reset, until
 * GRIDGO lets it go. `paying`: its checkout is out or unanswered, so it may be
 * an order and is never discarded.
 */
const voucherHolds = new Map<string, { owner: number; paying: boolean }>();
const releasing = new Map<string, Promise<void>>();
/** One more try after a request that did not land; the next draft, or leaving, tries again. */
const RELEASE_RETRY_MS = 1000;
/** The next price waits for this. Cut short it may still land, and asking again is the same request. */
const RELEASE_LIMIT_MS = 5000;
/** The voucher change last sent from the Pay step: it may still be out when its draft is replaced. */
let voucherSent: { cartId: string; voucherId: string | null } | null = null;

function holdVoucher(cartId: string): void {
  voucherHolds.set(cartId, { owner: liveGeneration(), paying: false });
}

/** GRIDGO answered no: asking again would meet the same answer. */
function refusedForSure(error: unknown): boolean {
  return error instanceof api.ApiError && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status);
}

async function releaseVoucherHold(cartId: string): Promise<void> {
  for (const last of [false, true]) {
    const hold = voucherHolds.get(cartId);
    if (!hold || hold.paying) return;
    // Another account signed in: this draft is not theirs to discard.
    if (hold.owner !== liveGeneration()) break;
    const limit = new AbortController();
    const timer = setTimeout(() => limit.abort(), RELEASE_LIMIT_MS);
    try {
      await api.discardExpressDraft(cartId, limit.signal);
      break;
    } catch (error) {
      if (refusedForSure(error)) break;
      if (last) return;
    } finally {
      clearTimeout(timer);
    }
    await new Promise((resolve) => setTimeout(resolve, RELEASE_RETRY_MS));
  }
  voucherHolds.delete(cartId);
}

/**
 * Discards the drafts that still hold the client's voucher, except one being
 * paid for. All of them only when the draft on screen is being replaced or
 * left; an answer about one cart (`only`) lets go of that cart alone.
 */
async function releaseVoucherHolds(only?: string): Promise<void> {
  const free = [...voucherHolds]
    .filter(([cartId, hold]) => !hold.paying && (only == null || cartId === only))
    .map(([cartId]) => cartId);
  await Promise.all(free.map((cartId) => {
    const running = releasing.get(cartId) ?? releaseVoucherHold(cartId).finally(() => releasing.delete(cartId));
    releasing.set(cartId, running);
    return running;
  }));
}

/**
 * The client's voucher choice, asked for on this draft. One retry when the line
 * dropped: asking twice is the same request. Not after a timeout: the price has
 * waited long enough, and the step offers Try again.
 */
async function carryVoucher(cartId: string, voucherId: string | null): Promise<api.CartVoucherResult> {
  const send = () => (voucherId ? api.applyCartVoucher(cartId, { voucherId }) : api.removeCartVoucher(cartId));
  try {
    return await send();
  } catch (error) {
    if (refusedForSure(error) || (error instanceof Error && error.name === "TimeoutError")) throw error;
    return send();
  }
}

/**
 * Leaving Express for the regular way (review of #564): the client's own
 * unplaced draft is discarded on GRIDGO, so a voucher it holds is released,
 * and a draft still being made is discarded when it lands. A group's cart, a
 * sample and a re-pick are never touched; a cart already checked out is
 * refused by GRIDGO and stays as it is (the switch waits for any payment).
 */
export function abandonExpressDraft(): void {
  const state = useExpress.getState();
  if (state.group || state.sample || state.rerouteFor) return;
  if (state.draft.status === "ready" && !voucherHolds.has(state.draft.draft.cartId)) {
    void api.discardExpressDraft(state.draft.draft.cartId).catch(() => undefined);
  } else if (state.draft.status === "loading") abandonedDraftSeqs.add(draftSeq);
  void releaseVoucherHolds();
}
let printersSeq = 0;
let printerRead: { key: string; controller: AbortController } | null = null;
const comparisons = new Map<string, AbortController>();

export function cancelFromPriceReads(): void {
  if (!comparisons.size) return;
  const fromPrices = { ...useExpress.getState().fromPrices };
  for (const [key, controller] of comparisons) {
    controller.abort();
    delete fromPrices[key];
  }
  comparisons.clear();
  useExpress.setState({ fromPrices });
}

function cancelPrinterRead(): void {
  printerRead?.controller.abort();
  printerRead = null;
  printersSeq++;
}
/** The body of the pending printer read already sent: a preview poll must not send it again. */
let pendingReadKey: string | null = null;

const INITIAL = {
  step: "files" as ExpressStep,
  files: [],
  links: [] as api.ArtworkLink[],
  linkOpen: false,
  uploads: [],
  removed: null as RemovedExpressFile | null,
  prints: [],
  activeFileId: null,
  fulfilment: "pickup" as ExpressFulfilment,
  place: null,
  placeSource: null as "chosen" | "default" | null,
  placeChoice: 0,
  draftId: 0,
  locating: false,
  placeNote: null as string | null,
  shops: null,
  shopsError: null,
  sort: "nearest" as ExpressShopSort,
  supplierId: null,
  chosenShop: null as ExpressShop | null,
  chosenFor: null as string | null,
  whoPrints: "unknown" as WhoPrints,
  // The client picks on the map (1A336F51); "Just print it" is gone from the screen.
  fareLimit: null as api.ExpressFareLimit | null,
  printerSort: "nearest" as api.ExpressPrinterSort,
  printerFilters: NO_FILTERS as MapFilters,
  shopsOnly: false,
  verifiedOnly: false,
  printers: null as api.ExpressPrintersRead | null,
  printersFor: null as string | null,
  printersQuery: null as string | null,
  printerRequest: null as PrinterRequest | null,
  printersLoading: false,
  shopsWhilePreparing: true,
  draft: { status: "idle" } as DraftState,
  tickedKey: null,
  voucherId: null,
  voucherOff: false,
  leaving: false,
  sample: false,
  group: null as { id: string } | null,
  rerouteFor: null as ExpressState["rerouteFor"],
  askSends: {} as ExpressState["askSends"],
  asking: null as string | null,
  checkouts: {} as Record<string, CheckoutAttempt>,
  openedFrom: null as "how-soon" | null,
  planTarget: null as { category: string; subcategory: string } | null,
  printVersion: 2 as 1 | 2,
  planPreset: null as ExpressPlanType | null,
  planOrientation: true,
  previews: {} as Record<string, api.ExpressPreviewFile>,
  measures: {} as Record<string, api.ExpressPreviewPage[]>,
  previewError: null as string | null,
  previewView: "settings" as "settings" | "pages",
  fromPrices: {} as Record<string, FromPrice>,
  paperOriginal: null as PaperOriginal | null,
  scheduledDate: null as string | null,
};

/** A prepared result for this print's exact settings, if GRIDGO has answered. */
export function previewFor(state: Pick<ExpressState, "previews">, print: ExpressPrint): api.ExpressPreviewFile | null {
  return state.previews[specKey(print)] ?? null;
}

/** Every file prepared (or failed to the original-file fallback): the map and draft can quote. */
export function previewsSettled(state: Pick<ExpressState, "previews" | "printVersion"> & { paperOriginal?: PaperOriginal | null }, prints: ExpressPrint[]): boolean {
  if (state.paperOriginal != null) return true;
  if (state.printVersion !== 2) return true;
  return prints.every((print) => {
    const status = previewFor(state, print)?.status;
    return status === "ready" || status === "failed";
  });
}

/** What a printer read is bound to: every file's print settings and copies. Sort, filters and place refresh in place. */
export function printsKey(prints: ExpressPrint[], paperOriginal?: PaperOriginal | null): string {
  if (paperOriginal) {
    return JSON.stringify(["scan_copy", paperOriginal.size, paperOriginal.sheets, paperOriginal.scheduledDate, prints.map((print) => [specKey(print), print.product, print.copies])]);
  }
  return JSON.stringify(prints.map((print) => [specKey(print), print.product, print.copies]));
}

export function preparationKey(prints: ExpressPrint[]): string {
  return JSON.stringify(prints.map(specKey));
}

/** The printer read, unless it was read for prints other than these (UX review of #529). */
/**
 * What a printer read is asked for, apart from the prints (`printersFor`):
 * the place, Pick up or Deliver, and the sort; a price discussion's own map
 * is its request. Null while there is nothing to read from.
 */
export function printerQuery(
  state: Pick<ExpressState, "place" | "fulfilment" | "printerSort" | "rerouteFor">,
): string | null {
  if (state.rerouteFor?.scoped) return `scoped:${state.rerouteFor.orderId}`;
  const where = placeBody(state);
  return where ? JSON.stringify([where, mapSort(state.printerSort)]) : null;
}

/** Whether `printers` answers the map as it is now asked (gridgo-client#546). */
export function printersAnswered(
  state: Pick<ExpressState, "printers" | "printersFor" | "printersQuery" | "shops" | "prints" | "place" | "fulfilment" | "printerSort" | "rerouteFor"> & { paperOriginal?: PaperOriginal | null },
): boolean {
  if (!currentPrinters(state).printers) return false;
  return state.printersQuery == null || state.printersQuery === printerQuery(state);
}

/** One printer read, for the inputs it was asked with. */
export type PrinterRequest = { key: string; status: "pending" | "failed"; error: string | null };

/** Everything a printer read answers for: where, how, the sort, and the prints. */
export function printerRequestKey(
  state: Pick<ExpressState, "place" | "fulfilment" | "printerSort" | "rerouteFor" | "prints"> & { paperOriginal?: PaperOriginal | null },
): string | null {
  const query = printerQuery(state);
  return query == null ? null : JSON.stringify([query, printsKey(state.prints, state.paperOriginal)]);
}

/**
 * Where the map's search stands for the inputs as they are now:
 * - `searching`: nothing for these inputs yet (the last place's list may wait, dimmed);
 * - `refreshing`: this list is being read again;
 * - `answered`: the list is this search's answer;
 * - `failed`: the latest read for these inputs failed (`error`), with or without a list;
 * - `none`: there is nothing to search from yet.
 */
export type PrinterSearch = { status: "none" | "searching" | "refreshing" | "answered" | "failed"; error: string | null };

export function printerSearch(state: ExpressState): PrinterSearch {
  const key = printerRequestKey(state);
  if (key == null) return { status: "none", error: null };
  const request = state.printerRequest?.key === key ? state.printerRequest : null;
  const answered = printersAnswered(state);
  if (request?.status === "failed") return { status: "failed", error: request.error };
  if (request?.status === "pending") return { status: answered ? "refreshing" : "searching", error: null };
  // A failure recorded without a request (an older read, the shop list): said all the same.
  if (!request && state.shopsError && !state.printersLoading) return { status: "failed", error: state.shopsError };
  return { status: answered ? "answered" : "searching", error: null };
}

/** How long a printer read may take before the map says so, with Try again. */
export const PRINTERS_READ_TIMEOUT_MS = 20_000;
export const PRINTERS_SLOW = "Finding printers is taking too long. Check your connection and try again.";

export function currentPrinters(
  state: Pick<ExpressState, "printers" | "printersFor" | "shops" | "prints"> & { paperOriginal?: PaperOriginal | null },
): { printers: api.ExpressPrintersRead | null; shops: ExpressShop[] | null; stale: boolean } {
  const stale = state.printers != null && state.printersFor != null && state.printersFor !== printsKey(state.prints, state.paperOriginal);
  return stale ? { printers: null, shops: null, stale } : { printers: state.printers, shops: state.shops, stale };
}

/** What a "from" total is bound to: the files' settings, where, and how it is collected. */
export function fromKey(prints: ExpressPrint[], state: Pick<ExpressState, "place" | "fulfilment">): string {
  return JSON.stringify([prints.map((print) => [specKey(print), print.copies]), state.place ? [state.place.lat, state.place.lng] : null, state.fulfilment]);
}

type ActivePreviewPoll = {
  controller: AbortController;
  waiters: number;
  settled: boolean;
  promise: Promise<api.ExpressPreviewFile[] | "stalled" | null>;
};

/**
 * In-flight `POST /express/preview` polling loops keyed by live generation and
 * `preparationKey(prints)`. Lets `preparePreview` and concurrent `loadFromPrice`
 * reads share one polling loop instead of firing duplicate preview polls in
 * parallel; the shared loop aborts as soon as its last waiter cancels.
 */
const activePreviewPolls = new Map<string, ActivePreviewPoll>();

function cancelActivePreviewPolls(): void {
  for (const entry of activePreviewPolls.values()) entry.controller.abort();
  activePreviewPolls.clear();
}

async function pollPreviewLoop(
  prints: ExpressPrint[],
  store: { get: () => ExpressState; set: (partial: Partial<ExpressState>) => void },
  owner: number,
  signal: AbortSignal,
  retry: boolean,
): Promise<api.ExpressPreviewFile[] | "stalled" | null> {
  const alive = () => !signal.aborted && owner === liveGeneration();
  const body = { productType: orderProduct(prints), files: prints.map((print) => previewFile(print)) };
  for (let attempt = 0; attempt < PREVIEW_POLL_LIMIT; attempt++) {
    if (!alive()) return null;
    const files = await api.prepareExpressPreview(retry && attempt === 0 ? { ...body, retry: true } : body, signal);
    if (!alive()) return null;
    const previews = { ...store.get().previews };
    const measures = { ...store.get().measures };
    prints.forEach((print) => {
      const result = files.find((row) => row.fileId === print.fileId);
      if (!result) return;
      previews[specKey(print)] = result;
      if (result.status === "ready" && result.pages?.length) measures[geometryKey(print)] = result.pages;
    });
    store.set({ previews, measures });
    if (!files.some((row) => row.status === "pending")) return files;
    await waitForPreviewPoll(signal, previewPollDelayMs(attempt));
    if (!alive()) return null;
  }
  return "stalled";
}

/**
 * Polls `POST /express/preview` until every file is ready or failed, sharing
 * one in-flight loop across concurrent callers with the same preparation key.
 * Null when the caller is aborted or superseded; "stalled" when still pending
 * after every poll.
 */
async function prepareUntilSettled(
  prints: ExpressPrint[],
  store: { get: () => ExpressState; set: (partial: Partial<ExpressState>) => void },
  alive: () => boolean,
  signal?: AbortSignal,
  /** The first call asks GRIDGO to prepare failed files again; the polls after it only read. */
  retry = false,
): Promise<api.ExpressPreviewFile[] | "stalled" | null> {
  if (!alive() || signal?.aborted) return null;
  const owner = liveGeneration();
  const pollKey = `${owner}:${preparationKey(prints)}`;
  let entry = activePreviewPolls.get(pollKey);
  if (retry && entry) {
    // Explicit Try again must send retry: true on attempt 0 rather than join an older poll.
    entry.controller.abort();
    activePreviewPolls.delete(pollKey);
    entry = undefined;
  }
  if (!entry) {
    const controller = new AbortController();
    const created: ActivePreviewPoll = {
      controller,
      waiters: 0,
      settled: false,
      promise: Promise.resolve(null),
    };
    const promise = pollPreviewLoop(prints, store, owner, controller.signal, retry);
    created.promise = promise;
    activePreviewPolls.set(pollKey, created);
    const cleanup = () => {
      created.settled = true;
      if (activePreviewPolls.get(pollKey) === created) activePreviewPolls.delete(pollKey);
    };
    promise.then(cleanup, cleanup);
    entry = created;
  }

  const joined = entry;
  joined.waiters += 1;
  let released = false;
  const releaseWaiter = () => {
    if (released) return;
    released = true;
    joined.waiters = Math.max(0, joined.waiters - 1);
    if (!joined.settled && joined.waiters === 0) {
      joined.controller.abort();
      if (activePreviewPolls.get(pollKey) === joined) activePreviewPolls.delete(pollKey);
    }
  };

  try {
    const result = await new Promise<api.ExpressPreviewFile[] | "stalled" | null>((resolve, reject) => {
      if (signal?.aborted) {
        releaseWaiter();
        resolve(null);
        return;
      }
      const onAbort = () => {
        releaseWaiter();
        resolve(null);
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      joined.promise.then(
        (value) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(value);
        },
        (error) => {
          signal?.removeEventListener("abort", onAbort);
          if (signal?.aborted) resolve(null);
          else reject(error);
        },
      );
    });
    return alive() ? result : null;
  } finally {
    releaseWaiter();
  }
}

export function expressChoices(
  state: Pick<ExpressState, "prints" | "supplierId" | "fulfilment" | "place"> & {
    fareLimit?: api.ExpressFareLimit | null;
    shopsOnly?: boolean;
    verifiedOnly?: boolean;
    links?: api.ArtworkLink[];
  },
): ExpressChoices {
  return {
    prints: state.prints,
    ...(state.links?.length ? { links: state.links } : {}),
    supplierId: state.supplierId,
    fareLimit: state.fareLimit ?? null,
    fulfilment: state.fulfilment,
    dropoff: state.place,
    filters: { shopsOnly: Boolean(state.shopsOnly), verifiedOnly: Boolean(state.verifiedOnly) },
  };
}

function draftFiles(
  prints: ExpressPrint[],
  catalogItemId: string | null,
  v2: Pick<ExpressState, "printVersion" | "previews"> | null = null,
): api.ExpressDraftFile[] {
  if (v2?.printVersion === 2) {
    return prints.map((print) => {
      const prepared = previewFor(v2, print);
      return { ...previewFile(print, prepared?.status === "ready" ? prepared.analysisKey : null), ...(catalogItemId ? { catalogItemId } : {}) };
    });
  }
  return prints.map((print) => ({
    fileId: print.fileId,
    ...(catalogItemId ? { catalogItemId } : {}),
    copies: print.copies,
    ...(print.pageRange ? { pageRange: print.pageRange } : {}),
    paper: print.paper,
    colour: print.colour,
    sides: print.sides,
    layout: print.layout,
    ...(print.note.trim() ? { note: print.note.trim() } : {}),
    acceptedWarnings: print.acceptedWarnings,
  }));
}

type PlaceBody = Pick<api.ExpressDraftBody, "location" | "fulfillmentMode" | "dropoff">;

function placeBody(state: Pick<ExpressState, "place" | "fulfilment">): PlaceBody | null {
  const place = state.place;
  if (!place) return null;
  if (state.fulfilment === "delivery" && !place.addressId) return null;
  return {
    location: { lat: place.lat, lng: place.lng },
    fulfillmentMode: state.fulfilment,
    ...(state.fulfilment === "delivery" ? { dropoff: { lat: place.lat, lng: place.lng, label: place.label } } : {}),
  };
}

/** The shop the client picked: the kept card, else the current list's row. */
function chosenCard(state: Pick<ExpressState, "supplierId" | "chosenShop" | "shops">): ExpressShop | null {
  if (!state.supplierId) return null;
  if (state.chosenShop?.supplierId === state.supplierId) return state.chosenShop;
  return state.shops?.find((row) => row.supplierId === state.supplierId) ?? null;
}

/** The draft body for the current choices, or null while something is missing. */
export function draftBody(state: ExpressState): api.ExpressDraftBody | null {
  if (!state.prints.length) return null;
  // GRIDGO quotes the per-page print only once it is prepared (`409 express_preview_pending`).
  if (!previewsSettled(state, state.prints)) return null;
  const product = state.printVersion === 2 ? { productType: orderProduct(state.prints) } : {};
  const where = placeBody(state);
  if (!where) return null;
  if (state.fareLimit && state.whoPrints !== "off") {
    // Only an API that answered the printer read can pick; A3 is never picked for the client.
    if (state.whoPrints !== "on" || usesShopPrices(state.prints)) return null;
    // The filters bind GRIDGO's pick too: "Shops only" must never come back as a home printer.
    return {
      selection: "just_print_it",
      fareLimit: state.fareLimit,
      ...(state.shopsOnly ? { shopsOnly: true } : {}),
      ...(state.verifiedOnly ? { verifiedOnly: true } : {}),
      ...where,
      ...product,
      files: withExpressLinks(draftFiles(state.prints, null, state), state.links),
      ...acceptFirstBody(state),
    };
  }
  const shop = chosenCard(state);
  // A pick whose card is still finding its price waits for the priced read (gridgo-api#543),
  // and one read for other prints waits for this print's read.
  if (!shop || shop.selectable === false || isPricePending(shop) || !pickCurrent(state)) return null;
  return {
    supplierId: shop.supplierId,
    ...where,
    ...product,
    files: withExpressLinks(draftFiles(state.prints, onlyListing(shop.catalogItemIds), state), state.links),
    ...acceptFirstBody(state),
  };
}

/**
 * The `POST /express/ask-price` body for an Ask price pin (gridgo-api#530):
 * the draft's own place, product and prepared files, no listing id, and the
 * accept-first and Looks right flags. Null while the files are not prepared.
 */
export function askPriceBody(state: ExpressState, card: ExpressShop): Omit<Parameters<typeof api.askExpressPrice>[0], "artworkRights"> | null {
  if (!state.prints.length || !isAskPrice(card)) return null;
  if (!previewsSettled(state, state.prints)) return null;
  const where = placeBody(state);
  if (!where) return null;
  return {
    supplierId: card.supplierId,
    ...where,
    ...(state.printVersion === 2 ? { productType: orderProduct(state.prints) } : {}),
    // A price request keeps no design link (gridgo-api: "ask-price requests do not take links").
    files: draftFiles(state.prints, null, state),
    acceptFirst: true,
    looksRight: true,
    sort: mapSort(state.printerSort),
  };
}

/**
 * The `POST /express/drafts` body for a Knock on a shop closed by its hours
 * (gridgo-api#583): the same choices a priced draft carries, for that shop,
 * with `knock: true`. GRIDGO makes such a draft only for a shop it lets this
 * client knock, and only `POST /express/knocks` can use it. Null while the
 * files are not prepared or the place is not set.
 */
export function knockDraftBody(state: ExpressState, card: ExpressShop): api.ExpressDraftBody | null {
  if (!state.prints.length || state.rerouteFor || state.group || state.sample) return null;
  if (!previewsSettled(state, state.prints)) return null;
  const where = placeBody(state);
  if (!where) return null;
  return {
    supplierId: card.supplierId,
    ...where,
    ...(state.printVersion === 2 ? { productType: orderProduct(state.prints) } : {}),
    files: withExpressLinks(draftFiles(state.prints, onlyListing(card.catalogItemIds), state), state.links),
    ...acceptFirstBody(state),
    knock: true,
  };
}

/**
 * A shop's listing id goes on the draft only when it has one. A shop set up
 * through the guided sign-up has one listing per paper and colour, so its
 * first listing is usually the wrong one; without an id GRIDGO picks the
 * listing that prints each file's paper and colour.
 */
export function onlyListing(ids: string[] | undefined): string | null {
  return ids?.length === 1 ? ids[0] : null;
}

/**
 * Accept-first (DCF1099B): every Express request on an API with "Who prints
 * it?" is sent first and paid once the shop accepts. An older API (no printer
 * choice) keeps paying at checkout.
 */
function acceptFirstBody(state: Pick<ExpressState, "whoPrints" | "printerSort" | "prints">): Pick<api.ExpressDraftBody, "acceptFirst" | "sort"> {
  if (state.whoPrints !== "on") return {};
  return { acceptFirst: true, sort: mapSort(state.printerSort) };
}

/**
 * The `POST /express/shops` body, or null until files and a place are ready.
 * While a file is still preparing it asks for the offering shops with prices
 * pending, unless this API has said it cannot.
 */
export function printersBody(state: ExpressState): Parameters<typeof api.readExpressPrinters>[0] | null {
  if (!state.prints.length || state.files.some((file) => expressFileProblem(file))) return null;
  const preparing = !previewsSettled(state, state.prints);
  if (preparing && !state.shopsWhilePreparing) return null;
  const where = placeBody(state);
  if (!where) return null;
  return {
    ...where,
    ...(state.printVersion === 2 ? { productType: orderProduct(state.prints) } : {}),
    files: draftFiles(state.prints, null, state),
    sort: mapSort(state.printerSort),
    // The map filters on the phone, so the Filters panel can count every choice live.
    shopsOnly: false,
    verifiedOnly: false,
    // Pins show the accept-first total: the shop's own price plus GRIDGO's fee.
    acceptFirst: true,
    // Shops that cannot take this job come back greyed, after the rest (gridgo-client#498).
    includeUnavailable: true,
    ...(preparing ? { allowPendingPreviews: true } : {}),
  };
}

const errorCode = apiErrorCode;

function autoPlanOrientation(print: ExpressPrint): ExpressPrint {
  return print.product === "plans" && print.orientation !== "auto" ? { ...print, orientation: "auto" } : print;
}

/** The API refused a plan's Portrait or Landscape: it predates plan orientation (gridgo-client#512). */
export function planOrientationRefused(error: unknown, state: Pick<ExpressState, "planOrientation" | "prints">): boolean {
  return (
    state.planOrientation &&
    errorCode(error) === "invalid_express_plan" &&
    state.prints.some((print) => autoPlanOrientation(print) !== print)
  );
}

/** A print setting saved on an order or a group, back as an editable print. */
export function savedPrint(
  file: api.StoredFile,
  setting: {
    copies: number;
    pageRange?: string | null;
    paper: string;
    colour?: string | null;
    sides: ExpressPrint["sides"];
    layout: string;
    note?: string | null;
    acceptedWarnings: string[];
    printVersion?: number;
    productType?: string;
    colourMode?: string | null;
    colourPages?: string | null;
    orientation?: string;
    planType?: string;
  },
): ExpressPrint {
  const base = defaultPrint(file);
  const paper = (["a4", "short", "long", "a3"] as const).find((value) => value === setting.paper) ?? base.paper;
  const plans = setting.productType === "plans";
  const planSize = PLAN_SIZES.find((row) => row.value === setting.paper)?.value ?? base.planSize;
  const planType = PLAN_TYPES.find((row) => row.value === setting.planType)?.value ?? base.planType;
  const colourMode = COLOUR_MODE_OPTIONS.find((row) => row.value === setting.colourMode)?.value ?? base.colourMode;
  const orientation = ORIENTATION_OPTIONS.find((row) => row.value === setting.orientation)?.value ?? base.orientation;
  return {
    ...base,
    copies: setting.copies,
    pageRange: setting.pageRange ?? null,
    paper,
    colour: setting.colour === "colour" ? "colour" : "bw",
    sides: setting.sides,
    layout: (setting.layout as ExpressPrint["layout"]) ?? "fit_to_paper",
    note: setting.note ?? "",
    acceptedWarnings: setting.acceptedWarnings.filter(
      (code): code is ExpressWarningCode => code === "paper_size_mismatch" || code === "rgb_colour",
    ),
    product: plans ? "plans" : "documents",
    colourMode,
    colourPages: setting.colourPages ?? "",
    orientation,
    planType,
    planSize: plans ? planSize : base.planSize,
    planColour: plans && setting.colour === "colour" ? "colour" : "bw",
    switchedToPlans: false,
    a3Choice: paper,
  };
}

/**
 * The Express order being built: files, each file's print settings, where and
 * which shop, and the internal draft gridgo-api priced. Nothing here is
 * persisted: a half-built Express order is minutes old and cheap to redo.
 */
/**
 * Send (or send again) one picked file for the Files step. A failed row keeps
 * its file and key in `pickedFiles`, so Try again is the same file and, on a
 * GRIDGO that replays keys, the same stored record.
 */
function sendExpressUpload(key: string) {
  const picked = pickedFiles.get(key);
  if (!picked) return;
  const store = useExpress;
  const handle = startUpload(picked.asset, "artwork", (fraction) => {
    store.setState({
      uploads: store.getState().uploads.map((row) => (row.key === key ? { ...row, progress: fraction } : row)),
    });
  }, { idempotencyKey: picked.idempotencyKey, maxBytes: EXPRESS_LIMIT_BYTES });
  picked.idempotencyKey = handle.key;
  handles.set(key, handle);
  handle.done
    .then((file) => {
      if (handles.get(key) !== handle) return;
      handles.delete(key);
      forgetPick(key);
      store.setState({ uploads: store.getState().uploads.filter((row) => row.key !== key) });
      store.getState().addFile(file);
    })
    .catch((error: unknown) => {
      if (handles.get(key) !== handle) return;
      handles.delete(key);
      const code = uploadErrorCode(error);
      // GRIDGO read the bytes and they are not a kind Express prints: the
      // same file would be refused again, so the row offers another file.
      const wrongType = wrongTypeRefusal(error);
      const refused = wrongType != null || isLocalRefusal(error) || code === "file_too_large" || code === api.UPLOAD_PROXY_TOO_LARGE;
      if (refused) forgetPick(key);
      const message = wrongType && !wrongType.heic ? EXPRESS_TYPE_REFUSAL : artworkErrorMessage(error);
      store.setState({
        uploads: store.getState().uploads.map((row) =>
          row.key === key ? { ...row, progress: null, error: message, refused } : row,
        ),
      });
    });
}

/**
 * The map after a price discussion (14BC3220): GRIDGO's own choices for this
 * request, read whether or not this phone still has the request's place.
 * Sort and filters apply on the phone; the asked shops are already left out.
 */
let scopedRead: { orderId: string; flow: number; promise: Promise<void> } | null = null;

function loadScopedPrinters(orderId: string): Promise<void> {
  // One read per request at a time within this flow: the route and a quick
  // second Try again share it. A flow reopened for the same order (closed and
  // opened again) never joins the retired flow's read, whose answer it drops.
  if (scopedRead?.orderId === orderId && scopedRead.flow === flowSeq) return scopedRead.promise;
  const promise = readScopedPrinters(orderId).finally(() => {
    if (scopedRead?.promise === promise) scopedRead = null;
  });
  scopedRead = { orderId, flow: flowSeq, promise };
  return promise;
}

async function readScopedPrinters(orderId: string): Promise<void> {
  const seq = ++printersSeq;
  const start = useExpress.getState();
  const query = printerQuery(start);
  const key = printerRequestKey(start);
  useExpress.setState({ printersLoading: true, shopsError: null, printerRequest: key ? { key, status: "pending", error: null } : null });
  try {
    const read = await api.readExpressRerouteShops(orderId);
    if (seq !== printersSeq || printerRequestKey(useExpress.getState()) !== key) return;
    const state = useExpress.getState();
    const shops = sortShops(read.shops.filter((card) => !isExpressUnavailable(card) && !isAskPrice(card)), mapSort(state.printerSort));
    // Shops that can only be asked for a price stay on the map, never in the instant choices.
    const asking = read.shops.filter(isAskPrice);
    useExpressShops.getState().remember(shops);
    useExpress.setState({
      whoPrints: "on",
      printers: { shops: [...shops, ...asking], sort: mapSort(state.printerSort), expanded: false, expandedZones: [], expansionReason: null, fareBands: [] },
      printersFor: printsKey(state.prints),
      printersQuery: query,
      printerRequest: null,
      shops,
      printersLoading: false,
    });
  } catch (error) {
    if (seq !== printersSeq || printerRequestKey(useExpress.getState()) !== key) return;
    const message = userFacingError(error, "Printers could not load. Try again.");
    useExpress.setState({ printersLoading: false, shopsError: message, printerRequest: key ? { key, status: "failed", error: message } : null });
  }
}

/**
 * Whether the client's pick can go on to Pay: GRIDGO picks, or the chosen
 * printer's current card carries a price. A pick whose card went back to
 * "Finding price…" after a change is held until the priced read lands.
 */
/** Whether the chosen card was read for these prints (or was never bound to any). */
export function pickCurrent(state: Pick<ExpressState, "chosenFor" | "prints"> & { paperOriginal?: PaperOriginal | null }): boolean {
  return state.chosenFor == null || state.chosenFor === printsKey(state.prints, state.paperOriginal);
}

/**
 * Whether Preview reads who prints it: once, so an API without the printer
 * choice is known before Continue; and again while the pick was read for
 * other prints or is still finding its price, so the price comes back and
 * Pay reopens. While the pages prepare the pending read is sent once
 * (`loadPrinters`); the priced read follows when they settle.
 */
export function readsPrintersOnPreview(
  state: Pick<ExpressState, "whoPrints" | "supplierId" | "chosenFor" | "chosenShop" | "shops" | "prints" | "printers" | "printersFor"> & { paperOriginal?: PaperOriginal | null },
): boolean {
  if (state.whoPrints === "off") return false;
  if (state.whoPrints === "unknown" || state.printers?.pricesPending || currentPrinters(state).stale) return true;
  if (state.supplierId == null) return false;
  const card = chosenCard(state);
  return !pickCurrent(state) || (card != null && isPricePending(card));
}

export function printerPickReady(
  state: Pick<ExpressState, "fareLimit" | "supplierId" | "chosenShop" | "chosenFor" | "shops" | "prints" | "previews" | "printVersion"> & { paperOriginal?: PaperOriginal | null },
): boolean {
  // A print still being prepared has no price anywhere yet (UX review of #529).
  if (!previewsSettled(state, state.prints)) return false;
  if (state.fareLimit != null) return true;
  if (state.supplierId == null) return false;
  // Priced for the previous copies, paper or file: wait for this print's read.
  if (!pickCurrent(state)) return false;
  const card = chosenCard(state);
  return !(card && isPricePending(card));
}

/** Try again on "Who prints it?": reads the printers even when this pending read was already sent. */
export function retryPrinters(): Promise<void> {
  // A slow priced read can still be in flight. Do not coalesce the tap with it.
  if (printerRead) cancelPrinterRead();
  pendingReadKey = null;
  return useExpress.getState().loadPrinters();
}

/**
 * A file kept on an order, under the name the client gave it: a prepared copy
 * is called "print-ready.pdf".
 */
async function savedFile(setting: api.ExpressPrintSetting): Promise<api.StoredFile> {
  const [file, source] = await Promise.all([
    api.getFile(setting.fileId),
    setting.sourceFileId && setting.sourceFileId !== setting.fileId ? api.getFile(setting.sourceFileId).catch(() => null) : null,
  ]);
  return source?.originalFilename ? { ...file, originalFilename: source.originalFilename } : file;
}

export const useExpress = create<ExpressState>((set, get) => ({
  ...INITIAL,

  goTo: (step) => {
    if (step !== "preview" || get().printVersion !== 2) {
      set({ step });
      return;
    }
    // Single Preview layout for every file: settings and per-page colour live together.
    set({ step, previewView: "settings" });
  },

  leave: () => set({ leaving: true }),

  presetPlan: (planType, target = null) => set({ planPreset: planType, planTarget: planType ? target : null }),
  setOpenedFrom: (from) => set({ openedFrom: from }),
  setScheduledDate: (scheduledDate) => {
    const current = get().paperOriginal;
    set({
      scheduledDate,
      ...(current ? { paperOriginal: { ...current, scheduledDate } } : {}),
    });
  },
  addPaperOriginal: (size = "a4") => {
    const state = get();
    if (state.sample || state.group) return;
    if (state.files.length > 0 || state.uploads.length > 0 || state.links.length > 0) return;
    const paperOriginal: PaperOriginal = {
      size,
      sheets: 1,
      scheduledDate: state.scheduledDate,
    };
    const print = paperOriginalDefaultPrint(paperOriginal);
    set({
      paperOriginal,
      prints: [print],
      activeFileId: PAPER_ORIGINAL_FILE_ID,
      removed: null,
      linkOpen: false,
      whoPrints: "on",
      supplierId: null,
      chosenShop: null,
      chosenFor: null,
      printers: null,
      printersFor: null,
      printersQuery: null,
      shops: null,
      shopsError: null,
      tickedKey: null,
    });
  },
  setPaperSize: (size) => {
    const state = get();
    if (!state.paperOriginal || state.paperOriginal.size === size) return;
    const paperOriginal: PaperOriginal = { ...state.paperOriginal, size };
    const prior = state.prints.find((row) => row.fileId === PAPER_ORIGINAL_FILE_ID) ?? null;
    const print = paperOriginalDefaultPrint(paperOriginal, prior);
    set({
      paperOriginal,
      prints: [print],
      tickedKey: null,
      supplierId: null,
      chosenShop: null,
      chosenFor: null,
    });
  },
  setPaperSheets: (sheets) => {
    const state = get();
    if (!state.paperOriginal) return;
    const next = clampScanCopySheets(sheets);
    if (next === state.paperOriginal.sheets) return;
    set({
      paperOriginal: { ...state.paperOriginal, sheets: next },
      tickedKey: null,
      supplierId: null,
      chosenShop: null,
      chosenFor: null,
    });
  },
  removePaperOriginal: () => {
    const state = get();
    if (!state.paperOriginal) return;
    set({
      paperOriginal: null,
      prints: [],
      activeFileId: null,
      supplierId: null,
      chosenShop: null,
      chosenFor: null,
      printers: null,
      printersFor: null,
      printersQuery: null,
      shops: null,
      shopsError: null,
      tickedKey: null,
      step: "files",
    });
  },
  beginExpressCheckout: (cartId, at) => {
    const kept = get().checkouts[cartId];
    const hold = voucherHolds.get(cartId);
    if (hold) hold.paying = true;
    set({ checkouts: { ...get().checkouts, [cartId]: { at: kept?.at ?? at, open: true } } });
  },
  settleExpressCheckout: (cartId, outcome) => {
    const { [cartId]: kept, ...rest } = get().checkouts;
    if (kept) set({ checkouts: outcome === "unknown" ? { ...rest, [cartId]: { ...kept, open: false } } : rest });
    const hold = voucherHolds.get(cartId);
    if (!hold || outcome === "unknown") return;
    // Its voucher went with the order.
    if (outcome === "placed") {
      voucherHolds.delete(cartId);
      return;
    }
    hold.paying = false;
    // Replaced or left while it was being paid for: nobody is coming back to this draft.
    const { draft } = get();
    if (draft.status !== "ready" || draft.draft.cartId !== cartId) void releaseVoucherHolds(cartId);
  },

  startSample: () => {
    get().reset();
    const prints = [defaultPrint(SAMPLE_FILE)];
    const fulfilment: ExpressFulfilment = "pickup";
    const key = choicesKey({ prints, supplierId: SAMPLE_SHOP.supplierId, fulfilment, dropoff: SAMPLE_PLACE });
    set({
      sample: true,
      // The guide shows today's three steps with its one sample shop.
      whoPrints: "off",
      fareLimit: null,
      files: [SAMPLE_FILE],
      prints,
      activeFileId: SAMPLE_FILE.fileId,
      fulfilment,
      place: SAMPLE_PLACE,
      placeSource: "chosen",
      shops: [SAMPLE_SHOP],
      supplierId: SAMPLE_SHOP.supplierId,
      draft: { status: "ready", key, draft: sampleDraft() },
      tickedKey: previewKey(prints),
    });
  },

  upload: (asset, idempotencyKey = null) => {
    if (get().sample || get().files.length + get().uploads.length >= EXPRESS_MAX_FILES) {
      discardPickerCopy(asset.uri);
      return;
    }
    const key = `upload_${++uploadSeq}`;
    const name = normalizeFileName(asset.name);
    // A kind Express cannot print, or a file over 64 MB, is said on the row
    // at once (the size with both figures); nothing is sent.
    const wrongType = expressTypeProblem(name, asset.mimeType);
    const refusal = wrongType
      ? { error: wrongType }
      : artworkPickRefusal({ name, mimeType: asset.mimeType, size: asset.size }, undefined, EXPRESS_LIMIT_BYTES);
    if (refusal?.error) {
      discardPickerCopy(asset.uri);
      set({ uploads: [...get().uploads, { key, name, progress: null, error: refusal.error, refused: true }] });
      return;
    }
    pickedFiles.set(key, { asset: { ...asset, name }, idempotencyKey });
    set({ uploads: [...get().uploads, { key, name, progress: 0, error: null }] });
    sendExpressUpload(key);
  },

  retryUpload: (key) => {
    if (!pickedFiles.has(key) || handles.has(key)) return;
    if (get().uploads.find((row) => row.key === key)?.refused) return;
    set({ uploads: get().uploads.map((row) => (row.key === key ? { ...row, progress: 0, error: null } : row)) });
    sendExpressUpload(key);
  },

  addFile: (file) => {
    const state = get();
    if (state.files.some((row) => row.fileId === file.fileId)) return;
    if (state.files.length >= EXPRESS_MAX_FILES) return;
    // The per-page Preview opens a plan-sized drawing as Plans; a group keeps today's rows.
    const perPage = state.printVersion === 2 && !state.group;
    // A plan card chose Plans and its type; the size is still the file's.
    const opening = perPage && state.planPreset ? planPrint(file, state.planPreset) : perPage ? defaultPrintV2(file) : defaultPrint(file);
    // One order is one product: a later file follows the first one's.
    const product = state.prints[0]?.product ?? opening.product;
    const print = product === opening.product ? opening : { ...opening, product, switchedToPlans: false };
    set({
      files: [...state.files, file],
      prints: [...state.prints, print],
      activeFileId: state.activeFileId ?? file.fileId,
    });
    // A file in Express is the Founding Tester's step one ("Start an order").
    if (!state.sample && file.state === "ready") useExpressGuide.getState().fileAdded(file.fileId);
  },

  addSavedFile: async (fileId) => {
    if (get().sample) return null;
    try {
      const file = await api.getFile(fileId);
      // My files can hold artwork above the Express limits of 64 MB and 200 pages.
      const bounds = expressLimitProblem(file);
      if (bounds) return bounds;
      get().addFile(file);
      return null;
    } catch (error) {
      return userFacingError(error, "That file could not be opened. Pick it again.");
    }
  },

  removeFile: (fileId) => {
    const state = get();
    const index = state.files.findIndex((row) => row.fileId === fileId);
    if (index < 0) return;
    const files = state.files.filter((row) => row.fileId !== fileId);
    set({
      files,
      prints: state.prints.filter((row) => row.fileId !== fileId),
      activeFileId: state.activeFileId === fileId ? (files[0]?.fileId ?? null) : state.activeFileId,
      removed: {
        file: state.files[index],
        print: state.prints.find((row) => row.fileId === fileId) ?? null,
        index,
        wasActive: state.activeFileId === fileId,
        at: Date.now(),
      },
    });
  },

  undoRemove: () => {
    const state = get();
    const removed = state.removed;
    if (!removed) return;
    set({ removed: null });
    const { file, print } = removed;
    if (state.sample || state.files.some((row) => row.fileId === file.fileId)) return;
    // The order filled up while the offer stood: nothing is pushed out for it.
    if (state.files.length + state.uploads.length >= EXPRESS_MAX_FILES) return;
    if (!print) {
      get().addFile(file);
      return;
    }
    // One order is one product: a file put back follows what the order is now.
    const product = state.prints[0]?.product ?? print.product;
    const restored = product === print.product ? print : { ...print, product, switchedToPlans: false };
    const at = Math.min(removed.index, state.files.length);
    // Prints are kept in file order; the file goes back between its old neighbours.
    const printAt = at >= state.files.length
      ? state.prints.length
      : Math.max(0, state.prints.findIndex((row) => row.fileId === state.files[at].fileId));
    set({
      files: [...state.files.slice(0, at), file, ...state.files.slice(at)],
      prints: [...state.prints.slice(0, printAt), restored, ...state.prints.slice(printAt)],
      activeFileId: removed.wasActive || !state.activeFileId ? file.fileId : state.activeFileId,
    });
  },

  forgetRemoved: (fileId) => {
    if (get().removed?.file.fileId === fileId) set({ removed: null });
  },

  dismissUpload: (key) => {
    handles.get(key)?.cancel();
    handles.delete(key);
    forgetPick(key);
    set({ uploads: get().uploads.filter((row) => row.key !== key) });
  },

  showFile: (fileId) => set({ activeFileId: fileId }),

  changePrint: (fileId, change) => {
    const state = get();
    const file =
      state.paperOriginal && fileId === PAPER_ORIGINAL_FILE_ID
        ? paperOriginalSyntheticFile(state.paperOriginal)
        : state.files.find((row) => row.fileId === fileId);
    if (!file) return;
    set({ prints: state.prints.map((print) => (print.fileId === fileId ? changePrint(file, print, change) : print)) });
  },

  chooseA3Paper: (fileId, choice) => {
    const state = get();
    const file = state.files.find((row) => row.fileId === fileId);
    if (!file) return;
    set({ prints: state.prints.map((print) => (print.fileId === fileId ? chooseA3Paper(file, print, choice) : print)) });
  },

  acceptWarning: (fileId, code) => {
    set({
      prints: get().prints.map((print) =>
        print.fileId === fileId && !print.acceptedWarnings.includes(code)
          ? { ...print, acceptedWarnings: [...print.acceptedWarnings, code] }
          : print,
      ),
    });
  },

  setTicked: (ticked) => set({ tickedKey: ticked ? previewKey(get().prints) : null }),

  setFulfilment: (fulfilment) => {
    if (get().fulfilment === fulfilment) return;
    set({ fulfilment });
    // Shops open for a pick-up are not the shops that deliver: the older sheet reads again.
    if (get().whoPrints === "off" && get().place) void get().loadShops();
  },

  adoptDefaultPlace: (place, note = null) => {
    const state = get();
    if (state.placeSource === "chosen") return;
    if (!place) {
      if (!state.place) set({ placeNote: note });
      return;
    }
    // The saved fallback never replaces a measured default.
    if (state.place?.measured && !place.measured) return;
    applyPlace(place, "default");
  },

  setLocating: (locating) => set({ locating }),

  setPlace: (place) => {
    set({ placeChoice: get().placeChoice + 1 });
    applyPlace(place, "chosen");
  },

  loadShops: async () => {
    const place = get().place;
    if (!place || get().sample || get().group) return;
    const fulfilment = get().fulfilment;
    set({ shopsError: null });
    try {
      const shops = await api.listExpressShops(place, "nearest", fulfilment, { acceptFirst: true });
      if (get().place !== place || get().fulfilment !== fulfilment) return;
      useExpressShops.getState().remember(shops);
      const current = get().supplierId;
      const keep = shops.some((shop) => shop.supplierId === current);
      set({
        shops,
        supplierId: keep ? current : (sortExpressShops(shops, "nearest")[0]?.supplierId ?? null),
      });
    } catch (error) {
      if (get().place !== place || get().fulfilment !== fulfilment) return;
      set({ shops: get().shops, shopsError: userFacingError(error, "Shops could not load. Try again.") });
    }
  },

  setSort: (sort) => set({ sort }),

  chooseShop: (supplierId, card) =>
    set({
      supplierId,
      chosenShop: card ?? get().shops?.find((row) => row.supplierId === supplierId) ?? null,
      // Chosen from the read on screen, which is the one for these prints.
      chosenFor: get().printersFor,
      fareLimit: null,
    }),

  setFareLimit: (fareLimit) => set({ fareLimit }),

  setPrinterSort: (printerSort) => set({ printerSort }),

  setFilter: (filter, on) => set(filter === "shopsOnly" ? { shopsOnly: on } : { verifiedOnly: on }),

  setPrinterFilters: (printerFilters) => set({ printerFilters }),

  loadPrinters: async () => {
    const state = get();
    if (state.rerouteFor?.scoped) return loadScopedPrinters(state.rerouteFor.orderId);
    if (state.sample || state.group) return;
    if (state.paperOriginal) {
      const print = state.prints[0];
      const place = state.place;
      if (!print || !place) return;
      if (state.fulfilment === "delivery" && !place.addressId) return;
      const body = scanCopyRequestBody({
        paperOriginal: state.paperOriginal,
        print,
        fulfilment: state.fulfilment,
        place,
        sort: state.printerSort,
      });
      const key = `scan_copy:${JSON.stringify(body)}`;
      if (key === printerRead?.key) return;
      printerRead?.controller.abort();
      const controller = new AbortController();
      printerRead = { key, controller };
      const readFor = printsKey(state.prints, state.paperOriginal);
      const query = printerQuery(state);
      const requestKey = printerRequestKey(state);
      const seq = ++printersSeq;
      const stillCurrent = () => seq === printersSeq && printerRequestKey(get()) === requestKey;
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, PRINTERS_READ_TIMEOUT_MS);
      set({ printersLoading: true, shopsError: null, printerRequest: requestKey ? { key: requestKey, status: "pending", error: null } : null });
      const fail = (message: string) =>
        set({ printersLoading: false, shopsError: message, printerRequest: requestKey ? { key: requestKey, status: "failed", error: message } : null });
      try {
        const read = await api.readScanCopyShops(body, controller.signal);
        if (!stillCurrent()) return;
        const available = read.shops.map(scanCopyShopToExpressShop);
        useExpressShops.getState().remember(available);
        const current = get();
        const fresh = current.supplierId ? available.find((row) => row.supplierId === current.supplierId) : undefined;
        const lost = current.supplierId != null && !fresh;
        set({
          whoPrints: "on",
          printers: {
            shops: available,
            sort: mapSort(current.printerSort),
            expanded: false,
            expandedZones: [],
            expansionReason: null,
            fareBands: [],
          },
          printersFor: readFor,
          printersQuery: query,
          printerRequest: null,
          shops: available,
          printersLoading: false,
          ...(fresh ? { chosenShop: fresh, chosenFor: readFor } : {}),
          ...(lost ? { supplierId: null, chosenShop: null, chosenFor: null } : {}),
        });
      } catch (error) {
        if (!stillCurrent()) return;
        if (timedOut) {
          fail(PRINTERS_SLOW);
          return;
        }
        fail(userFacingError(error, "Printers could not load. Try again."));
      } finally {
        clearTimeout(timer);
        if (printerRead?.controller === controller) printerRead = null;
      }
      return;
    }
    if (state.whoPrints === "off") return;
    const body = printersBody(state);
    if (!body) return;
    // Every preview poll changes the previews; the pending read is sent once
    // for these choices, and again only once the files are prepared.
    const key = JSON.stringify(body);
    if (key === pendingReadKey || key === printerRead?.key) return;
    pendingReadKey = body.allowPendingPreviews ? key : null;
    printerRead?.controller.abort();
    const controller = new AbortController();
    printerRead = { key, controller };
    const readFor = printsKey(state.prints);
    const query = printerQuery(state);
    const requestKey = printerRequestKey(state);
    const seq = ++printersSeq;
    // Lands only while it is still the latest read and the inputs are still the ones it was asked for.
    const stillCurrent = () => seq === printersSeq && printerRequestKey(get()) === requestKey;
    // A read that never answers must not leave the map looking forever.
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, PRINTERS_READ_TIMEOUT_MS);
    set({ printersLoading: true, shopsError: null, printerRequest: requestKey ? { key: requestKey, status: "pending", error: null } : null });
    const fail = (message: string) =>
      set({ printersLoading: false, shopsError: message, printerRequest: requestKey ? { key: requestKey, status: "failed", error: message } : null });
    try {
      const read = await api.readExpressPrinters(body, controller.signal);
      if (!stillCurrent()) return;
      // Only printers that can take the job are anyone's choice; the map
      // reads the greyed ones from `printers` itself (gridgo-client#498).
      // Ask price pins are asked from their own card, never picked for Pay (gridgo-api#530).
      const available = read.shops.filter((card) => !isExpressUnavailable(card) && !isAskPrice(card));
      useExpressShops.getState().remember(available);
      const current = get();
      const fresh = current.supplierId ? available.find((row) => row.supplierId === current.supplierId) : undefined;
      // A picked printer that closed, or can no longer take this job, is let
      // go; one this sort hides is kept.
      const greyed = read.shops.some((row) => row.supplierId === current.supplierId && isExpressUnavailable(row));
      // A priced pick that comes back as Ask price has no price any more: it can never open Pay.
      const unpriced = read.shops.some((row) => row.supplierId === current.supplierId && isAskPrice(row));
      const lost = fresh?.selectable === false || greyed || unpriced;
      set({
        whoPrints: "on",
        printers: read,
        printersFor: readFor,
        printersQuery: query,
        printerRequest: null,
        shops: available,
        printersLoading: false,
        ...(fresh ? { chosenShop: lost ? null : fresh, chosenFor: lost ? null : readFor } : {}),
        ...(lost ? { supplierId: null, chosenShop: null, chosenFor: null } : {}),
      });
    } catch (error) {
      if (!stillCurrent()) return;
      if (timedOut) {
        fail(PRINTERS_SLOW);
        return;
      }
      if (body.allowPendingPreviews && errorCode(error) === "express_preview_pending") {
        // An API without the pending read: printers wait for the preview, as before.
        pendingReadKey = null;
        set({ shopsWhilePreparing: false, printersLoading: false, printerRequest: null });
        return;
      }
      if (printerChoiceMissing(error)) {
        // An API from before the printer choice: today's flow, today's shop sheet.
        set({
          whoPrints: "off",
          fareLimit: null,
          printersLoading: false,
          printerRequest: null,
          // A3 needs the printer choice (each shop's price, paid after it accepts).
          prints: get().prints.map((print) => (print.paper === "a3" ? { ...print, paper: "a4" } : print)),
        });
        if (get().step === "printer") set({ step: "pay" });
        await get().loadShops();
        return;
      }
      fail(userFacingError(error, "Printers could not load. Try again."));
    } finally {
      clearTimeout(timer);
      if (printerRead?.controller === controller) printerRead = null;
    }
  },

  startRepick: async (order) => {
    get().reset();
    const settings = order.expressOrder?.printSettings ?? [];
    const files: api.StoredFile[] = [];
    try {
      for (const setting of settings) files.push(await savedFile(setting));
    } catch (error) {
      return userFacingError(error, "Your files could not be opened. Start a new Express order.");
    }
    const prints: ExpressPrint[] = settings.map((setting) =>
      savedPrint(files.find((row) => row.fileId === setting.fileId) as api.StoredFile, {
        ...setting,
        pageRange: setting.pages?.range ?? null,
      }),
    );
    set({
      files,
      prints,
      activeFileId: files[0]?.fileId ?? null,
      fulfilment: order.fulfillmentMode === "delivery" ? "delivery" : "pickup",
      // A3 has no "Just print it": the client picks again.
      fareLimit: usesShopPrices(prints) ? null : "nearby",
      step: "printer",
    });
    return null;
  },

  startReorder: async (saved) => {
    get().reset();
    const flow = expressFlow();
    // A file GRIDGO no longer keeps is left off, and the Files step asks for one as on any order.
    const read = await Promise.all(saved.map((row) => api.getFile(row.fileId).catch(() => null)));
    if (flow !== expressFlow()) return;
    const added = get();
    const files: api.StoredFile[] = [];
    const prints: ExpressPrint[] = [];
    read.forEach((file, index) => {
      if (!file || expressFileProblem(file) || [...files, ...added.files].some((row) => row.fileId === file.fileId)) return;
      if (files.length + added.files.length >= EXPRESS_MAX_FILES) return;
      const { setting } = saved[index];
      files.push(file);
      // A warning accepted on the last order is asked again: this is a new one.
      prints.push(setting ? savedPrint(file, { ...setting, pageRange: setting.pages?.range ?? null, acceptedWarnings: [] }) : defaultPrintV2(file));
    });
    if (!files.length) return;
    // One order is one product, also for a file picked while these were read.
    const { product } = prints[0];
    set({
      files: [...files, ...added.files],
      prints: [...prints, ...added.prints].map((print) => (print.product === product ? print : { ...print, product, switchedToPlans: false })),
      activeFileId: added.activeFileId ?? files[0].fileId,
    });
  },

  startRequestPick: async (order, place) => {
    get().reset();
    const settings = order.expressOrder?.printSettings ?? [];
    const files: api.StoredFile[] = [];
    try {
      for (const setting of settings) files.push(await savedFile(setting));
    } catch (error) {
      return userFacingError(error, "Your files could not be opened. Try again.");
    }
    const prints: ExpressPrint[] = settings.map((setting) =>
      savedPrint(files.find((row) => row.fileId === setting.fileId) as api.StoredFile, {
        ...setting,
        pageRange: setting.pages?.range ?? null,
      }),
    );
    set({
      files,
      prints,
      activeFileId: files[0]?.fileId ?? null,
      fulfilment: order.fulfillmentMode === "delivery" ? "delivery" : "pickup",
      place,
      // The request's own place: as good as the client's choice.
      placeSource: "chosen",
      // The client picks this one; GRIDGO's pick is not on offer here.
      fareLimit: null,
      // The files were already checked on Preview when the request was sent.
      tickedKey: previewKey(prints),
      rerouteFor: {
        orderId: order.id,
        requestId: order.expressOrder?.request?.requestId ?? order.id,
        // After a price discussion the shop that asked is hidden for this order (14BC3220).
        excluded: order.expressOrder?.reroute?.excludedSupplierIds ?? [],
        scoped: order.expressOrder?.reroute?.status === "discussion_map",
      },
      step: "printer",
    });
    return null;
  },

  startGroupFiles: async (groupId, saved) => {
    const owner = expressFlow();
    const files: api.StoredFile[] = [];
    try {
      for (const setting of saved) {
        files.push(await api.getFile(setting.fileId));
        if (owner !== expressFlow()) return "Open the group again to edit these files.";
      }
    } catch (error) {
      return userFacingError(error, "Your files could not be opened. Add them again.");
    }
    const prints = saved.map((setting) =>
      savedPrint(files.find((row) => row.fileId === setting.fileId) as api.StoredFile, setting),
    );
    get().reset();
    set({
      group: { id: groupId },
      // Group files keep the released whole-file colour switch.
      printVersion: 1,
      // A group takes A4, Short and Long; there is no printer to choose.
      whoPrints: "off",
      fareLimit: null,
      files,
      prints,
      activeFileId: files[0]?.fileId ?? null,
      tickedKey: prints.length ? previewKey(prints) : null,
    });
    return null;
  },

  refreshDraft: async () => {
    const state = get();
    // Picking for a waiting request sends through the reroute route; Scan & Copy books via POST /scan-copy/orders.
    if (state.sample || state.group || state.rerouteFor || state.paperOriginal) return;
    const body = draftBody(state);
    if (!body) {
      keepSentVoucher(state.draft);
      if (state.draft.status !== "idle") set({ draft: { status: "idle" } });
      return;
    }
    const key = choicesKey(expressChoices(state));
    // A draft made before the printer read answered pays at checkout; once accept-first is known it is made again.
    const sameFlow = state.draft.status !== "ready" || Boolean(state.draft.draft.acceptFirst) === Boolean(body.acceptFirst);
    if (state.draft.status !== "idle" && state.draft.key === key && state.draft.status !== "error" && sameFlow) return;
    keepSentVoucher(state.draft);
    const seq = ++draftSeq;
    set({ draft: { status: "loading", key } });
    try {
      let draft = await api.createExpressDraft(body);
      if (discardLate(seq, draft.cartId)) return;
      if (seq !== draftSeq) return;
      // The replaced draft holds the client's voucher until it is discarded,
      // and GRIDGO refuses it here until then. Nothing is sent when none does.
      await releaseVoucherHolds();
      if (discardLate(seq, draft.cartId)) return;
      if (seq !== draftSeq) return;
      const { voucherId, voucherOff } = get();
      let voucherNote: VoucherNote | null = null;
      if (voucherId || voucherOff) {
        let failure: unknown = null;
        if (voucherId) holdVoucher(draft.cartId);
        try {
          const result = await carryVoucher(draft.cartId, voucherId);
          if (result.cart.clientQuote) draft = { ...draft, quote: result.cart.clientQuote };
        } catch (error) {
          failure = error;
          if (refusedForSure(error)) voucherHolds.delete(draft.cartId);
        }
        if (discardLate(seq, draft.cartId)) return;
        if (seq !== draftSeq) return;
        // GRIDGO's own pick may be on the draft instead. Never let that, or no voucher, through unsaid.
        const on = draft.quote?.voucher?.id ?? null;
        if (on !== voucherId) {
          // Refused only because an older draft could not be let go: that, too, may work next time.
          const stuck = [...voucherHolds].some(([cartId, hold]) => cartId !== draft.cartId && !hold.paying);
          const retry = stuck || (failure != null && !refusedForSure(failure));
          voucherNote = { text: voucherId ? voucherNotKeptLine(retry ? null : failure) : VOUCHER_ON_ANYWAY, retry };
          useNewTotals.getState().ask(draft.cartId);
        }
      }
      set({ draft: { status: "ready", key, draft, voucherNote } });
    } catch (error) {
      if (seq !== draftSeq) return;
      set({
        draft: {
          status: "error",
          key,
          code: errorCode(error),
          message: userFacingError(error, "GRIDGO could not price this. Try again."),
        },
      });
      const code = errorCode(error);
      if (code === "express_shop_unavailable" && state.fareLimit && state.whoPrints !== "off") {
        set({ draft: { status: "error", key, code, message: NO_PRINTER_WITHIN_LIMIT } });
      } else if (code === "express_manual_selection_required") {
        set({ draft: { status: "error", key, code, message: A3_PICK_YOURSELF } });
      } else if (code === FILE_FORMAT_NOT_ACCEPTED) {
        // A shop's listing does not take one of the files: name the type and what to add instead.
        const refused = error instanceof api.ApiError && typeof error.body === "object" && error.body
          ? (error.body as { fileId?: unknown }).fileId
          : null;
        const message = fileFormatRefusalLine({
          product: state.prints[0]?.product,
          file: refusedFile(state.files, refused),
          shop: "supplierId" in body,
        });
        set({ draft: { status: "error", key, code, message } });
      } else if (code === "express_shop_unavailable") {
        void (get().whoPrints === "off" ? get().loadShops() : get().loadPrinters());
      }
    }
  },

  adoptQuote: (cartId, quote) => {
    const draft = get().draft;
    if (draft.status !== "ready" || draft.draft.cartId !== cartId) return;
    const voucherNote = (quote.voucher?.id ?? null) === get().voucherId ? null : draft.voucherNote;
    set({ draft: { ...draft, draft: { ...draft.draft, quote }, voucherNote } });
  },

  chooseVoucher: (voucherId) => {
    const { draft } = get();
    // GRIDGO took it off this draft, so nothing is held there.
    if (!voucherId && draft.status === "ready") voucherHolds.delete(draft.draft.cartId);
    set({
      voucherId,
      voucherOff: voucherId == null,
      ...(draft.status === "ready" ? { draft: { ...draft, voucherNote: null } } : {}),
    });
  },

  noteVoucherSent: (cartId, voucherId) => {
    voucherSent = { cartId, voucherId };
    if (voucherId) holdVoucher(cartId);
  },

  retryVoucher: () => {
    const { draft } = get();
    if (draft.status !== "ready" || !draft.voucherNote?.retry || get().checkouts[draft.draft.cartId]) return Promise.resolve();
    // It may have reached GRIDGO after all: let this draft go too.
    holdVoucher(draft.draft.cartId);
    set({ draft: { status: "idle" } });
    return get().refreshDraft();
  },

  setPreviewView: (previewView) => set({ previewView }),

  setProduct: (product) => {
    const state = get();
    set({
      prints: state.prints.map((print) => {
        const file =
          state.paperOriginal && print.fileId === PAPER_ORIGINAL_FILE_ID
            ? paperOriginalSyntheticFile(state.paperOriginal)
            : state.files.find((row) => row.fileId === print.fileId);
        const next = {
          ...print,
          product,
          switchedToPlans: false,
          // Documents and Plans share the size warning's code (gridgo-client#516):
          // a Keep given on one product never answers the other's warning.
          acceptedWarnings:
            product === print.product ? print.acceptedWarnings : print.acceptedWarnings.filter((code) => code !== "paper_size_mismatch"),
          // A GRIDGO that refused a plan's forced orientation prints Plans Auto.
          ...(product === "plans" && !state.planOrientation ? { orientation: "auto" as const } : {}),
        };
        if (!file) return next;
        const updated = changePrint(file, print, next);
        // Switching Documents -> Plans -> Documents keeps a prior Shrink-to-A4 answer without resurrecting the old warning.
        return product === "documents" && print.a3Choice === "a4" && updated.paper === "a4"
          ? chooseA3Paper(file, updated, "a4")
          : updated;
      }),
      // Plans have no every-page colour view: the settings are the whole step.
      previewView: product === "plans" ? "settings" : state.previewView,
    });
  },

  preparePreview: async (options) => {
    const state = get();
    if (state.leaving || state.sample || state.group || state.paperOriginal || state.printVersion !== 2 || !state.prints.length) return;
    if (state.files.some((file) => expressFileProblem(file))) return;
    const prints = state.prints;
    // A failed file counts as settled, so Try again on it used to return here
    // and do nothing. Asked for, it is prepared afresh.
    const failed = options?.retry ? prints.filter((print) => previewFor(state, print)?.status === "failed") : [];
    const retry = failed.length > 0;
    if (!retry && previewsSettled(state, prints)) return;
    previewRead?.abort();
    const controller = new AbortController();
    previewRead = controller;
    const current = () => !controller.signal.aborted;
    if (retry) {
      // Back to waiting at once: the step says it is checking while GRIDGO tries again.
      const previews = { ...state.previews };
      for (const print of failed) {
        const held = previewFor(state, print);
        if (!held) continue;
        const waiting: api.ExpressPreviewFile = { ...held, status: "pending" };
        delete waiting.fallback;
        previews[specKey(print)] = waiting;
      }
      set({ previews, previewError: null });
    } else {
      set({ previewError: null });
    }
    try {
      const settled = await prepareUntilSettled(prints, { get, set }, current, controller.signal, retry);
      // Still pending after every poll: the steps say so and offer Try again,
      // never a map that reads as no printers.
      if (settled === "stalled" && current()) set({ previewError: PREVIEW_STALLED });
    } catch (error) {
      if (!current()) return;
      if (planOrientationRefused(error, get())) {
        // An API from before plan orientation: Plans go back to Auto and are prepared again.
        set({ planOrientation: false, prints: get().prints.map(autoPlanOrientation) });
        void get().preparePreview();
        return;
      }
      if (printerChoiceMissing(error)) {
        // An API from before the per-page contract: today's whole-file colour switch.
        set({
          printVersion: 1,
          previewView: "settings",
          prints: get().prints.map((print) => ({ ...print, product: "documents", switchedToPlans: false })),
        });
        return;
      }
      set({ previewError: userFacingError(error, "GRIDGO could not check your pages. Try again.") });
    } finally {
      if (previewRead === controller) previewRead = null;
    }
  },

  loadFromPrice: async (prints) => {
    const state = get();
    if ((state.step !== "files" && state.step !== "preview") || state.leaving || state.sample || state.group || state.paperOriginal || state.printVersion !== 2 || state.whoPrints === "off" || !prints.length) return;
    const where = placeBody(state);
    if (!where) return;
    if (prints.length !== state.prints.length || prints.some((print, index) => print.fileId !== state.prints[index].fileId)) return;
    const key = fromKey(prints, state);
    const known = state.fromPrices[key];
    // Recheck a time-sensitive quote when returning to Preview.
    if ((known?.status === "ready" && !known.opening) || comparisons.has(key)) return;
    const controller = new AbortController();
    const owner = liveGeneration();
    comparisons.set(key, controller);
    const current = () => !controller.signal.aborted && owner === liveGeneration() && get().prints === state.prints;
    const mark = (price: FromPrice) => {
      if (current()) set({ fromPrices: { ...get().fromPrices, [key]: price } });
    };
    // A quote still out after this long says it could not be checked rather
    // than "Checking price…" forever (review of C-11); a late answer still lands.
    const giveUp = setTimeout(() => {
      if (get().fromPrices[key]?.status === "loading") mark({ status: "error" });
    }, FROM_PRICE_LIMIT_MS);
    const stopTimer = () => clearTimeout(giveUp);
    controller.signal.addEventListener("abort", stopTimer);
    try {
      mark({ status: "loading" });
      if (!previewsSettled(get(), prints)) {
        const settled = await prepareUntilSettled(prints, { get, set }, current, controller.signal);
        if (!settled || settled === "stalled") {
          mark({ status: "error" });
          return;
        }
      }
      if (!current()) return;
      const read = await api.readExpressPrinters({
        ...where,
        productType: orderProduct(prints),
        files: draftFiles(prints, null, get()),
        sort: "nearby",
        shopsOnly: get().shopsOnly,
        verifiedOnly: get().verifiedOnly,
        acceptFirst: true,
      }, controller.signal);
      const totals = read.shops
        .filter((shop) => shop.selectable !== false && !isAskPrice(shop))
        .map(cardTotal)
        .filter((value): value is number => value != null);
      mark({
        status: "ready",
        minor: totals.length ? Math.min(...totals) : null,
        opening: paymentOpening(read.shops, state.fulfilment),
      });
    } catch {
      mark({ status: "error" });
    } finally {
      stopTimer();
      controller.signal.removeEventListener("abort", stopTimer);
      if (comparisons.get(key) === controller) comparisons.delete(key);
    }
  },

  addLink: (link) => {
    const { links } = get();
    if (links.some((held) => held.url === link.url)) return "This link is already on your order.";
    if (links.length >= EXPRESS_MAX_LINKS) return `Up to ${EXPRESS_MAX_LINKS} links per order.`;
    set({ links: [...links, link] });
    return null;
  },

  removeLink: (link) =>
    set((state) => ({ links: state.links.filter((held) => !(held.url === link.url && held.formatCode === link.formatCode)) })),

  setLinkOpen: (linkOpen) => set({ linkOpen }),

  reset: () => {
    for (const handle of handles.values()) handle.cancel();
    handles.clear();
    for (const key of pickedFiles.keys()) forgetPick(key);
    clearThumbCache();
    draftSeq++;
    cancelPrinterRead();
    cancelFromPriceReads();
    previewRead?.abort();
    cancelActivePreviewPolls();
    flowSeq++;
    pendingReadKey = null;
    set({ ...INITIAL, draftId: flowSeq });
    void releaseVoucherHolds();
    // The next Express order starts with an empty link field.
    useDesignLink.setState((state) => ({
      drafts: { ...state.drafts, [EXPRESS_LINK_FIELD]: "" },
      committed: { ...state.committed, [EXPRESS_LINK_FIELD]: "" },
      saveError: { ...state.saveError, [EXPRESS_LINK_FIELD]: null },
    }));
  },
}));

/**
 * The draft is being replaced while a voucher change on it is still out: the
 * change goes on to the next draft, since its answer will find this one gone.
 */
function keepSentVoucher(draft: DraftState): void {
  if (draft.status !== "ready" || voucherSent?.cartId !== draft.draft.cartId) return;
  if (useVouchers.getState().changingCartId !== voucherSent.cartId) return;
  useExpress.setState({ voucherId: voucherSent.voucherId, voucherOff: voucherSent.voucherId == null });
}

/** Writes the place; who wrote it decides what may replace it later (lib/expressPlace.ts). */
function applyPlace(place: ExpressPlace, source: "chosen" | "default"): void {
  const previous = useExpress.getState().place;
  useExpress.setState({ place, placeSource: source, placeNote: null });
  // "Who prints it?" reads its own list once files are ready; the older sheet reads here.
  if (useExpress.getState().whoPrints !== "off") return;
  if (!previous || previous.lat !== place.lat || previous.lng !== place.lng) void useExpress.getState().loadShops();
}

// Page preparation survives navigation and copy-count edits. Only different
// source files or page settings invalidate a render already in progress.
useExpress.subscribe((state, previous) => {
  if (state.prints !== previous.prints || state.activeFileId !== previous.activeFileId ||
      state.step !== previous.step || state.leaving !== previous.leaving || state.place !== previous.place ||
      state.fulfilment !== previous.fulfilment || state.shopsOnly !== previous.shopsOnly || state.verifiedOnly !== previous.verifiedOnly) {
    cancelFromPriceReads();
  }
  if (state.leaving && !previous.leaving) previewRead?.abort();
  // A printer read still out was asked for the previous prints (a file
  // added or removed changes them too): its answer must not land, nor touch
  // the pick. The screen asks again for these prints.
  if (state.prints !== previous.prints || state.paperOriginal !== previous.paperOriginal) {
    if (preparationKey(state.prints) !== preparationKey(previous.prints)) previewRead?.abort();
    cancelPrinterRead();
    // The pending read it dropped is no longer sent: back on the same print, it is asked again.
    pendingReadKey = null;
    if (state.printersLoading) useExpress.setState({ printersLoading: false });
  }
  // A new place, Pick up or Deliver, or sort: the read still out answers the
  // old inputs. It is dropped now, before the next one starts, so it can
  // neither land nor let go of the pick (gridgo-client#546).
  else if (
    state.place !== previous.place || state.fulfilment !== previous.fulfilment ||
    state.printerSort !== previous.printerSort || state.rerouteFor !== previous.rerouteFor
  ) {
    if (printerRequestKey(state) === printerRequestKey(previous)) return;
    cancelPrinterRead();
    pendingReadKey = null;
    // Its failure, too, was the old inputs': the new ones have not been asked yet.
    if (state.printersLoading || state.printerRequest || state.shopsError) {
      useExpress.setState({ printersLoading: false, printerRequest: null, shopsError: null });
    }
  }
});
