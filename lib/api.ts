import { clientHeaders } from "@/lib/clientBuild";
import { ConnectionError, isConnectionFailure, noteForDevelopers } from "@/lib/connectionError";
import { noteServerDate } from "@/lib/serverClock";
import { withRequestDeadline } from "@/lib/requestDeadline";
import { nextAddresses } from "@/lib/requestStepPrefetch";
import { liveGeneration, assertLiveGeneration, noteChangeSent } from "@/lib/live";
import Constants from "expo-constants";
import { Platform } from "react-native";

import { PRODUCT_CATEGORY_SEED } from "@/data/productCategories";
import { adaptProductCategories, type ProductCategory } from "@/lib/productCategories";
import type { PhysicalInvoiceDraft, PhysicalInvoiceRequest } from "@/lib/physicalInvoice";
import type { DevicePlatform, PushTokenProvider } from "@/lib/push";
import type { InstallChannel } from "@/lib/releasePush";
import type { DeliveryChatMessage, DeliveryChatSummary } from "@/lib/deliveryChat";
import {
  shopChatFrom,
  shopChatMessageFrom,
  type ShopChat,
  type ShopChatMessage,
  type ShopChatReportReason,
} from "@/lib/shopChat";
import { expressChatFrom, expressMessageFrom, type ExpressChatInfo, type ExpressChatMessage } from "@/lib/expressChatPayload";
import type { ArtworkColorsEntry, ColorTarget, ColorTargetInput } from "@/lib/colorTargets";
import { readCall, readCalls, type CallIceConfig, type CallSignal, type OrderCall } from "@/lib/orderCalls";
import { parseSeasonWindows, type SeasonWindows } from "@/lib/seasonWindows";
import { parseShopRatings, type ShopRatingSummary } from "@/lib/shopRatings";
import { parseShopProfile, type ShopProfile } from "@/lib/shopProfileRead";

/**
 * GRIDGO demo API client.
 *
 * Points at the local `gridgo-api` server. Replace this module's base URL and
 * auth storage later when Clerk / Supabase land — keep call sites stable.
 */

export type Role = "client" | "supplier" | "rider" | "ops_admin" | "super_admin";

/**
 * Client account kind for branding. Authoritative from login /auth/me —
 * never infer business from `orgName` (profile edits would flicker identity).
 * Signup accepts `personal` as an input alias; the API stores `individual`.
 */
export type AccountType = "individual" | "business" | "organization";

export type ApprovalCaseSummary = {
  id: string;
  kind: "business_client" | "supplier" | "rider";
  status: "pending" | "approved" | "rejected" | "suspended";
  version: number;
  applicationRevision?: number;
  submittedAt?: string | null;
  decidedAt?: string | null;
  rejectionReason?: string | null;
  suspensionReason?: string | null;
  updatedAt?: string;
};

export type User = {
  designPreview?: { enabled: boolean; quotes?: boolean; paperBooking?: boolean; inStore?: boolean; minimumBuilds: { android: number; ios: number } } | null;
  id: string;
  email: string;
  name: string;
  role: Role;
  accountStatus?: "active" | "suspended" | "removed";
  accountStatusReason?: string | null;
  accountStatusAt?: string | null;
  phone?: string;
  /** Present for clients; missing/legacy consumers treat as individual. */
  accountType?: AccountType;
  orgName?: string;
  supplierName?: string;
  /**
   * What the account was at when it was read. Sent back on a correction so a
   * change Operations made in the meantime is refused rather than overwritten.
   * Absent from deployments whose `/me` does not version yet.
   */
  version?: number;
  /**
   * The client's business/organization application, when one exists.
   * Attached from `GET /me` or the `business_client` row on `GET /auth/me`.
   */
  approvalCase?: ApprovalCaseSummary | null;
  /**
   * Founding Tester missions and label (gridgo-api#293). Absent on an API
   * that predates them; read it only through `lib/foundingTester.ts`.
   */
  foundingTester?: FoundingTester | null;
};

/**
 * The account's Founding Tester progress, as `GET /me/founding-tester`,
 * `GET /auth/me` and `GET /me` project it (gridgo-api
 * `docs/FOUNDING_TESTER_API.md`). `label`, `awardedAt` and `reward` stay null
 * until all five steps count and GRIDGO has issued the reward.
 */
export type FoundingTester = {
  eligible: boolean;
  label: string | null;
  /** When the label was earned. The celebration is keyed on it. */
  awardedAt: string | null;
  /**
   * The five steps. `added` and `tracked` arrived with the path (client#323);
   * an API from before it sends only the other three, so both stay optional.
   */
  missions: { added?: boolean; placed: boolean; tracked?: boolean; received: boolean; rated: boolean };
  completedCount: number;
  /**
   * `pending | ineligible | paused | issued | existing_survey_reward | voided`;
   * kept open.
   */
  rewardStatus: string | null;
  reward: { id: string; valueMinor: number; expiresAt: string; status?: string } | null;
};

/** The client's personal invite and what has come of it. Counts only. */
export type TesterInvites = {
  /** Null until `POST /me/founding-tester/invite` makes the code. */
  code: string | null;
  /** Null while Operations has not set the sign-up form; Copy and Share wait for it. */
  link: string | null;
  invited: number;
  joined: number;
  completed: number;
};

/** Every Founding Tester route answers with this envelope. */
export type FoundingTesterRead = {
  serverTime: string;
  foundingTester: FoundingTester;
  invites: TesterInvites;
};

/** A map point on an order. Absent until the platform knows one. */
export type OrderPoint = {
  lat: number;
  lng: number;
  label?: string | null;
};

/** The two halves of the digital payment. */
export type InstallmentCode = "downpayment" | "balance";

export type PaymentInstallment = {
  simulated?: boolean;
  /** Null until a supplier accepts and the exact money exists. */
  amountMinor: number | null;
  method: string;
  /**
   * `not_submitted | pending_confirmation | confirmed | legacy_confirmed |
   * rejected | not_required`. `not_required` is the balance on an order paid
   * in full. Kept a string: a status added after this build must not crash it.
   */
  status: string;
  reference: string | null;
  submittedAt: string | null;
  confirmedAt: string | null;
  rejectionReason?: string | null;
  rejectedAt?: string | null;
  proofFileId?: string | null;
};

export type OrderPayments = Partial<Record<InstallmentCode | "initial" | "final_online", PaymentInstallment>>;

/**
 * A photo the print shop filed while making the job (gridgo-api#112).
 *
 * `downloadUrl` is signed for a few minutes, exactly like artwork, and can be
 * missing when storage could not sign it — the photo still exists, so ask
 * `GET /files/:fileId/download-url` for a link rather than hiding it.
 */
export type ProductionPhoto = {
  fileId: string;
  contentType?: string;
  at?: string;
  downloadUrl?: string | null;
  downloadUrlExpiresAt?: string | null;
};

/**
 * The client's progress gallery. `status` is `waiting_for_photo |
 * photos_available` today; read it through `progressView`, which trusts the
 * photos over the word. Absent on an API that predates the gallery.
 */
export type ProductionProgress = {
  status: string;
  photos: ProductionPhoto[];
};

/**
 * The estimate shown before a supplier is assigned. Commission-inclusive and
 * client-safe; delivery is not in it, because no supplier location exists yet.
 */
export type PriceRange = {
  subtotalMinMinor: number;
  subtotalMaxMinor: number;
  /** `pending_supplier_assignment | final`. */
  deliveryFeeStatus: string;
};

export type DocumentPages = { total: number; range: string | null; printed: number };

// ---------------------------------------------------------------------------
// Colour pricing (gridgo-api `docs/COLOUR_PRICING_API.md`, report 0BE07331)
// ---------------------------------------------------------------------------

/** How copies are counted: both are pages × quantity sheets; only collating differs. */
export type QuantityMode = "copies_each_page" | "document_sets";

/** Tier codes: large format `none | up_to_25 | up_to_50 | above_50`, A3 `monochrome | full_colour`. */
export type ColourTier = "none" | "up_to_25" | "up_to_50" | "above_50" | "monochrome" | "full_colour" | (string & {});

export type ColourTierSet = "large_format" | "a3" | (string & {});

/**
 * One printed page's colour measure and price, as the client may see it.
 * Every amount is GRIDGO's, fee inside: `sheetPriceMinor` is the all-in sheet
 * rate (an alias of `clientSheetPriceMinor`), `clientPageTotalMinor` covers
 * every copy or set of this page. Null while the group cannot be priced.
 */
export type ColourPage = {
  fileId: string;
  /** One-based within its file. */
  page: number;
  strongColourBps: number;
  strongColourPercent?: number;
  tier: ColourTier | null;
  sheetPriceMinor: number | null;
  clientSheetPriceMinor?: number | null;
  clientPageTotalMinor?: number | null;
  clientPageRoundingMinor?: number | null;
  status?: "priced" | "needs_price_check" | (string & {});
  message?: string;
};

/** Where a colour line stands. Open: an unknown status is "not ready yet". */
export type ColourPricingStatus =
  | "configuration_required"
  | "artwork_upload_required"
  | "pending"
  | "failed"
  | "analysis_limit"
  | "unsupported"
  | "quantity_mode_required"
  | "multiple_file_page_range_unsupported"
  | "duplicate_artwork_unsupported"
  | "needs_price_check"
  | "priced"
  | "fixed_price"
  | (string & {});

/**
 * GRIDGO's colour measure of a line's artwork at the chosen paper and layout,
 * and — for a listing priced by colour — each page's price. An estimate: the
 * shop may ask to correct a page through a change request.
 */
export type ColourPricing = {
  version: number;
  status: ColourPricingStatus;
  pricedByColour: boolean;
  estimate?: boolean;
  quantityMode: QuantityMode | null;
  quantity: number;
  totalSheets: number | null;
  paperSize?: string;
  tierSet?: ColourTierSet;
  /** The line's all-in printing total; null until every page in its group is priced. */
  clientLineSubtotalMinor?: number | null;
  pagePriceBasis?: string;
  /** The one-colour service warning, verbatim from GRIDGO; never blocks. */
  warning: string | null;
  pages: ColourPage[];
  /** What was measured: layout, paper and the thresholds in force at the time. */
  request?: { layout?: string; thresholds?: { a3MonochromeMaxBps?: number } | null } | null;
};

/** A shop's colour correction on a change request, as the client sees it. */
export type ColourCorrection = {
  pages: ColourPage[];
  quantity: number;
  quantityMode: QuantityMode | null;
  totalSheets: number | null;
  clientLineSubtotalMinor?: number | null;
  originalClientLineSubtotalMinor: number | null;
  correctedClientLineSubtotalMinor: number | null;
};

/** The source file's own colour read, before a paper is chosen. */
export type FileColourAnalysis = {
  status: "pending" | "ready" | "failed" | (string & {});
  version: number;
  completedAt: string | null;
  pages?: { page: number; strongColourBps: number }[];
  error?: string;
};

/** The M4.08 guide's resolution advice for a per-page listing. */
export type PrepareFileAdvice = {
  recommendedDpi: { min: number; max: number };
  resolutionAffectsPrice: boolean;
};

/** The size metadata a client may see; never the shop's tier rates. */
export type ColourListingSize = {
  paperSize: string;
  tierSet: ColourTierSet;
  offeredTiers: ColourTier[];
};

export type ProductionProductSelectionChoice = {
  id?: string;
  group?: string;
  name?: string;
};

/** Immutable preview product selection snapshotted on placed orders. */
export type ProductionProductSelection = {
  productId?: string;
  version?: number;
  name?: string;
  description?: string;
  mode?: string;
  quantity?: number;
  choices?: ProductionProductSelectionChoice[];
  rush?: boolean;
  cellId?: string;
  size?: string;
  material?: string;
  packQty?: number;
  widthMilli?: number;
  heightMilli?: number;
  lengthMilli?: number;
  unit?: string;
};

/** Immutable Ask terms snapshotted alongside productSelection on accepted Ask orders. */
export type ProductionAgreedTerms = {
  use?: string;
  placement?: string;
  recommendedOptions?: string;
};

export type ProductionItem = {
  /** Immutable preview product selection for production parties; absent on non-preview orders. */
  productSelection?: ProductionProductSelection | null;
  /** Immutable accepted Ask terms for production parties; absent on fixed-price and non-preview orders. */
  agreedTerms?: ProductionAgreedTerms | null;
  /** The product it is, kept with the line; null or absent on an order from before. */
  subcategoryCode?: string | null;
  documentPages?: DocumentPages | null;
  /** Copies or sets, snapshotted at checkout; null on other products. */
  quantityMode?: QuantityMode | null;
  totalSheets?: number | null;
  /** The colour measure and page prices frozen at checkout: the dispute evidence. */
  colourPricing?: ColourPricing | null;
  /** The latest applied colour correction on this item. */
  agreedColourCorrection?: (ColourCorrection & { id: string; appliedAt: string }) | null;
  id: string;
  itemName: string;
  quantity: number;
  pricingUnit: string | null;
  packageQty: number | null;
  measurement: { pages?: number; widthMilli?: number; heightMilli?: number; lengthMilli?: number; unit?: string | null } | null;
  structuredSpec: Record<string, unknown>;
  options: { groupName: string; label: string }[];
  /** The first ready image or PDF among its files: the preview's source. */
  artworkPreviewFileId?: string | null;
  artworkFileId: string | null;
  mockupFileId: string | null;
  /** Design links snapshotted at checkout; absent on an API from before them. */
  artworkLinks?: ArtworkLink[];
  /**
   * Every file and link on this item, in the client's order, with labels
   * (gridgo-api#243). Absent on an API from before — read it through
   * `lineAttachments`.
   */
  artworkAttachments?: ArtworkAttachment[];
  /**
   * The client's note for this item, masked and frozen at checkout (gridgo-api
   * `docs/ORDER_CHANGES_API.md`). Empty when they wrote none; absent on an API
   * from before notes.
   */
  specialInstructions?: string;
  /** The latest change the client approved (and paid for) on this item. */
  agreedChange?: { id: string; proposedSpec: string; appliedAt: string } | null;
  /** The artwork check frozen at checkout, acceptances included; null before it. */
  artworkGuidance?: ArtworkGuidance | null;
  /** The layout agreed at checkout; null for a product without layouts. */
  printLayout?: PrintLayoutCode | null;
  /** The fit check as the client saw it at checkout. */
  printLayoutCheck?: PrintLayoutCheck | null;  /**
   * The client's exact colours (gridgo-api `docs/EXACT_COLOURS_API.md`):
   * `[]` when none. Absent on an API from before them — `colorTargetsOf`.
   */
  colorTargets?: ColorTarget[];
  /** The colours GRIDGO read from each uploaded file; design links have none. */
  artworkColors?: ArtworkColorsEntry[];
  /**
   * The cover and spine agreed at checkout. Null for a product that does not
   * ask, or an order from before; `status: "not_given"` when it asked and
   * the client gave nothing.
   */
  coverSpine?: CoverSpineRecord | null;
};

/**
 * A shop's formal request to change an order after it took the job
 * (gridgo-api `docs/ORDER_CHANGES_API.md`, report F9FCD485). The client
 * projection carries one fee-inclusive `totalMinor` and never the shop's
 * extra or GRIDGO's fee. Statuses are open strings: `pending` (asks the
 * client), `pending_payment` (approved, not paid), `pending_confirmation`
 * (transfer with Operations), `applied`, `declined`, `closed`.
 */
export type OrderChangePayment = {
  proofFileId: string;
  reference: string;
  submittedAt: string;
  confirmedAt?: string;
  rejectedAt?: string;
  reason?: string;
};

export type OrderChangeRequest = {
  id: string;
  orderId: string;
  lineItemId: string | null;
  status: string;
  version: number;
  /** What the client pays for the change, GRIDGO's fee inside. Zero is free. */
  totalMinor: number;
  createdAt: string;
  reason: string;
  /** Masked amendment to the specification; empty on a time-only request. */
  proposedSpec?: string | null;
  /** A shop's corrected colour measure and page prices, when that is the change. */
  colourCorrection?: ColourCorrection | null;
  /** The new client promise a time change would set. */
  proposedPromiseBy?: string | null;
  /** The note the item carried when the shop asked. */
  originalInstructions?: string;
  answeredAt?: string;
  appliedAt?: string;
  closedAt?: string;
  closureReason?: string;
  payment?: OrderChangePayment | null;
  paymentHistory?: OrderChangePayment[];
  /** Operations' reason, after a transfer they could not match. */
  rejectionReason?: string | null;
};

/** The shop's tick that it read the notes, as the client may see it. */
export type SpecialInstructionsAcknowledgement = {
  at: string;
  lines?: { lineItemId: string; text: string }[];
  text?: string;
};

export type DropoffConfirmation =
  | { status: "pending"; requestedAt: string }
  | { status: "confirmed"; requestedAt: string; answeredAt: string; point: OrderPoint }
  | { status: "needs_review"; requestedAt: string; answeredAt: string; requestedPoint: OrderPoint };

export type DropoffAnswer = { action: "confirm" } | { action: "change"; point: OrderPoint };

/**
 * The delivery pin a door-delivery order is taken to (gridgo-api
 * `docs/DELIVERY_PIN_API.md`, report 6C8DE953). Created when production
 * finishes; the client confirms they will be there, and may change it once
 * before the first rider assignment. Statuses are open strings: an unknown one
 * must never crash the order screen.
 */
export type DeliveryPinPoint = { lat: number; lng: number; label: string };

export type DeliveryPinPayment = {
  proofFileId: string;
  reference: string;
  submittedAt: string;
  amountMinor?: number;
  confirmedAt?: string;
};

export type DeliveryPinChange = {
  id: string;
  /** `pending_payment` | `pending_confirmation` | `applied`. */
  status: string;
  point: DeliveryPinPoint;
  /** Zone key, as `settings.deliveryFeeBands[].zone`. */
  zone: string;
  distanceMeters: number;
  deliveryFeeMinor: number;
  /** New fee minus the order's checkout fee: positive is owed, negative is credited. */
  feeDifferenceMinor: number;
  createdAt: string;
  appliedAt?: string | null;
  /** The delivery-fee credit's refund request, on a lower fee. */
  refundRequestId?: string | null;
  payment?: DeliveryPinPayment | null;
  /** Operations' reason, after a rejected surcharge proof. */
  rejectionReason?: string | null;
};

export type DeliveryPin = {
  version: number;
  /** `pending` | `confirmed`. */
  status: string;
  requestedAt: string;
  confirmedAt: string | null;
  /** The pin in use now: the original, or an applied change. */
  point: DeliveryPinPoint;
  zone: string;
  notes: string;
  /** Empty means the client receives it. */
  receiverName: string;
  changeUsed: boolean;
  canConfirm: boolean;
  canChange: boolean;
  original?: DeliveryPinPoint;
  change?: DeliveryPinChange | null;
};

export type DeliveryPinPreview = {
  point: DeliveryPinPoint;
  zone: string;
  distanceMeters: number;
  deliveryFeeMinor: number;
  feeDifferenceMinor: number;
};

/**
 * One print job as the client is allowed to see it.
 *
 * Money is printing, the service fee, delivery and total. The shop's own
 * price under a different name is still withheld — `subtotalMinor` is the
 * print line, not the supplier settlement.
 */
/** Client-safe cash data; private rider wallets and shop settlements stay on the API. */
export type OrderCash = { method: "cash"; status: string; version: number };
export type CashRepayment = {
  status: "none" | "pending" | "rejected" | "confirmed";
  submittedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
};
export type CashDetail = {
  version: number;
  status: string;
  amountDueMinor: number;
  collectedAt: string | null;
  noShowApprovedAt: string | null;
  repaymentConfirmedAt: string | null;
  /** Missing on an older API; interpreted as no submission. */
  repayment?: CashRepayment;
};
export type CashRepaymentBody = {
  expectedVersion: number;
  amountMinor: number;
  reference: string;
  proofFileId: string;
};

/** A shop's logo, signed like a catalogue photo (`downloadUrl`); the stub alone during a signing outage. */
export type ShopLogo = {
  fileId: string;
  url?: string;
  downloadUrl?: string | null;
  downloadUrlExpiresAt?: string | null;
  thumbUrl?: string | null;
  thumbCacheKey?: string | null;
  mediumUrl?: string | null;
  mediumCacheKey?: string | null;
  hasSmallCopy?: boolean;
};

export type HeldPayment = {
  status: "held" | "disputed" | "released" | "refund_pending" | "refunded";
  releaseDueAt: string | null;
  releasedAt: string | null;
  releasedBy: "client" | "timer" | null;
  simulated?: boolean;
};

export type BigOrderItem = { quantity: number; serviceId?: string; subcategoryCode?: string; express?: string };
export type BigOrderCheck = {
  isBigOrder: boolean;
  triggers: BigOrderTrigger[];
};

export type Order = {
  heldPayment?: HeldPayment | null;
  /** Client projection only, absent before big-order flagging or below the limit. */
  bigOrder?: { isBigOrder: true; status: string; flaggedAt: string; triggers: BigOrderTrigger[] };
  groupOrder?: { id: string } | null;
  cash?: OrderCash;
  id: string;
  /**
   * The shop's display name on the client's own Express order (gridgo-api#484,
   * report 18CA1296). Null when the shop set none; never sent for a home
   * printer, and never a person's name.
   */
  shopName?: string | null;
  /** The shop's logo on the client's own Express order; never sent for a home printer. */
  logo?: ShopLogo | null;
  /** Whether this order has already been rated, so a client is asked once. */
  rated?: boolean;
  clientId: string;
  supplierId: string | null;
  riderId: string | null;
  state: string;
  productId: string;
  title: string;
  quantity: number;
  /** Catalog unit for {@link describeQuantity}, when the order has no productId. */
  unit?: string;
  size: string;
  material: string;
  /** Optional finish from the platform taxonomy. */
  finish?: string | null;
  deadline: string | null;
  address: string;
  zone: string;
  /**
   * The shops' own figure for the items — what they are paid. Null until a
   * supplier accepts. Never drawn on its own: the client reads it plus
   * `serviceFeeMinor` (`orderItemsMinor` in `lib/orderState.ts`).
   */
  subtotalMinor: number | null;
  /**
   * GRIDGO's charge on the items, as the order was written. The live rate
   * lives on `GET /settings`; this is the amount billed.
   */
  serviceFeeMinor?: number | null;
  /** The rate this order was priced at, in basis points. */
  serviceFeeRateBps?: number | null;
  /** Distance band fee. Null until the supplier's shop is known. */
  deliveryFeeMinor: number | null;
  /** Subtotal + service fee + delivery. Null until a supplier accepts. */
  totalMinor: number | null;
  /** The invoice number GRIDGO issued with this order, when one exists. */
  invoiceNumber?: string | null;
  /** An approved organization's discount, already inside `totalMinor`. */
  organizationDiscountMinor?: number;
  /** The GRIDGO-funded voucher this order used, already inside `totalMinor` (gridgo-api#204). */
  voucher?: VoucherLine | null;
  voucherDiscountMinor?: number;
  /** A member perk taken out of GRIDGO's fee, already out of `totalMinor`. */
  memberPerkMinor?: number | null;
  memberPerk?: MemberPerkLine | null;
  /** The officer of record when the order was placed. Never today's officer. */
  organizationOfficer?: OrganizationOfficerSnapshot | null;
  /** A printed-invoice request this client filed, when there is one. */
  physicalInvoiceRequest?: PhysicalInvoiceRequest | null;
  downpaymentMinor: number | null;
  balanceMinor: number | null;
  /**
   * The share of the total this order takes up front, snapshotted when it was
   * written: 100 for paid in full, 75 on the old two-half plan. Absent on an
   * older payload — read it through `downpaymentPercentOf` in `lib/payment.ts`.
   */
  downpaymentPercent?: number | null;
  /** Supplier shop → delivery address, once both are known. */
  deliveryDistanceMeters?: number | null;
  priceRange?: PriceRange | null;
  payments?: OrderPayments;
  /**
   * Why Operations turned the artwork back, from the latest correction they
   * asked for (gridgo-api#115). Null when there is none to show; absent on an
   * API from before it. Read it through `correctionReason`.
   */
  correction?: { reason: string; requestedAt: string | null } | null;
  /** Progress photos, or the honest lack of one. See `lib/productionProgress.ts`. */
  productionProgress?: ProductionProgress | null;
  /** Packed-work photos, separate from production and payout evidence. */
  packingProgress?: ProductionProgress | null;
  /**
   * Messages with the rider: `open` while they have the job, `read_only` for
   * a day after delivery, absent otherwise. Read it through `deliveryChatOf`.
   */
  deliveryChat?: DeliveryChatSummary | null;
  /**
   * The masked conversation with the print shop (gridgo-client#246): its
   * window and the server's reminder, never counts. Read it through `shopChatOf`.
   */
  clientShopChat?: unknown;
  /** The live tracker (report 83C6494A). Read it through `trackerOf` in `lib/orderTracker.ts`. */
  tracker?: unknown;
  /**
   * The rider's six delivery steps, always in order (gridgo-api#217): sent on
   * every delivery order whether or not a position is shared. Absent on an
   * older API — read through `deliveryMilestonesOf` (`lib/tracking.ts`).
   */
  deliveryMilestones?: DeliveryMilestone[] | null;
  paymentMethod: string | null;
  /** Regular orders may expose only the frozen installments. */
  paymentStatus?: string | null;
  /** When the client was told a supplier accepted. Payment is gated on it. */
  assignmentNotifiedAt?: string | null;
  issueWindowOpenedAt?: string | null;
  issueWindowExpiresAt?: string | null;
  promisedDate: string | null;
  /** Client promise, projected by GRIDGO with the queue and working calendar. */
  promiseBy?: string | null;
  /**
   * The Tight, Secured or Rush answer checkout snapshotted (gridgo-api#292).
   * `promiseBy` stays the promise: a reschedule moves it, never this.
   */
  scheduling?: Scheduling | null;
  /**
   * Printing finished before the shop's own deadline (gridgo-api#219). Says
   * nothing about dispatch; `readyLabel` is the API's words for it.
   */
  readyEarly?: boolean;
  readyLabel?: string | null;
  /** Display string only — never file identity. See docs/STORAGE_API.md. */
  artworkName: string | null;
  /** Stored artwork ids, newest last. Empty is valid. */
  artworkFileIds?: string[];
  mockupFileIds?: string[];
  productionItems?: ProductionItem[];
  /**
   * The approval record's summary (gridgo-api `docs/APPROVAL_PROOF_API.md`):
   * what the order requires and the records kept. The full records are read
   * through `getApprovalProof`. Absent on an API from before it.
   */
  approvalProof?: OrderApprovalProof | null;
  /**
   * Whether the client collects this order or has it delivered.
   *
   * Collecting means the GRIDGO Office counter, not the shop that printed it —
   * a rider still carries the job there. So the whole travel half of the
   * vocabulary changes: nothing is ever "out for delivery" to a client who is
   * coming to fetch it themselves.
   */
  /** `express` on an Express document order; `scan_copy` on a Scan and copy paper-original order. */
  orderType?: "express" | "scan_copy" | (string & {});
  /** The Express projection; present only when `orderType` is `express`. */
  expressOrder?: ExpressOrder | null;
  /** The Scan and copy projection; present only when `orderType` is `scan_copy`. */
  scanCopy?: ScanCopyOrder | null;
  fulfillmentMode?: FulfilmentMode | null;
  /** Supplier shop, once a supplier is assigned. Where the client collects. */
  pickup?: OrderPoint | null;
  /**
   * `home` when a home printer has the job (gridgo-api `docs/HOME_PRINTERS_API.md`).
   * Its `pickup` is then `{barangay}` only, plus `street` once a pickup is fully
   * paid — never coordinates.
   */
  printerType?: "shop" | "home" | (string & {});
  barangay?: string | null;
  verificationLevel?: "verified" | "starter" | (string & {});
  /** Delivery destination. */
  dropoff?: OrderPoint | null;
  dropoffConfirmation?: DropoffConfirmation | null;
  /** Production-finished pin confirmation and its one change. Absent on legacy and pick-up orders. */
  deliveryPin?: DeliveryPin | null;
  /** The delivery fee after an applied pin change; `deliveryFeeMinor` stays the checkout figure. */
  effectiveDeliveryFeeMinor?: number;
  /** The checkout total plus an applied pin change's difference. */
  effectiveTotalMinor?: number;
  /** Every change request on this order, settled ones included. */
  changeRequests?: OrderChangeRequest[];
  /** A legacy order-level note, from before notes were per item. */
  specialInstructions?: string;
  /** Present once the shop ticked that it read the notes. */
  specialInstructionsAcknowledgement?: SpecialInstructionsAcknowledgement | null;
  /** What the client paid for approved changes, on top of checkout. */
  supplementalTotalMinor?: number;
  /** Checkout plus approved changes (an applied pin change is reported apart). */
  totalIncludingSupplementsMinor?: number;
  /** The choice made before matching, snapshotted at checkout (gridgo-api#148). */
  requestFulfillment?: RequestFulfilment | null;
  /** A pick-up order's hub hours and fee as they stood at checkout. */
  hubPickup?: HubPickup | null;
  /** The hub fee on a pick-up order, already inside `deliveryFeeMinor`. */
  pickupFeeMinor?: number | null;
  /**
   * GRIDGO's check of the artwork before the shop hears of the job
   * (gridgo-api#122). `pending` from checkout until Operations passes it.
   */
  fileCheck?: OrderFileCheck | null;
  /**
   * When GRIDGO reviews the artwork, while that review is still pending
   * (gridgo-api#203, `docs/OPERATING_HOURS_API.md`). Absent once the check is
   * done, and on an order from before operating hours.
   */
  review?: OrderReview | null;
  /** True while a refund request is open: work and new payments are paused. */
  refundHold?: boolean;
  /** `cancelled | fulfilled_with_refund` once a refund was settled. */
  refundDisposition?: string | null;
  /** A settled refund turned the unpaid installment into history, not a debt. */
  unpaidBalanceCancelled?: boolean;
  /**
   * The assigned shop timed out, declined or cancelled, and the client chooses
   * a replacement or a full refund (gridgo-api `docs/SHOP_RECOVERY_API.md`).
   * Read through `lib/shopRecovery.ts`.
   */
  shopRecovery?: ShopRecovery | null;
  /** Every accepted move to another shop, with its prices (gridgo-api#225). */
  shopMoves?: ShopMove[];
  /**
   * The shop asked for a later deadline (gridgo-api
   * `docs/ORDER_RESCHEDULE_API.md`). Read through `lib/reschedule.ts`.
   */
  rescheduleRequest?: RescheduleRequest | null;
  /**
   * Set when this order is one shop group of a multi-shop basket
   * (gridgo-api `docs/MULTI_SHOP_CHECKOUT_API.md`). The group is an ordinary
   * order with its own job, rider and refunds; the basket holds the one
   * payment and the one receipt. Read through `lib/basketGroups.ts`.
   */
  basketId?: string | null;
  /** "Shop A", "Shop B" — never the shop's identity. */
  groupLabel?: string | null;
  /**
   * Sample First (gridgo-api#222): `["sample"]` on a paid sample,
   * `["batch_from_sample"]` on the batch ordered from it. Read through
   * `orderSampleLink` in `lib/sampleFirst.ts`.
   */
  orderTags?: string[];
  /** The sample's batch draft, on both orders. */
  sampleBatchDraftId?: string | null;
  /** On a batch: the sample it was made to match. */
  sampleOrderId?: string | null;
  /** On a sample: the batch, once ordered. */
  batchOrderId?: string | null;
  /** What the client decided about the sample: the batch's standard. */
  sampleDecision?: SampleDecision | null;
  /** On a batch: which price it was ordered at. */
  sampleBatchPricing?: { pricing: SampleBatchPricing; heldUntil: string | null } | null;
  /**
   * Which of this shop's deliveries this is, and how many it has, once the
   * client split one shop into separate deliveries (gridgo-api#275,
   * `docs/SHOP_DELIVERIES_API.md`). Absent for a shop delivering once.
   */
  deliveryNumber?: number;
  shopDeliveryCount?: number;
  /**
   * The basket's one deadline, from before each product kept its own date
   * (gridgo-client#189). A group's own date is its `deadline`.
   */
  basketDeadline?: string | null;
  createdAt: string;
  updatedAt: string;
  /**
   * The job's history. Current APIs send the client `{at, state, note}` with
   * GRIDGO's plain wording; older ones also sent who acted and free-text notes,
   * which is why notes are only drawn from the plain projection
   * (`lib/orderHistory.ts`).
   */
  timeline: {
    at: string;
    state: string;
    by?: string;
    note?: string;
    fileId?: string;
    /** Only on an older payload: a shop payout stage. Never drawn. */
    milestoneCode?: string;
  }[];
};

/** The client's view of the artwork check: no reviewer, a reason only on a failure. */
export type OrderFileCheck = {
  status: "pending" | "passed" | "failed" | "cancelled" | (string & {});
  requestedAt?: string | null;
  reviewedAt?: string | null;
  reason?: string | null;
};

/** The four fixed zones. Labels come from the API; never re-spell them. */
export type DistanceZoneKey = "nearby" | "away" | "long_distance" | "out_of_zone";

/** Where a shop sits relative to the client's drop-off, as a word. */
export type DistanceZone = { key: DistanceZoneKey | (string & {}); label: string };

/**
 * One row of `settings.deliveryFeeBands`. The first three zones are a flat
 * `feeMinor`; Out of Zone has none and is `baseFeeMinor + perKmMinor` for
 * every started kilometre. `zone` / `label` are absent on an API from before
 * the zones (gridgo-api#121), which priced every band flat.
 */
export type DeliveryFeeBand = {
  zone?: DistanceZoneKey | (string & {});
  label?: string;
  /** Inclusive. Null on the last, open-ended band. */
  maxDistanceMeters: number | null;
  feeMinor?: number;
  baseFeeMinor?: number;
  perKmMinor?: number;
};

/** A shop's established rating. Absent below five reviews — never zero. */
export type ShopRating = { average: number; count: number };

export type BigOrderTrigger = {
  serviceId: string;
  serviceName: string;
  subcategoryCode: string;
  express: string | null;
  orderedQuantity: number;
  limitQuantity: number;
  limitUnit: string;
};

/** Platform-wide operational settings. The issue window is one of them. */
export type PlatformSettings = {
  /** Scan and copy (paper-original drop-off orders, gridgo-api `docs/SCAN_AND_COPY_API.md`). Default off. */
  scanAndCopy?: { enabled: boolean; minimumScanFeeMinor: number };
  fixedPriceExpress?: { enabled: boolean };
  heldPayments?: { enabled: boolean };
  /** Services through agreement and payment. No opt-in on older deployments. */
  newOrderFlow?: { enabled: boolean };
  oneOrderFlow?: { enabled: boolean };
  /** Independent per-product checks and queue (gridgo-api/docs/BIG_ORDERS_API.md). */
  bigOrders?: { enabled: boolean };
  approvalProofRequired?: boolean;
  expressFileReplacementEnabled?: boolean;
  /** An Express order may carry design links beside its files (`lib/expressDesignLinks.ts`). Absent on an older GRIDGO. */
  expressDesignLinks?: boolean;
  /** A shop may lower an Express price before the client pays (gridgo-api#570). Absent on an older GRIDGO. */
  expressPriceLoweringEnabled?: boolean;
  expressFileReplacementAcknowledgementRequired?: boolean;
  cash?: { enabled: boolean; limitMinor: number; noShowWaitSeconds?: number };
  /** Express Light colour's upper limit in basis points (CEB14BA0; default 2500). */
  expressLightColourMaxBps?: number;
  issueWindowHours: number;
  /**
   * The four delivery zones, in order: Nearby, Away, Long Distance, Out of
   * Zone. One table drives both the word a client reads and the fee they pay
   * — price it through `deliveryFeeForDistance` (`lib/distanceZone.ts`).
   */
  deliveryFeeBands: DeliveryFeeBand[];
  /**
   * GRIDGO's own charge, in basis points of the items subtotal. Never a
   * constant in the app: Operations changes it without a release, and a stale
   * copy here would disagree with what the client is billed.
   */
  serviceFeeRateBps: number;
  /**
   * Whether checkout names the fee. The pesos stay inside Printing either
   * way. Absent on an older payload; treat as shown.
   */
  serviceFeeVisibleToClient?: boolean;
  /**
   * Whether a client may file a new printed-invoice request. Super Admin
   * writes it; absent or false means off. A request already on the order
   * stays visible either way.
   */
  physicalInvoiceRequestsEnabled?: boolean;
  /**
   * How many days a sampled batch keeps its price after the sample arrives
   * (gridgo-api#222, default 14). A draft keeps the length it was ordered
   * under, so a screen reads the draft's own `holdDays` first.
   */
  sampleBatchHoldDays?: number;
  /**
   * The share of the total a new order takes up front: 100 (paid in full) or
   * 75. Absent on an API that predates the setting, which still writes 75/25
   * orders — read it through `settingsDownpaymentPercent`.
   */
  downpaymentPercent?: number;
  /**
   * GRIDGO Office as a pick-up hub (gridgo-api#148): its fixed point, the
   * hours Super Admin set, and the flat pick-up fee. `schedule: null` means
   * nobody has set hours yet — say so, never invent opening days. Absent on
   * an API from before the hub settings.
   */
  hubPickup?: HubPickup;
  /** Availability for new orders only; missing means off. */
  hubPickupEnabled?: boolean;
  /** The approved-organization discount on printing. Absent on an older API. */
  organizationDiscountRateBps?: number;
  /** How often a delivery map asks for the rider's position (15–30 s). */
  riderLocationRefreshIntervalSeconds?: number;
  /** After this long without a fix the rider's position is out of date. */
  riderLocationStaleAfterSeconds?: number;
  /** GRIDGO's opening hours (gridgo-api#203). Absent on an older API. */
  operatingHours?: OperatingHours;
  /** Artwork targets per product type. Absent on an older API. */
  artworkGuidance?: ArtworkGuidanceSettings;
  /**
   * Super Admin's thresholds for "strong colour" (gridgo-api
   * `docs/COLOUR_PRICING_API.md`). Only `a3MonochromeMaxBps` is read here, to
   * name the A3 colour levels; absent on an older API.
   */
  colourDetection?: { minSaturationBps: number; minLightnessBps: number; maxLightnessBps: number; a3MonochromeMaxBps: number };
  /**
   * Whether closed-for-hours Express shops show their greyed Express price on
   * the map pin and card (gridgo-api#597, PR #618). Absent or false means off.
   */
  closedShopPrice?: { enabled: boolean };
  /**
   * Whether the Express map shows a shop's photos, reviews and profile
   * (gridgo-client#560, `docs/SHOP_PROFILE_API.md`). Absent or false means off.
   */
  shopProfile?: { enabled: boolean };
  /**
   * Invite a friend release switch (gridgo-api#596, `docs/INVITE_FRIEND_API.md`).
   * Absent on an older GRIDGO, which reads as off: today's invite screen and no
   * Invite code field at sign-up.
   */
  inviteFriend?: { enabled: boolean };
  /**
   * Whether checkout refuses a hardbound line without its cover and spine
   * (gridgo-api `docs/HARDBOUND_COVER_API.md`). Absent reads as off. A line
   * says the same per item in `coverSpineRequired`.
   */
  coverSpineRequired?: boolean;
};

/**
 * GRIDGO's own opening hours (gridgo-api#203). Artwork is reviewed only
 * while GRIDGO is open; Super Admin edits the week, the closures and the
 * review time without a release. Same calendar shape as the hub's.
 */
export type OperatingHours = {
  timeZone: string;
  schedule: HubSchedule;
  /** Working minutes an artwork review takes. */
  artworkReviewMinutes: number;
  /** Review time for work shorter than a shop's working day (gridgo-api#292). */
  sameDayReviewMinutes?: number;
  /**
   * Minutes after Davao midnight from which today is no longer a ready date
   * (default 960 = 4:00 PM). Absent on an older API.
   */
  priorityDispatchCutoffMinute?: number;
};

/**
 * Where artwork review stands at the moment GRIDGO answered: open now or
 * not, and when a review started now would begin and finish. Every instant
 * is GRIDGO's own — the phone never works these out.
 */
export type OperatingStatus = {
  timeZone: string;
  isOpenNow: boolean;
  artworkReviewMinutes: number;
  scheduledReviewAt: string;
  reviewCompletesAt: string;
  /** A closure pushes the review later than an ordinary week would. */
  reviewDelayed: boolean;
};

/** A cart's notice while GRIDGO is closed: review timing plus the latest ready-by. */
export type CheckoutNotice = OperatingStatus & {
  code: "outside_operating_hours" | (string & {});
  /** Latest group promise; null while any group cannot be estimated. */
  readyBy: string | null;
};

/** A placed order's pending review, as the client may see it. */
export type OrderReview = OperatingStatus & {
  status: "waiting_for_review" | (string & {});
  /** "Waiting for review" — GRIDGO's own words for the chip. */
  label: string;
  originallyScheduledReviewAt?: string | null;
  /** `outside_operating_hours` while GRIDGO is closed, else null. */
  outsideHoursNotice?: string | null;
  /** The order's client promise; review delays never move it. */
  readyBy?: string | null;
};

/** One opening window in the hub's week. Weekday 0 is Sunday. */
export type HubOpeningWindow = { weekday: number; opensMinute: number; closesMinute: number };

/** A run of days the hub is shut, inclusive, as `YYYY-MM-DD`. */
export type HubClosure = { startDay: string; endDay: string; reason?: string | null };

export type HubSchedule = {
  /** The hub's offset from UTC; Davao is +480. Minutes in `week` are local to it. */
  utcOffsetMinutes: number;
  week: HubOpeningWindow[];
  closures?: HubClosure[];
};

export type HubPickup = {
  point?: OrderPoint;
  schedule: HubSchedule | null;
  /** Once per order, already inside any delivery total it is quoted in. */
  feeMinor: number;
};

/** Platform-defined categories, materials and finishes. */
export type TaxonomyPayload = {
  categories: {
    id: string;
    code: string;
    name: string;
    productFamilyIds: string[];
    active: boolean;
  }[];
  materials: { id: string; code: string; name: string; categoryCodes: string[]; active: boolean }[];
  finishes: { id: string; code: string; name: string; categoryCodes: string[]; active: boolean }[];
};

/**
 * Legacy address zone — a named part of Davao, and nothing more.
 * Delivery is priced by distance band now; a zone carries no fee.
 */
export type Zone = {
  id: string;
  code: string;
  name: string;
  active: boolean;
};

/** Public file record from the storage API. `objectKey` is never returned. */
/**
 * What the file said about itself, read by GRIDGO when it was uploaded.
 *
 * Every field is advisory. A scan at 96 DPI and the same scan at 300 DPI are
 * the same pixels and different pieces of paper, so the client may overrule
 * any of it — this fills a field in, it does not decide one.
 *
 * Absent entirely when the file said nothing readable, which is a real and
 * common answer: a PNG with no declared density has a pixel size and no
 * physical one.
 */
export type DetectedArtwork = {
  /** "document" is a Word file: read for its page count only, never rendered. */
  kind: "pdf" | "raster" | "document";
  /** Pages in a PDF or Word file; 1 for an image; null when the file would not say. */
  pageCount: number | null;
  pixelWidth: number | null;
  pixelHeight: number | null;
  dpi: number | null;
  /** Always "mm" when a physical size was read at all. */
  measureUnit: "mm" | null;
  /** Thousandths of a millimetre, so no float carries a measurement. */
  widthMilli: number | null;
  printSize?: { widthInches: number; heightInches: number; widthFeet: number; heightFeet: number } | null;
  heightMilli: number | null;
  /** "A4", "Letter" — null when the size matches no name GRIDGO knows. */
  pageSize: string | null;
  orientation: "portrait" | "landscape" | "square" | null;
  /**
   * Every page's largest short and long side, either way round, and whether
   * the pages differ (gridgo-api `docs/PRINT_LAYOUT_API.md`). Null when the
   * page size is unknown; absent on an older API or an older upload.
   */
  pageEnvelope?: { shortSideMilli: number; longSideMilli: number; mixed: boolean } | null;
  /**
   * The colour mode the file names (gridgo-api `docs/ARTWORK_GUIDANCE_API.md`).
   * Null when it states none (Word, a PDF naming no colour space); absent on
   * an older API. Read through `colorModeLabel`.
   */
  colorMode?: ArtworkColorMode | null;
};

/** `mixed` is a PDF that names both RGB and CMYK colour spaces. */
export type ArtworkColorMode = "rgb" | "cmyk" | "grayscale" | "mixed" | (string & {});

/**
 * One product type's artwork targets, which Super Admin edits
 * (`settings.artworkGuidance`). `minimumDpi` is measured at the ordered size;
 * null means no resolution check. `acceptsRgb: false` expects CMYK.
 */
export type ArtworkGuidanceRule = { minimumDpi: number | null; acceptsRgb: boolean };

export type ArtworkGuidanceSettings = {
  version: number;
  default: ArtworkGuidanceRule;
  /** Keyed by taxonomy subcategory code, the same as `listing.subcategoryCode`. */
  subcategories: Record<string, ArtworkGuidanceRule>;
};

/**
 * Something GRIDGO advises about one file. A warning never blocks: the client
 * uploads another file or accepts it. `acceptedAt` is null until accepted.
 * Codes are open strings — an unknown one is drawn generically.
 */
export type ArtworkWarning =
  | { code: "low_resolution"; effectiveDpi: number; minimumDpi: number; acceptedAt: string | null }
  | { code: "color_mode"; colorMode: ArtworkColorMode; expectedColorMode: ArtworkColorMode; acceptedAt: string | null };

export type ArtworkGuidanceFile = {
  fileId: string;
  colorMode: ArtworkColorMode | null;
  pixelWidth: number | null;
  pixelHeight: number | null;
  /** At the ordered size, on the limiting side; null without pixels or a size. */
  effectiveDpi: number | null;
  warnings: ArtworkWarning[];
};

/**
 * GRIDGO's judgement of a line's uploaded files against its product type, at
 * the size ordered. On a cart line it is live; on an order's production item
 * it is the record frozen at checkout (`version`, `evaluatedAt`), and null on
 * orders from before it.
 */
export type ArtworkGuidance = {
  subcategoryCode: string | null;
  minimumDpi: number | null;
  acceptsRgb: boolean;
  expectedColorMode: ArtworkColorMode | null;
  /** Thousandths of a millimetre; null when the line names no size. */
  orderedSize: { widthMilli: number; heightMilli: number } | null;
  files: ArtworkGuidanceFile[];
  openWarningCount: number;
  version?: number;
  evaluatedAt?: string;
};

export type StoredFile = {
  fileId: string;
  purpose: string;
  originalFilename: string;
  declaredContentType: string | null;
  detectedContentType: string;
  size: number;
  ownerId: string;
  state: string;
  createdAt: string;
  readyAt: string | null;
  /** Set once deletion was asked for, and once the bytes were removed. */
  deleteRequestedAt?: string | null;
  deletedAt?: string | null;
  /**
   * Where the file is attached. A client is sent `{type, id}` only: `field`
   * says which slot, and that is ops' working detail.
   */
  references: { type: string; id: string; field?: string }[];
  /**
   * When the client saved this file to My files (gridgo-api#325). Sent only on
   * the owning client's own artwork and mockups — `null` when not saved; absent
   * on every other file and on an older API, which has no My files at all.
   */
  savedAt?: string | null;
  /** Present only when the bytes carried something worth reading. */
  detected?: DetectedArtwork;
  /**
   * GRIDGO's structural check of uploaded artwork (gridgo-api#122). `ready`
   * means uploaded, not approved: a `failed` file is refused at checkout and
   * has to be replaced. Absent on an older API and on non-artwork files.
   */
  artworkCheck?: ArtworkFileCheck | null;
  /** The file's own colour read, queued at upload (artwork only). */
  colourAnalysis?: FileColourAnalysis | null;
  /**
   * The artwork's visual-proof picture (gridgo-api#232). Only artwork has one;
   * absent on an older API and on every other purpose. Read through
   * `lib/artworkPreview.ts`.
   */
  preview?: ArtworkFilePreview | null;
};

export type ArtworkFilePreview = {
  /** `pending` is rendered on first read; it is not "unsupported". */
  status: "pending" | "ready" | "failed" | "unsupported" | (string & {});
  /** Resolver paths, not image URLs: each answers a signed `url`. */
  downloadUrlPath?: string;
  retryPath?: string;
  /** A stable code; `preview_word_not_available` for every Word file. */
  error?: string | null;
};

/** A signed link to the preview picture: PNG for a PDF's page 1, the original for an image. */
export type ArtworkPreviewLink = {
  fileId: string;
  contentType: string;
  page: number;
  url: string;
  expiresAt: string;
  expiresInSeconds: number;
};

export type ArtworkFileCheck = {
  status: "passed" | "failed" | (string & {});
  checkedAt?: string | null;
  reason?: string | null;
  /** Plain words for the client; never branch on them. */
  message?: string | null;
};

/** Newest rider position for an order, or null when none has been shared. */
export type LocationPing = {
  id: string;
  orderId: string;
  riderId: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  /** The phone's own GPS time for the fix, not when GRIDGO received it. */
  at: string;
  leg?: "pickup" | "delivery" | (string & {}) | null;
};

/**
 * `inactive` outside the sharing window (before pick-up, after delivery),
 * `waiting` from pick-up until the first fix, `live`, and `stale` once the
 * newest fix is older than `staleAfterSeconds`.
 */
export type RiderTrackingStatus = "inactive" | "waiting" | "live" | "stale" | (string & {});

/** How GRIDGO judges the position it returned (gridgo-api#217). */
export type RiderTracking = {
  status: RiderTrackingStatus;
  /** How often to ask again. Super Admin sets it, 15–30 seconds. */
  refreshIntervalSeconds: number;
  staleAfterSeconds: number;
  settingsVersion?: number | null;
  lastUpdatedAt: string | null;
  /** Age of the fix when the server answered, by the server's clock. */
  ageSeconds: number | null;
  stale: boolean;
  message?: string | null;
};

/** One of the rider's six delivery steps. */
export type DeliveryMilestone = {
  code:
    | "rider_assigned"
    | "heading_to_shop"
    | "at_shop"
    | "picked_up"
    | "on_the_way"
    | "arrived"
    | (string & {});
  label: string;
  /** `passed`: a later step happened but this one was never recorded. */
  status: "pending" | "completed" | "passed" | (string & {});
  /** Null when the time is unknown — never invented. */
  at: string | null;
};

/**
 * Operations' finding on a problem report, as the client may read it
 * (gridgo-api `docs/REFUNDS_AND_FAULT_API.md`). Open strings: `fault` is
 * `shop | rider | gridgo | client`, `remedy` is `reprint | replacement |
 * partial_refund | full_refund | none`, `status` is `approved |
 * awaiting_approval`. Funding and who recorded it are never sent to a client.
 */
export type IssueFaultDecision = {
  id: string;
  fault: string;
  remedy: string;
  /** Written for the client to read. */
  reason: string;
  status: string;
  recordedAt: string;
  approvedAt?: string | null;
};

export type Issue = {
  id: string;
  orderId: string;
  clientId: string;
  description: string;
  kind: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  resolution: string | null;
  /** The client's own problem photos. Absent on a report from an older build. */
  photoFileIds?: string[];
  faultDecision?: IssueFaultDecision | null;
};

export type Notification = {
  id: string;
  userId: string;
  /** e.g. `supplier_assignment_final_price`. Absent on older records. */
  type?: string;
  /** Present when the update is about one job, so the row can open it. */
  orderId?: string;
  /** A group order's updates name the group, before and after its order exists. */
  groupId?: string | null;
  /** Job title from the list payload — not a hydrated order. */
  orderTitle?: string;
  /** Job state from the list payload, enough for the stage rail. */
  orderState?: string;
  /** Historical lifecycle stage; current orderState remains a live snapshot. */
  eventState?: string;
  paymentAction?: { installment: "final_online"; status: "due" | "pending_confirmation"; amountMinor: number };
  /** Collect vs door — from the live job, so a pickup is never drawn as a delivery. */
  fulfillmentMode?: FulfilmentMode | null;
  /**
   * True when a collected job is on the counter but the remaining balance is
   * still unpaid. Absent on deliveries and on collect jobs that are released.
   */
  collectHold?: boolean;
  title: string;
  body: string;
  /** A release notice's channel (`apk` / `play` / `ios`); staff announcements carry none. */
  releaseChannel?: string;
  /** Where a release notice opens (`apk_download` / `play_store` / `testflight`). */
  storeTarget?: string;
  /** Broadcast picture. Public HTTPS link or `/public/announcement-images/<fileId>`. */
  imageUrl?: string | null;
  read: boolean;
  at: string;
  /** The wallet item a voucher notice is about (gridgo-api#204). */
  voucherId?: string;
  /** The quote request a `quote_*` notice is about (gridgo-api#226). Never in push data. */
  quoteRequestId?: string;
  orderFlowRequestId?: string;
  oneOrderFlow?: boolean;
  /** The support thread a `support_message` notice is about. Never in push data. */
  threadId?: string;
  /** Organization reminders and notices (gridgo-client#165). */
  organizationUserId?: string;
  officerId?: string | null;
  actions?: string[];
};

export type NotificationList = {
  notifications: Notification[];
  snapshot: string | null;
};

/** Recent window for the inbox. The API clamps higher values. */
export const NOTIFICATION_LIST_LIMIT = 40;
/** Hung list reads become an error, not an endless skeleton. */
export const NOTIFICATIONS_TIMEOUT_MS = 8_000;

/** The update that tells a client a supplier accepted, and what it will cost. */
export const ASSIGNMENT_NOTIFICATION_TYPE = "supplier_assignment_final_price";

/**
 * A phone registered to receive push.
 *
 * The raw token is never returned by any route: `tokenTail` is its last eight
 * characters, which is enough to recognise a registration in a support
 * conversation and not enough to send to it.
 */
export type Device = {
  id: string;
  userId: string;
  platform: DevicePlatform;
  tokenTail: string;
  createdAt: string;
  updatedAt: string;
};

export type CatalogProduct = {
  id: string;
  name: string;
  family: string;
  basePriceMinor: number;
  unit: string;
};

export type CreateOrderInput = {
  productId: string;
  title?: string;
  quantity: number;
  size: string;
  material: string;
  finish?: string;
  deadline: string | null;
  address: string;
  zone?: string;
  artworkName?: string | null;
  /** When true, order starts as `submitted` rather than `draft`. */
  submit?: boolean;
};

/** Everything `POST /auth/signup` needs for a client account. */
export type ClientSignupInput = {
  email: string;
  password: string;
  name: string;
  phone: string;
  accountType: AccountType;
  /** Required by the API for business and organization accounts. */
  orgName?: string;
};

let tokenMemory: string | null = null;
/**
 * `force` asks the identity provider to mint a new token rather than answer
 * from its cache. Only {@link request} sets it, and only after a `401` on a
 * token it had already sent — every other read stays on the cheap path.
 */
type TokenProvider = (options?: { force?: boolean }) => Promise<string | null>;
let tokenProvider: TokenProvider | null = null;

/** Fired when a request with a bearer token receives 401 — session must clear. */
type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

/**
 * Register a listener for mid-session unauthorized responses.
 * Returns an unsubscribe function. Used by the session store so the routing
 * guard — not call sites — handles navigation after token invalidation.
 */
export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(): void {
  for (const listener of unauthorizedListeners) {
    listener();
  }
}

/**
 * Run the mid-session 401 recovery a `deferUnauthorized` request held back,
 * once the screen has said why. Same effect as an ordinary 401.
 */
export function recoverUnauthorizedSession(): void {
  if (tokenMemory) setToken(null);
  notifyUnauthorized();
}

const DEFAULT_API_PORT = "8787";

/** Inputs for {@link resolveApiBase} — pure so unit tests can cover every branch. */
export type ResolveApiBaseInput = {
  /** Explicit override from EXPO_PUBLIC_API_URL. */
  envUrl?: string | null;
  /** EXPO_PUBLIC_API_PORT; defaults to 8787 when empty. */
  envPort?: string | null;
  /**
   * Dev-server host string from expo-constants (e.g. `192.168.1.55:8081`).
   * Hostname is extracted; the bundler's port is dropped.
   */
  hostUri?: string | null;
  platformOS: typeof Platform.OS | string;
  /**
   * False on an Android emulator (loopback is 10.0.2.2). True on a physical
   * phone: USB reverse maps the phone's own 127.0.0.1 to this machine.
   */
  isDevice?: boolean | null;
  /**
   * Expo-web page hostname. `client.localhost` must call the API on that same
   * host — `127.0.0.1` is a different site and Chromium blocks the fetch.
   */
  pageHostname?: string | null;
};

/**
 * Resolve the demo API origin.
 *
 * Precedence:
 * 1. Non-empty `envUrl` (trailing slash stripped)
 * 2. On web, the page hostname + `apiPort` (Clerk isolation hosts)
 * 3. Hostname from Expo dev-server `hostUri` + `apiPort`
 * 4. If that hostname is loopback and platform is Android:
 *    emulator → `10.0.2.2`; physical USB phone → `127.0.0.1` (adb reverse)
 * 5. `http://127.0.0.1:<apiPort>`
 */
export function resolveApiBase({
  envUrl,
  envPort,
  hostUri,
  platformOS,
  isDevice,
  pageHostname,
}: ResolveApiBaseInput): string {
  const trimmedUrl = envUrl?.trim().replace(/\/$/, "");
  if (trimmedUrl) return trimmedUrl;

  const port = envPort?.trim() || DEFAULT_API_PORT;
  const pageHost = pageHostname?.trim();
  if (platformOS === "web" && pageHost) {
    return httpApiOrigin(pageHost, port);
  }
  const hostname = hostnameFromHostUri(hostUri);

  if (hostname) {
    if (isLoopbackHost(hostname) && platformOS === "android") {
      // 10.0.2.2 is only the emulator's path to the host. A USB phone with
      // adb reverse has GRIDGO on its own loopback; 10.0.2.2 never answers,
      // and Sign In sits on "Checking…" until the fetch dies.
      if (isDevice === false) return `http://10.0.2.2:${port}`;
      return `http://127.0.0.1:${port}`;
    }
    return `http://${hostname}:${port}`;
  }

  return `http://127.0.0.1:${port}`;
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function httpApiOrigin(hostname: string, port: string): string {
  const host =
    hostname.startsWith("[") || !hostname.includes(":") ? hostname : `[${hostname}]`;
  return `http://${host}:${port}`;
}

function readWebPageHostname(): string | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  const hostname = window.location.hostname?.trim();
  return hostname || null;
}

/** Take host:port or a full URL and return just the hostname. */
export function hostnameFromHostUri(hostUri?: string | null): string | null {
  if (!hostUri) return null;
  const raw = hostUri.trim();
  if (!raw) return null;

  try {
    const withProto = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw) ? raw : `http://${raw}`;
    const { hostname } = new URL(withProto);
    return hostname || null;
  } catch {
    // hostUri without a parseable URL shape — best-effort host:port split
    const hostPart = raw.split("/")[0] ?? "";
    if (hostPart.startsWith("[")) {
      const end = hostPart.indexOf("]");
      if (end > 0) return hostPart.slice(1, end) || null;
    }
    const host = hostPart.split(":")[0];
    return host || null;
  }
}

/**
 * Collect the Expo dev-server host from whichever Constants field is populated
 * (Expo Go, dev client, classic vs modern manifest).
 */
function readExpoDevHostUri(): string | null {
  type LooseManifest = {
    debuggerHost?: string;
    hostUri?: string;
    extra?: {
      expoClient?: { hostUri?: string };
      expoGo?: { debuggerHost?: string };
    };
  };

  const classic = Constants.manifest as LooseManifest | null | undefined;
  const modern = Constants.manifest2 as LooseManifest | null | undefined;
  const expoGo = Constants.expoGoConfig as { debuggerHost?: string } | null | undefined;

  const candidates: (string | null | undefined)[] = [
    Constants.expoConfig?.hostUri,
    modern?.extra?.expoClient?.hostUri,
    modern?.extra?.expoGo?.debuggerHost,
    expoGo?.debuggerHost,
    classic?.debuggerHost,
    classic?.hostUri,
    Constants.platform?.hostUri,
  ];

  for (const value of candidates) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

export function getApiBase(): string {
  return resolveApiBase({
    envUrl: process.env.EXPO_PUBLIC_API_URL,
    envPort: process.env.EXPO_PUBLIC_API_PORT,
    hostUri: readExpoDevHostUri(),
    platformOS: Platform.OS,
    isDevice: Constants.isDevice,
    pageHostname: readWebPageHostname(),
  });
}

/** In-app picture URL. Hosted broadcast paths resolve against this app's API. */
export function notificationImageUrl(imageUrl?: string | null): string | null {
  const value = typeof imageUrl === "string" ? imageUrl.trim() : "";
  if (!value) return null;
  if (value.startsWith("/")) return `${getApiBase().replace(/\/$/, "")}${value}`;
  return value;
}

/** True when fetch failed before an HTTP response (API process down / wrong host). */
export function isNetworkFailure(error: unknown): boolean {
  if (error instanceof ApiError) return false;
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    isConnectionFailure(error) ||
    error.name === "TypeError" ||
    error.name === "TimeoutError" ||
    msg.includes("aborted") ||
    error.name === "AbortError"
  );
}

/** Anything but a read: screens that skip a re-read of seconds-old data must not skip it after one of these. */
function changesSomething(method: string | undefined): boolean {
  const verb = (method ?? "GET").toUpperCase();
  return verb !== "GET" && verb !== "HEAD";
}

/**
 * Concurrent identical plain GET reads share one in-flight request so launch,
 * sign-in and focus bursts do not fetch `/me`, `/orders`, `/settings` or
 * `/notifications` twice at the same moment. Keyed on the live generation and
 * API origin so account switches never share data, and cleared on any write
 * or auth change so a read after a mutation always fetches fresh data.
 */
const inFlightGets = new Map<string, Promise<unknown>>();

function canCoalesceGet(
  init: RequestInit,
  options: RequestOptions,
  forceFreshToken: boolean,
): boolean {
  if (forceFreshToken) return false;
  if (options.requireAuth || options.ignoreUnauthorized || options.deferUnauthorized || options.fresh) return false;
  if ((init.method ?? "GET").toUpperCase() !== "GET") return false;
  return init.body == null && init.signal == null && init.headers == null;
}

/** A fetch whose failure reads the same to a client however the platform words it. */
async function reachApi(path: string, init: RequestInit): Promise<Response> {
  if (changesSomething(init.method)) {
    inFlightGets.clear();
    noteChangeSent();
  }
  try {
    return await fetch(`${getApiBase()}${path}`, init);
  } catch (error) {
    throw connectionFailure(path, init, error);
  }
}

function connectionFailure(path: string, init: RequestInit, error: unknown): ConnectionError {
  // Nearby searches and directions carry the device position in the query.
  const route = path.split("?")[0];
  noteForDevelopers(`${init.method ?? "GET"} ${route}`, path === route ? error : "Request failed");
  return new ConnectionError(error);
}

export function setToken(token: string | null): void {
  tokenMemory = token;
  inFlightGets.clear();
}

/**
 * Supply the current identity token without persisting it in app state.
 * Clerk refreshes this value, so every request resolves it just in time.
 */
export function setTokenProvider(provider: TokenProvider | null): void {
  tokenProvider = provider;
  inFlightGets.clear();
}

export async function getAuthToken(force = false): Promise<string | null> {
  return (await resolveToken(force)).token;
}

export function getToken(): string | null {
  return tokenMemory;
}

type ResolvedToken = {
  token: string | null;
  source: "legacy" | "provider" | null;
};

async function resolveToken(force = false): Promise<ResolvedToken> {
  if (tokenMemory) return { token: tokenMemory, source: "legacy" };
  const token = (await tokenProvider?.({ force })) ?? null;
  return { token, source: token ? "provider" : null };
}

export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown) {
    super(
      typeof body === "object" && body && "error" in body
        ? String((body as { error: string }).error)
        : `HTTP ${status}`,
    );
    this.status = status;
    this.body = body;
  }
}

export type RequestOptions = {
  /** Do not fall through to an anonymous version of an authenticated route. */
  requireAuth?: boolean;
  /**
   * Skip the mid-session 401 handler. Used to probe `/auth/me` before
   * `POST /auth/clerk/activate` — that first 401 means "unmapped", not "sign out".
   */
  ignoreUnauthorized?: boolean;
  /**
   * Keep the forced-token retry, but leave a final 401 to the caller instead
   * of clearing the session at once: the screen says what did not happen,
   * then runs `recoverUnauthorizedSession`. Used where clearing the session
   * would remove the only screen that can explain the failure.
   */
  deferUnauthorized?: boolean;
  /**
   * A read of its own: never another caller's pending answer, which GRIDGO may
   * have priced before a change. For the last price read before an order.
   */
  fresh?: boolean;
};

/** Shared with the per-feature API files beside this one. */
export async function request<T>(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {},
  /**
   * Set once by the `401` retry below, after asking the identity provider for
   * a freshly minted token. It is only ever true on the second attempt, so a
   * request can cost at most one extra round trip.
   */
  forceFreshToken = false,
): Promise<T> {
  if (changesSomething(init.method) && !forceFreshToken) {
    inFlightGets.clear();
    noteChangeSent();
  }
  if (canCoalesceGet(init, options, forceFreshToken)) {
    const key = `${liveGeneration()}:${getApiBase()}${path}`;
    const shared = inFlightGets.get(key);
    if (shared) return shared as Promise<T>;
    const pending = runRequest<T>(path, init, options, forceFreshToken);
    inFlightGets.set(key, pending);
    const release = () => {
      if (inFlightGets.get(key) === pending) inFlightGets.delete(key);
    };
    pending.then(release, release);
    return pending;
  }
  return runRequest<T>(path, init, options, forceFreshToken);
}

async function runRequest<T>(
  path: string,
  init: RequestInit,
  options: RequestOptions,
  forceFreshToken: boolean,
): Promise<T> {
  return withRequestDeadline(init.signal, async (signal) => {
  const generation = liveGeneration();
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...clientHeaders,
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  if (signal.aborted) throw new Error("Request cancelled");
  const auth = await resolveToken(forceFreshToken);
  if (signal.aborted) throw new Error("Request cancelled");
  assertLiveGeneration(generation);
  if (options.requireAuth && !auth.token) throw new ApiError(401, { error: "sign_in_required" });
  if (auth.token) {
    headers.Authorization = `Bearer ${auth.token}`;
    if (path !== "/auth/clerk/activate") headers["X-GRIDGO-Role"] = "client";
  }

  let res: Response;
  let text: string;
  try {
    const sentAt = Date.now();
    res = await fetch(`${getApiBase()}${path}`, { ...init, headers, signal });
    // GRIDGO's own clock for Express deadlines; a hidden header (web CORS) leaves it unset.
    noteServerDate(res.headers?.get?.("date") ?? null, sentAt, Date.now());
    text = await res.text();
  } catch (error) {
    // The deadline or the caller already settled this request; let theirs stand.
    if (signal.aborted) throw error;
    throw connectionFailure(path, init, error);
  }
  if (signal.aborted) throw new Error("Request cancelled");
  assertLiveGeneration(generation);
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    // Only clear when we actually sent a bearer token. Login 401 (wrong password)
    // has no token and must not touch session state.
    if (res.status === 401 && auth.token && !options.ignoreUnauthorized) {
      // The one place a forced token mint is worth its round trip: the bearer
      // we sent came from the identity provider's cache and the API refused
      // it. Ask for a new one and try once. `ignoreUnauthorized` is excluded
      // deliberately — that 401 is the unmapped-identity probe before
      // activate, where a fresher token changes nothing.
      if (auth.source === "provider" && !forceFreshToken) {
        return request<T>(path, { ...init, signal }, options, true);
      }
      if (!options.deferUnauthorized) {
        if (auth.source === "legacy") setToken(null);
        notifyUnauthorized();
      }
    }
    throw new ApiError(res.status, data);
  }
  return data as T;
  });
}

export async function login(email: string, password: string): Promise<{ token: string; user: User }> {
  const result = await request<{ token: string; user: User }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setToken(result.token);
  return result;
}

/**
 * Create a client account. Clients are the only role that signs up in this
 * binary — supplier and rider accounts are created in their own apps and wait
 * on Operations approval, so this never offers to make one.
 */
export async function signupClient(
  input: ClientSignupInput,
): Promise<{ token: string; user: User }> {
  const result = await request<{ token: string; user: User }>("/auth/signup", {
    method: "POST",
    body: JSON.stringify({ role: "client", ...input }),
  });
  setToken(result.token);
  return result;
}

/** Resolve against the current provider before account teardown. */
export function captureLogoutBearer(): Promise<string | null> {
  return getAuthToken().catch(() => null);
}

/**
 * Sign out, and stop this phone receiving the account's push in the same call.
 *
 * The device token goes with the sign-out rather than through
 * `POST /devices/unregister` for a sequencing reason the contract is explicit
 * about: after logout the bearer token is invalid, so a phone that signs out
 * first can no longer authenticate an unregister and would keep showing the
 * previous person's orders on its lock screen. Sending no token stays valid and
 * behaves exactly as it did before push existed.
 *
 * `deviceUnregistered` is `false` — with a `200` and a completed sign-out — when
 * no token was sent, the session had already expired, or the token now belongs
 * to somebody else. None of those is a failure worth showing anyone.
 */
export async function logout(
  deviceToken?: string | null,
  capturedBearer: Promise<string | null> = captureLogoutBearer(),
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const bearer = await capturedBearer;
    if (!bearer || controller.signal.aborted) return;
    await fetch(`${getApiBase()}/auth/logout`, {
      method: "POST",
      headers: { ...clientHeaders, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json", "X-GRIDGO-Role": "client" },
      body: JSON.stringify(deviceToken ? { deviceToken } : {}),
      signal: controller.signal,
    });
  } catch {
    // Local sign-out remains available offline. Never mutate a newer identity.
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The `POST /devices` body. `installChannel` tells GRIDGO which release
 * notices this install may receive (gridgo-api
 * `docs/RELEASE_ANNOUNCEMENTS_API.md`); omitted, the server counts it as `apk`.
 */
function deviceBody(
  token: string,
  platform: DevicePlatform,
  tokenProvider: PushTokenProvider,
  installChannel: InstallChannel | null,
) {
  return { token, platform, appRole: "client", tokenProvider, ...(installChannel ? { installChannel } : {}) };
}

/**
 * Register this installation's FCM token against the signed-in account.
 *
 * Idempotent and cheap by design, so it is called on every launch and on every
 * token refresh: re-registering the same token under the same account updates
 * the one record, and registering a token held by another account **moves** it,
 * which is what a shared handset or a sign-out/sign-in on one phone produces.
 * `201` means the token was new, `200` that it was updated or moved — both are
 * success, so only the body is read.
 */
export async function registerDevice(
  token: string,
  platform: DevicePlatform,
  signal?: AbortSignal,
  tokenProvider: PushTokenProvider = "fcm",
  installChannel: InstallChannel | null = null,
): Promise<{ device: Device; created: boolean; reassigned: boolean }> {
  return request<{ device: Device; created: boolean; reassigned: boolean }>("/devices", {
    method: "POST",
    signal,
    body: JSON.stringify(deviceBody(token, platform, tokenProvider, installChannel)),
  });
}

/**
 * Provisional. Register this phone **before anyone has signed in**.
 *
 * A customer that installs GRIDGO and does not sign in for a week is still a
 * phone GRIDGO needs to reach — "there is a new version, update your app" is
 * exactly the announcement that must land on a handset with no session.
 * `POST /devices` requires a bearer today; the platform is opening it to an
 * unauthenticated caller in parallel with this app, registering the token
 * **unclaimed**. Signing in then claims it through the ordinary
 * {@link registerDevice}, because the contract already moves a token from one
 * owner to another on registration.
 *
 * Two deliberate differences from every other call in this module:
 *
 * - It never sends a bearer, even when one exists. A claimed registration is
 *   {@link registerDevice}'s job, and mixing the two would make which one ran
 *   depend on timing.
 * - It does not go through `request()`, so its `401` cannot clear the session.
 *   A deployment without this route answers `401`, and routing that through the
 *   unauthorized handler would sign a customer out because a *provisional*
 *   route is not live yet. `store/push.ts` reads the status and treats `401`,
 *   `403`, `404` and `405` as "not open yet" rather than a failure.
 *
 * Throws {@link ApiError} exactly as `request()` would, so callers read one
 * shape.
 */
export async function registerDeviceUnclaimed(
  token: string,
  platform: DevicePlatform,
  signal?: AbortSignal,
  tokenProvider: PushTokenProvider = "fcm",
  installChannel: InstallChannel | null = null,
): Promise<void> {
  const res = await reachApi("/devices", {
    method: "POST",
    signal,
    headers: { ...clientHeaders, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(deviceBody(token, platform, tokenProvider, installChannel)),
  });
  if (!res.ok) {
    const text = await res.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    throw new ApiError(res.status, data);
  }
}

export async function me(options?: RequestOptions): Promise<User> {
  const result = await request<{ user: User; approvalCases?: ApprovalCaseSummary[] }>(
    "/auth/me",
    {},
    options,
  );
  return withBusinessApplication(result.user, result.approvalCases);
}

function withBusinessApplication(
  user: User,
  approvalCases?: ApprovalCaseSummary[] | ApprovalCaseSummary | null,
): User {
  // A probe can answer `{ user: null }`; there is nothing to fold onto then.
  if (!user) return user;
  const list = Array.isArray(approvalCases)
    ? approvalCases
    : approvalCases
      ? [approvalCases]
      : [];
  const businessCase =
    list.find((item) => item.kind === "business_client") ?? user.approvalCase ?? null;
  return { ...user, approvalCase: businessCase };
}

/**
 * Whether this email may continue in the Client app.
 *
 * Called after Clerk has accepted the password, before any device-trust code
 * is sent. Never sends a bearer: a leftover JWT would stall the lookup on a
 * token wait, and this answer is about the typed address, not the leftover.
 * A missing route (older API) throws {@link ApiError} so the login gate can
 * fail open for real clients.
 */
export async function clientEmailAvailable(email: string): Promise<boolean> {
  const res = await reachApi("/auth/clerk/client-available", {
    method: "POST",
    headers: { ...clientHeaders, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return (
    typeof data === "object" &&
    data !== null &&
    "available" in data &&
    (data as { available: unknown }).available === true
  );
}

/** Fields a verified Clerk session may send when creating or completing a client. */
export type ClerkActivateInput = {
  accountType?: AccountType;
  orgName?: string;
  name?: string;
  /** Optional sign-up attribution. The installation goes only to the later claim. */
  inviteCode?: string;
  /**
   * The sign-up agreement, sent as `legalConsentVersion: 1` + `legalConsent`
   * (gridgo-api `docs/LEGAL_API.md`). Omitted only against an API that has no
   * legal library, where the fields would mean nothing.
   */
  legalConsent?: EnrollmentConsentBody;
};

/**
 * Create or link a client profile from the current Clerk session JWT.
 *
 * Sibling contract: `POST /auth/clerk/activate`. A 401 here is "still
 * unmapped", not a dead session, so the probe does not fire `onUnauthorized`.
 */
export async function activateClerkClient(input: ClerkActivateInput = {}): Promise<User> {
  const body: Record<string, unknown> = {};
  if (input.accountType) body.accountType = input.accountType;
  if (input.orgName) body.orgName = input.orgName;
  if (input.name) body.name = input.name;
  if (input.inviteCode) body.inviteCode = input.inviteCode;
  if (input.legalConsent) {
    body.legalConsentVersion = LEGAL_CONSENT_VERSION;
    body.legalConsent = input.legalConsent;
  }
  const result = await request<{ user: User }>(
    "/auth/clerk/activate",
    { method: "POST", body: JSON.stringify(body) },
    { ignoreUnauthorized: true },
  );
  return result.user;
}

// ---------------------------------------------------------------------------
// Shop boards — the public supplier catalog
//
// A shop's board is the listings it wrote itself: a sample, a price, the steps
// a client answers, and what artwork it takes. `docs/SUPPLIER_CATALOG_API.md`
// in gridgo-api is the contract. Everything here is public browse — a listing
// reaches it only when the shop is approved, its service is live, the listing
// is active and complete, and it has a ready photo. There is nothing to filter
// on this side; if it is in the payload, a client may order it.
// ---------------------------------------------------------------------------

/** One artwork type a listing accepts. `inputKind` decides upload vs link. */
export type AcceptedFormat = {
  code: string;
  displayName: string;
  /** `url` is a design link: `canva_link` or `other_link`. See `lib/designLink.ts`. */
  inputKind: "file" | "url";
  extensions: string[];
  mimeTypes: string[];
  active: boolean;
};

/** A design kept on Canva, Drive or the like instead of an uploaded file. HTTPS only. */
export type ArtworkLink = { formatCode: string; url: string };

/**
 * One file or design link on an item (gridgo-api `docs/ORDER_MATCH_API.md`
 * "Multiple artwork attachments"). A file read back carries a short-lived
 * signed `downloadUrl`; it is never sent back.
 */
export type ArtworkAttachment =
  | {
      kind: "file";
      fileId: string;
      label?: string;
      downloadUrl?: string;
      downloadUrlExpiresAt?: string;
    }
  | { kind: "link"; formatCode: string; url: string; label?: string };

/** What a write sends: the list in order, with nothing GRIDGO signed. */
export type ArtworkAttachmentInput =
  | { kind: "file"; fileId: string; label?: string }
  | { kind: "link"; formatCode: string; url: string; label?: string };

/**
 * What `POST /artwork/link-check` found. Advisory: `ok` is true only with real
 * evidence of public access, and `message` is display text never to branch on.
 */
export type ArtworkLinkCheck = {
  ok: boolean;
  reachable: boolean;
  httpStatus: number | null;
  provider: "canva" | "google_drive" | "dropbox" | "we_transfer" | "figma" | "other";
  access: "public_view" | "public_edit" | "sign_in_required" | "not_found" | "unknown";
  message: string;
  /** The address checked: a `canva.link` short link comes back as the full design URL. */
  url?: string;
  /** The format that address is filed under. Absent from checkers before gridgo-api#104. */
  formatCode?: string;
};

/**
 * Check that a design link opens without signing in.
 *
 * Null when this API has no link check (an older deployment answers the route
 * with 404/405/501): the field then simply goes unchecked rather than failing.
 */
export async function checkArtworkLink(link: ArtworkLink): Promise<ArtworkLinkCheck | null> {
  try {
    return await request<ArtworkLinkCheck>("/artwork/link-check", {
      method: "POST",
      body: JSON.stringify({ url: link.url, formatCode: link.formatCode }),
    });
  } catch (error) {
    if (error instanceof ApiError && [404, 405, 501].includes(error.status)) return null;
    throw error;
  }
}

/**
 * A sample photo on a listing.
 *
 * `downloadUrl` is a short-lived signed link that comes with the payload, so a
 * board does not cost one round trip per photo. It expires — never store it,
 * and re-read the listing rather than holding it past `downloadUrlExpiresAt`.
 */
export type CatalogPhoto = {
  fileId: string;
  sortOrder: number;
  altText: string | null;
  url: string;
  downloadUrl?: string;
  downloadUrlExpiresAt?: string;
  thumbUrl?: string | null;
  thumbCacheKey?: string | null;
  mediumUrl?: string | null;
  mediumCacheKey?: string | null;
  hasSmallCopy?: boolean;
};

/**
 * A choice inside one group. `priceModifierMinor` is added to the base price;
 * `specBinding` is how a shop's own label ("A4") maps onto a governed field the
 * rest of the platform understands.
 */
export type CatalogOption = {
  id: string;
  label: string;
  /** Shop / ops amount. A client reads `clientPriceModifierMinor`. */
  priceModifierMinor: number;
  /**
   * GRIDGO's amount for this option, fee inside, sign kept (gridgo-api#132).
   * Display only: never sum these into an amount due — quote the line.
   */
  clientPriceModifierMinor?: number | null;
  /** A multiplier option scales the rate instead of adding to it. */
  priceMultiplierBps?: number | null;
  specBinding: {
    fieldCode: string;
    value?: string;
    valueCode?: string;
    /** Row/column(/extra) keys for an Add products price-table box. */
    axes?: { row: string; column: string; extra?: string } | null;
  } | null;
  sortOrder: number;
};

/** `spec` is a step the client must answer; `addon` is one they may skip. */
export type CatalogOptionGroup = {
  id: string;
  name: string;
  kind: "spec" | "addon";
  helpText: string | null;
  required: boolean;
  selectionMode: "single";
  sortOrder: number;
  version: number;
  options: CatalogOption[];
};

/** The shop's own before-you-order guide, in its order. */
export type CatalogPrepStep = {
  id: string;
  sortOrder: number;
  title: string;
  body: string;
};

export type CatalogPricingUnit =
  | "per_unit"
  | "per_package"
  | "per_page"
  | "per_area"
  | "per_length"
  | "whole_job";

/** The unit a shop states a measured listing in. Area is that unit squared. */
export type MeasureUnit = "mm" | "cm" | "in" | "ft" | "m";

/** What a listing has to ask a client before it can be priced at all. */
export type MeasurementKind = "none" | "pages" | "area" | "length";

/** Thousandths of the listing's own measure unit, so 3.5 ft is 3500. */
export type LineMeasurement = {
  pages?: number;
  width?: number;
  height?: number;
  length?: number;
};

/** A cheaper rate from a quantity up. */
export type CatalogPriceTier = {
  minQuantity: number;
  /** Shop / ops amount. */
  unitPriceMinor: number;
  /** GRIDGO's rate from this quantity up, fee inside. */
  clientUnitPriceMinor?: number | null;
};

/**
 * A speed the shop sells. `priceMinor` replaces the rate outright; the other
 * shape is a flat `surchargeMinor` on top. Never both.
 */
export type CatalogSpeedTier = {
  id: string;
  label: string;
  turnaroundHours: number;
  priceMinor: number | null;
  surchargeMinor: number | null;
  /** GRIDGO's amounts for the two above; null where the shop's is. */
  clientPriceMinor?: number | null;
  clientSurchargeMinor?: number | null;
};

/** One listing on a shop's board. */
/**
 * How a document or drawing sits on the paper (gridgo-api
 * `docs/PRINT_LAYOUT_API.md`). Open strings: a code added after this build
 * shipped is never offered, but an order that carries one still reads.
 */
export type PrintLayoutCode =
  | "fit_to_paper"
  | "actual_size_centered"
  | "actual_size_original_position"
  | (string & {});

/** A paper option the fit check could size. Thousandths of a millimetre. */
export type PrintLayoutPaper = {
  optionId: string;
  label: string;
  widthMilli: number;
  heightMilli: number;
  pageSize: string | null;
};

/** One file's first page, and the largest page in it, as GRIDGO read them. */
export type PrintLayoutFilePage = {
  widthMilli: number;
  heightMilli: number;
  pageSize: string | null;
  orientation: "portrait" | "landscape" | "square" | null;
  largestShortSideMilli: number;
  largestLongSideMilli: number;
  mixedPageSizes: boolean;
};

/** Why part of the check is missing. Codes are open strings. */
export type PrintLayoutUnknown = {
  code: "paper_size_unknown" | "no_artwork_file" | "page_size_unknown" | (string & {});
  fileId?: string;
};

/**
 * GRIDGO's fit check for one item: the paper, each file's page, whether
 * anything is cut off and the smallest offered paper that takes it. On a cart
 * line it is live; on an order it is the check as the client saw it at
 * checkout. Null for a product with no layouts.
 */
export type PrintLayoutCheck = {
  supportedLayouts: PrintLayoutCode[];
  layout: PrintLayoutCode | null;
  paper: PrintLayoutPaper | null;
  files: { fileId: string; page: PrintLayoutFilePage | null; exceedsPaper: boolean | null }[];
  exceedsPaper: boolean | null;
  cutOff: boolean | null;
  scaleChanges: boolean | null;
  suggestedPaper: PrintLayoutPaper | null;
  unknown: PrintLayoutUnknown[];
};

/** How a hardbound book's cover is made (gridgo-api `docs/HARDBOUND_COVER_API.md`). */
export type CoverChoice = "first_page" | "separate_file" | "text_only";

/** What is lettered on the spine, as GRIDGO stores it. */
export type SpineDetails = {
  institutionCode: string | null;
  title: string;
  author: string;
  month: number;
  year: number;
};

/** The form as a line write sends it, whole. */
export type CoverSpineInput = {
  cover: CoverChoice;
  /** Only for `separate_file`: one of the line's own artwork files. */
  coverFileId?: string;
  spine: {
    institutionCode?: string | null;
    title: string;
    author: string;
    month: number;
    year: number;
  };
};

/**
 * The form as a cart line or an order line reads it back. `cover` is an open
 * string: a choice added after this build must never crash a screen.
 */
export type CoverSpineRecord =
  | {
      status: "given";
      cover: CoverChoice | (string & {});
      coverFileId: string | null;
      spine: SpineDetails;
      spineDate?: string | null;
      spineSummary?: string | null;
    }
  | {
      status: "not_given";
      cover?: null;
      coverFileId?: null;
      spine?: null;
      spineDate?: null;
      spineSummary?: null;
    };

/** One labelled row, column or extra-axis entry on an Add products table. */
export type CatalogTableAxisEntry = {
  key: string;
  label: string;
  hint: string | null;
};

/** One row on an Add products table, with any shop-chosen display name. */
export type CatalogTableRow = CatalogTableAxisEntry & {
  shopName: string | null;
};

/** A third axis on an Add products table (for example Stickers sheet size). */
export type CatalogTableExtraAxis = {
  key: string;
  label: string;
  values: CatalogTableAxisEntry[];
};

/**
 * The price-table layout saved with an Add products listing
 * (`gridgo-api/docs/PRODUCT_TEMPLATES_API.md#new-fields-on-the-listing`).
 */
export type CatalogTable = {
  rowHeader: string;
  /** Optional future server header for the column axis. */
  columnHeader?: string | null;
  rows: CatalogTableRow[];
  columns: CatalogTableAxisEntry[];
  extraAxis: CatalogTableExtraAxis | null;
};

export type CatalogItem = {
  templateData?: { addProductsServiceId?: string } | null;
  id: string;
  supplierId: string;
  supplierServiceId: string;
  categoryCode: string;
  subcategoryCode: string;
  name: string;
  description: string | null;
  /** Shop / ops amount. A client reads `clientBasePriceMinor`. */
  basePriceMinor: number;
  /** GRIDGO amount for `basePriceMinor`, fee inside (gridgo-api#132). */
  clientBasePriceMinor?: number | null;
  /** Base plus the cheapest option of every required group. Shop / ops amount. */
  fromPriceMinor: number;
  /** Only present when option ids were sent; null otherwise. Shop / ops amount. */
  effectivePriceMinor: number | null;
  /**
   * GRIDGO amount for `fromPriceMinor` (shop + live service fee). Additive so
   * supplier / web can keep reading the shop fields.
   */
  clientFromPriceMinor?: number | null;
  /** GRIDGO amount for `effectivePriceMinor`. */
  clientEffectivePriceMinor?: number | null;
  pricingUnit: CatalogPricingUnit;
  packageQty: number | null;
  /** What this listing must ask before it can be priced. */
  measurementKind: MeasurementKind;
  measureUnit: MeasureUnit | null;
  /**
   * The smallest size the shop will bill for. A small banner wastes the same
   * sheet as a big one, so under this the minimum is what is charged.
   */
  minimumWidthMilli: number | null;
  minimumHeightMilli: number | null;
  minimumLengthMilli: number | null;
  /** The least the shop will run at all, in ordered units (packs for a pack unit). */
  minimumOrderQuantity: number | null;
  /**
   * Add products listings only (`gridgo-api/src/add-products-projection.js`):
   * the display unit noun ("pack", "box", "set", "shirt", "sheet", "page",
   * "pc", "dozen", or the shop's own word). Absent on legacy listings.
   */
  unitName?: string | null;
  /**
   * Add products listings only: minimum order expressed in pieces
   * (`minimumOrderQuantity * packageQty` for packages, else `minimumOrderQuantity`).
   */
  minimumOrderPieces?: number | null;
  /** Add products listings only: row/column(/extra) layout saved with the listing. */
  table?: CatalogTable | null;
  /**
   * The widest job this press prints, in whole feet (1–20). Tarpaulin &
   * Outdoor Banners only; null elsewhere and on a listing that has not set it.
   * GRIDGO refuses a wider line with `printer_cap_exceeded` — see
   * `lib/printerWidth.ts`.
   */
  printerMaxWidthFeet?: number | null;
  /**
   * The layouts this shop prints this product in, in canonical order; `[]`
   * when the product has no layout choice. Absent on an older API. Read
   * through `offeredLayouts`.
   */
  printLayouts?: PrintLayoutCode[];
  /**
   * Priced per sheet by how much strong colour each page has (gridgo-api
   * `docs/COLOUR_PRICING_API.md`). Absent means false.
   */
  pricedByColour?: boolean;
  /** A one-colour service (blueprint, monochrome): a colour file is warned about, never refused. */
  oneColour?: boolean;
  /** The paper sizes priced by colour and the tiers each offers; never the shop's rates. */
  colourPricing?: { sizes: ColourListingSize[] } | null;
  /** The "Prepare your file" resolution advice, on per-page listings. */
  prepareFile?: PrepareFileAdvice | null;
  /**
   * Whether this product asks how its cover is made and what the spine says
   * (gridgo-api `docs/HARDBOUND_COVER_API.md`). Absent on an older API.
   */
  coverSpineForm?: boolean;
  priceTiers: CatalogPriceTier[];
  speedTiers: CatalogSpeedTier[];
  pricingBasis: string;
  turnaroundMode: "inherit" | "override";
  /**
   * Production time in whole working days on the shop's own open hours
   * (gridgo-supplier#122). Read through `productionDays` in `lib/listing.ts`.
   */
  turnaroundDays?: number | null;
  /** The soonest, in working days. Null when the listing has no range. */
  minimumTurnaroundDays?: number | null;
  /** Production duration in minutes (same-day listings carry minutes with null days). */
  turnaroundMinutes?: number | null;
  minimumTurnaroundMinutes?: number | null;
  /** The shop's working-day length; how an older GRIDGO's hours become days. */
  productionDayMinutes?: number | null;
  /** An older GRIDGO's working hours; kept for the release gap. */
  turnaroundHours: number | null;
  minimumTurnaroundHours?: number | null;
  rush: { turnaroundHours: number; priceMinor: number; clientPriceMinor?: number | null } | null;
  acceptedFormats: AcceptedFormat[];
  photos: CatalogPhoto[];
  prepSteps: CatalogPrepStep[];
  optionGroups: CatalogOptionGroup[];
  version: number;
  serviceVersion: number;
  /**
   * The zone from the client's drop-off. Null when there is no drop-off (and
   * on every generic catalogue read); absent on an older API.
   */
  distanceZone?: DistanceZone | null;
  /**
   * Kilometres to the drop-off, one decimal. Sent on Out of Zone listings
   * only — the three nearer zones are a word, because a figure there would
   * locate the shop. For display; never price from it.
   */
  distanceKm?: number;
  /** Present only once the shop has five or more reviews. */
  rating?: ShopRating;
  /**
   * The shop sells one sample piece before the batch (gridgo-api#222,
   * `docs/SAMPLE_FIRST_API.md`). Read through `sampleOffer` in
   * `lib/sampleFirst.ts`. Absent on an older API.
   */
  sampleAvailable?: boolean;
  /** The shop's own sample price. Never drawn on its own. */
  samplePriceMinor?: number | null;
  /** GRIDGO's sample price, fee inside: what a client reads. */
  clientSamplePriceMinor?: number | null;
  /**
   * Whether the shop is open now and when it next opens (gridgo-api#219).
   * Sent on full public listings only; read through `lib/shopHours.ts`.
   */
  shopHours?: ShopHours | null;
};

/**
 * A shop's opening status as GRIDGO worked it out at read time
 * (gridgo-api `docs/SHOP_HOURS_API.md`). Only the fields a client reads are
 * typed; the weekly schedule also travels but is never drawn.
 */
export type ShopHours = {
  isOpenNow: boolean;
  /** Closed by the shop or GRIDGO with no reopening date: takes no new orders. */
  temporarilyClosed: boolean;
  /** Now while open, the next opening while closed, null while closed for now. */
  nextOpeningAt: string | null;
  /** False on a calendar GRIDGO cannot read: no status is known. */
  calendarAvailable?: boolean;
  timeZone?: string;
};

/** Where a shop is. The same point delivery distance is measured from. */
export type ShopPoint = { lat: number; lng: number; label: string };

export type ShopMedia = { slot: string; fileId: string; url: string };

/** One live service line, and the listings under it. */
export type ShopService = {
  id: string;
  version: number;
  categoryCode: string;
  pricingBasis: string;
  turnaroundHours: number | null;
  acceptedFormats: string[];
  items: CatalogItem[];
};

/**
 * A shop in the list, before its board is read.
 *
 * `queueAhead` is how many jobs are in front of a new one. GRIDGO does not
 * publish it yet, so it is optional and usually absent — the matched-shop card
 * shows the line only when a real number arrives. Never fill it in from
 * anything else; a made-up position is the one number a client would plan
 * around.
 */
export type ShopSummary = {
  supplierId: string;
  shopName: string;
  shop: ShopPoint | null;
  media: ShopMedia[];
  categories: string[];
  itemCount: number;
  queueAhead?: number | null;
  hours?: ShopHours | null;
};

/** One shop, with every live service line and complete listing on it. */
export type ShopBoard = {
  supplierId: string;
  shopName: string;
  shop: ShopPoint | null;
  media: ShopMedia[];
  categories: string[];
  services: ShopService[];
  queueAhead?: number | null;
  hours?: ShopHours | null;
};

/** What `POST /me/catalog-quotes` prices: one configured listing, nothing saved. */
export type CatalogQuoteInput = {
  catalogItemId: string;
  quantity: number;
  optionIds?: string[];
  measurement?: LineMeasurement | null;
  structuredSpec?: Record<string, unknown>;
};

/**
 * GRIDGO's price for a configured listing, fee inside (gridgo-api#132).
 *
 * The amount due is `clientLineSubtotalMinor`; `clientUnitRateMinor` is the
 * rate it was worked from and must not be multiplied back up — tiers,
 * minimum sizes and rounding happen before the fee.
 */
export type CatalogQuote = {
  catalogItemId: string;
  version: number;
  serviceVersion: number;
  quantity: number;
  clientUnitRateMinor: number;
  clientLineSubtotalMinor: number;
  billableMilliUnits: number;
  minimumMeasurementApplied: boolean;
};

/**
 * Price one configured listing. Read-only: no cart, no reservation, no lock.
 * Selection, quantity, size and printer-width refusals use the cart's codes.
 */
export async function catalogQuote(input: CatalogQuoteInput): Promise<CatalogQuote> {
  const body: Record<string, unknown> = {
    catalogItemId: input.catalogItemId,
    quantity: input.quantity,
    optionIds: input.optionIds ?? [],
  };
  if (input.measurement) body.measurement = input.measurement;
  if (input.structuredSpec) body.structuredSpec = input.structuredSpec;
  const result = await request<{ quote: CatalogQuote }>("/me/catalog-quotes", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return result.quote;
}

/** The wall asks for four embedded boards; wider reads use a 20-shop summary page. */
export function catalogBoardPage(categoryCode: string, cursor: string | null, includeBoards = true) {
  const params = new URLSearchParams();
  if (includeBoards) params.set("includeBoards", "true");
  if (categoryCode) params.set("categoryCode", categoryCode);
  if (cursor) params.set("cursor", cursor);
  return request<{
    shops: (ShopSummary & Partial<Pick<ShopBoard, "services">>)[];
    nextCursor?: string | null;
  }>(`/catalog/shops?${params}`);
}

/** One shop's whole board. */
export async function getCatalogShop(supplierId: string): Promise<ShopBoard> {
  const result = await request<{ shop: ShopBoard }>(
    `/catalog/shops/${encodeURIComponent(supplierId)}`,
  );
  return result.shop;
}

/**
 * One listing, priced for the options chosen.
 *
 * Sending the selected option ids is what turns `effectivePriceMinor` from null
 * into the price this exact configuration costs. The app computes the same
 * figure locally while the client is still picking (`lib/listing.ts`); this is
 * the server's answer, and the server's is the one that counts.
 */
export async function getCatalogItem(
  itemId: string,
  optionIds: string[] = [],
): Promise<CatalogItem> {
  const query = optionIds.length
    ? `?optionIds=${encodeURIComponent(optionIds.join(","))}`
    : "";
  const result = await request<{ item: CatalogItem }>(
    `/catalog/items/${encodeURIComponent(itemId)}${query}`,
  );
  return result.item;
}

/**
 * One product GRIDGO's staff chose for the client Home's FEATURED PRINTS row
 * (gridgo-api `docs/FEATURED_PRINTS_API.md`).
 *
 * An allowlist card: no shop, no shop figure, no description. The price is
 * already GRIDGO's (`clientFromPriceMinor`, fee inside) and the photo is a
 * signed sample link on the usual five-minute expiry.
 */
export type FeaturedPrint = {
  id: string;
  name: string;
  categoryCode: string;
  subcategoryCode: string;
  clientFromPriceMinor: number;
  pricingUnit: CatalogPricingUnit;
  packageQty: number | null;
  measureUnit: MeasureUnit | null;
  minimumOrderQuantity: number | null;
  unitName?: string | null;
  minimumOrderPieces?: number | null;
  photos: Pick<
    CatalogPhoto,
    | "fileId"
    | "sortOrder"
    | "url"
    | "downloadUrl"
    | "downloadUrlExpiresAt"
    | "thumbUrl"
    | "thumbCacheKey"
    | "mediumUrl"
    | "mediumCacheKey"
    | "hasSmallCopy"
  >[];
};

/**
 * The curated Home row, in staff order. Public and uncached on the server.
 * The body is read through `featuredPrintsFrom` (`lib/homeSamples.ts`), so a
 * malformed card is dropped rather than drawn.
 */
export async function getFeaturedPrints(): Promise<unknown> {
  return request<unknown>("/featured-prints");
}

/**
 * Home's live partner promos, in Operations' display order (gridgo-client#402).
 * Read through `promotionsFrom` (`lib/promotions.ts`), so a malformed card is
 * dropped rather than drawn.
 */
export async function getHomePromotions(): Promise<unknown> {
  return request<unknown>("/me/promotions/home");
}

/**
 * Count a promo view, sheet open or link tap. The server counts a view once
 * per `sessionId` per promo per day. Fire-and-forget: callers never wait on it.
 */
export async function recordPromotionEvent(
  promotionId: string,
  type: "view" | "open" | "tap",
  sessionId: string,
): Promise<void> {
  await request<unknown>(`/me/promotions/${encodeURIComponent(promotionId)}/events`, {
    method: "POST",
    body: JSON.stringify({ type, sessionId }),
  });
}

export async function listCatalog(): Promise<CatalogProduct[]> {
  const result = await request<{ catalog: CatalogProduct[] }>("/catalog");
  return result.catalog;
}

/** Both catalog screens and order specifications read the same /taxonomy document. */
const PRODUCT_CATEGORIES_TTL_MS = 5 * 60 * 1000;
type ProductTaxonomy = { tree: ProductCategory[]; taxonomy: TaxonomyPayload };
let productCategoryCache: { at: number; tree: ProductCategory[]; taxonomy?: TaxonomyPayload } | null = null;
let productCategoryInflight: Promise<ProductTaxonomy> | null = null;
let productCategoryGeneration = 0;
let productCategoryOwner = liveGeneration();

function currentProductTaxonomy() {
  if (liveGeneration() !== productCategoryOwner) {
    clearProductCategoryCache();
    productCategoryOwner = liveGeneration();
  }
  return productCategoryCache;
}

/** Instant tree for first paint. Never waits on the network. */
export function productCategoriesNow(): ProductCategory[] {
  return currentProductTaxonomy()?.tree ?? PRODUCT_CATEGORY_SEED;
}

export function clearProductCategoryCache(): void {
  productCategoryGeneration++;
  productCategoryCache = null;
  productCategoryInflight = null;
  inFlightGets.delete(`${liveGeneration()}:${getApiBase()}/taxonomy`);
}

function readProductTaxonomy(): Promise<ProductTaxonomy> {
  if (productCategoryInflight) return productCategoryInflight;
  const generation = productCategoryGeneration;
  productCategoryInflight = request<{ taxonomy: TaxonomyPayload }>("/taxonomy").then((body) => {
    const value = { tree: adaptProductCategories(body), taxonomy: body.taxonomy };
    if (generation === productCategoryGeneration) productCategoryCache = { at: Date.now(), ...value };
    return value;
  }).finally(() => {
    if (generation === productCategoryGeneration) productCategoryInflight = null;
  });
  return productCategoryInflight;
}

export async function getProductCategories(): Promise<ProductCategory[]> {
  const cached = currentProductTaxonomy();
  if (cached && Date.now() - cached.at < PRODUCT_CATEGORIES_TTL_MS) {
    return cached.tree;
  }
  const generation = productCategoryGeneration;
  try {
    const { tree } = await readProductTaxonomy();
    return generation === productCategoryGeneration ? tree : getProductCategories();
  } catch (error) {
    const tree = productCategoriesNow();
    if (generation !== productCategoryGeneration) return getProductCategories();
    if (!tree.length) throw error;
    productCategoryCache = { at: Date.now(), tree };
    return tree;
  }
}

/** Categories, materials and finishes the platform defines. */
export async function getTaxonomy(): Promise<TaxonomyPayload> {
  const cached = currentProductTaxonomy();
  if (cached?.taxonomy && Date.now() - cached.at < PRODUCT_CATEGORIES_TTL_MS) {
    return cached.taxonomy;
  }
  const generation = productCategoryGeneration;
  const { taxonomy } = await readProductTaxonomy();
  return generation === productCategoryGeneration ? taxonomy : getTaxonomy();
}

/** Named parts of Davao, used to locate an address. Fees are not zone-based. */
export async function listZones(): Promise<Zone[]> {
  const result = await request<{ zones: Zone[] }>("/zones");
  return result.zones;
}

/** Platform-wide settings. The issue window's length lives here, not in code. */
export async function getSettings(): Promise<PlatformSettings> {
  const result = await request<{ settings: PlatformSettings }>("/settings");
  return result.settings;
}

/** Advisory only. Checkout checks the current limits again and queues the order. */
export function checkBigOrder(items: BigOrderItem[]): Promise<BigOrderCheck> {
  return request("/me/big-order-limits/check", { method: "POST", body: JSON.stringify({ items }) });
}

export async function listOrders(): Promise<Order[]> {
  const result = await request<{ orders: Order[] }>("/orders");
  return result.orders;
}

export async function getOrder(orderId: string): Promise<Order> {
  const result = await request<{ order: Order }>(`/orders/${orderId}`);
  return result.order;
}

/**
 * A client's paid redelivery of an unclaimed pick-up (gridgo-api#124). The API
 * records the choice for Operations, who arrange the delivery and its cost;
 * nothing is charged or rescheduled by the request itself.
 */
export type HubRedeliveryRequest = {
  status: string;
  costAccepted: boolean;
  at: string;
};

/**
 * The handover credential for one order (gridgo-api#125,
 * `docs/HUB_HANDOVER_API.md`). Delivery orders carry only the six-digit
 * `otp` the client reads to the rider. A hub pick-up adds the opaque `qrToken` — the
 * only thing ever drawn inside the QR — and the hub snapshot and unclaimed
 * count the reminders are counted from.
 */
export type OrderHandover = {
  otp: string;
  qrToken?: string;
  hub?: { id: string; point?: OrderPoint; schedule: HubSchedule | null };
  readyAt?: string | null;
  missedDays?: number;
  operationsRequired?: boolean;
  redeliveryRequest?: HubRedeliveryRequest | null;
};

/**
 * `GET /orders/:id/handover`. Null until the order is physically ready, after
 * the handover is used, for orders from before the handover switch, and on an
 * API that does not have the route yet (`404 not_found`).
 */
export async function getOrderHandover(orderId: string): Promise<OrderHandover | null> {
  try {
    const result = await request<{ handover: OrderHandover | null }>(
      `/orders/${encodeURIComponent(orderId)}/handover`,
    );
    return result.handover ?? null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404 && error.message === "not_found") return null;
    throw error;
  }
}

/** `POST /orders/:id/hub-redelivery` — only after three missed hub days. */
export async function requestHubRedelivery(orderId: string): Promise<HubRedeliveryRequest> {
  const result = await request<{ request: HubRedeliveryRequest }>(
    `/orders/${encodeURIComponent(orderId)}/hub-redelivery`,
    { method: "POST", body: JSON.stringify({ costAccepted: true }) },
  );
  return result.request;
}

/** `POST /orders/:id/handover/escalate` — tells Operations the codes did not match. */
export async function escalateHandover(orderId: string, reason: string): Promise<void> {
  await request<{ escalated: boolean }>(
    `/orders/${encodeURIComponent(orderId)}/handover/escalate`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

export async function createOrder(input: CreateOrderInput): Promise<Order> {
  const result = await request<{ order: Order }>("/orders", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.order;
}

/**
 * Send the reference for one half of the digital payment.
 *
 * The money does not move through GRIDGO: the client pays by QR and hands over
 * the reference, and Operations confirms it by hand. So a `200` here means
 * "submitted for checking", never "paid". Refused with
 * `assignment_notification_required` until the client has been told the final
 * price — payment can never be asked for before that.
 */
export async function submitPayment(
  orderId: string,
  installment: InstallmentCode,
  reference: string,
  proofFileId?: string,
): Promise<Order> {
  const result = await request<{ order: Order }>(
    `/orders/${orderId}/payments/${installment}/submit`,
    {
      method: "POST",
      body: JSON.stringify({ method: "qr_manual", reference, ...(proofFileId ? { proofFileId } : {}) }),
    },
  );
  return result.order;
}

export type FunnelKind = "product_viewed" | "listing_viewed" | "checkout_reached" | "paid" | "checkout_left";

/** Posts one checkout-funnel step to GRIDGO. A failed post never blocks the screen. */
export function recordFunnel(event: {
  kind: FunnelKind;
  orderId?: string | null;
  listingId?: string | null;
  productCode?: string | null;
}): Promise<void> {
  return request("/funnel-events", {
    method: "POST",
    body: JSON.stringify(event),
  }).then(() => undefined, () => undefined);
}

export async function transitionOrder(
  orderId: string,
  state: string,
  extra: Record<string, unknown> = {},
): Promise<Order> {
  const result = await request<{ order: Order }>(`/orders/${orderId}/transition`, {
    method: "POST",
    body: JSON.stringify({ state, ...extra }),
  });
  return result.order;
}

export async function listNotifications(): Promise<NotificationList> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NOTIFICATIONS_TIMEOUT_MS);
  try {
    const result = await request<NotificationList>(
      `/notifications?limit=${NOTIFICATION_LIST_LIMIT}&role=client`,
      { signal: controller.signal },
    );
    return {
      notifications: Array.isArray(result.notifications) ? result.notifications : [],
      snapshot: result.snapshot ?? null,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function markNotificationRead(id: string, read = true): Promise<Notification> {
  const result = await request<{ notification: Notification }>(
    `/notifications/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ read }),
    },
  );
  return result.notification;
}

export async function markAllNotificationsRead(snapshot: string): Promise<number> {
  const result = await request<{ updatedCount: number }>("/notifications/read-all?role=client", {
    method: "PATCH",
    body: JSON.stringify({ snapshot }),
  });
  return result.updatedCount;
}

export async function health(): Promise<{ ok: boolean }> {
  return request("/health");
}

// ---------------------------------------------------------------------------
// Matching, the basket, and checkout
//
// GRIDGO matches a client to one shop from the order they put quality, speed
// and distance in, keeps the basket server-side, and takes the QR payment at
// checkout. All of it is the platform's: the ranking follows the account, the
// queue is counted from real jobs in front, and the totals on the sheet are the
// ones the order is written with.
// ---------------------------------------------------------------------------

/** The four things a client ranks. The order is the whole preference. */
export type MatchFactor = "quality" | "speed" | "cost" | "distance";

export type ClientPreferences = {
  ranking: MatchFactor[];
  /** 0 until the client has actually ranked; the ranking shown is the default. */
  version: number;
  updatedAt: string | null;
};

export type ClientAddress = {
  id: string;
  label: string;
  addressLine: string;
  point: OrderPoint;
  isDefault: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
};

/** How busy the matched shop is, counted from the jobs actually in front. */
export type MatchQueue = {
  jobsAhead: number;
  /** Elapsed wait including the queue, working calendar and platform allowance. */
  estimatedHours: number;
};

/** One line of why this shop, in the order the client ranked. */
export type MatchReason = {
  code: string;
  factor: MatchFactor | "bundle";
  /** 1, 2, 3 — or 0 for the same-shop bundle, which outranks the ranking. */
  rank: number;
  weight: number;
  detail: string;
};

/**
 * The one badge on the Top Pick (gridgo-api#126): the first factor that
 * separated the winner from the runner-up, or `vetted` when nothing did.
 * Labels are the API's own ("Matched for Quality") and are drawn as sent.
 */
export type MatchReasonKey = "quality" | "cost" | "speed" | "distance" | "vetted";
export type MatchReasonBadge = { key: MatchReasonKey | (string & {}); label: string };

/** What every matched listing gains: its promise, its place, and its pick token. */
export type MatchedListingFields = {
  /** The padded client promise for this listing — the date to show. */
  readyBy?: string | null;
  /** Jobs ahead + 1: where this job would join that press's queue. */
  placeInLine?: number | null;
  /** Opaque, 15-minute token that picks this listing on add-line. */
  selectToken?: string;
  /**
   * The delivery (or pick-up) charge this listing would carry, when the match
   * was asked with a fulfilment choice. Already GRIDGO's figure.
   */
  deliveryFeeMinor?: number | null;
  /** On a pick-up match: the hub fee, the same amount as `deliveryFeeMinor`. */
  pickupFeeMinor?: number | null;
  /** When the artwork would be reviewed, already counted inside `readyBy`. */
  review?: OperatingStatus | null;
  /** Tight, Secured or Rush for this listing (gridgo-api#292). Absent on an older API. */
  scheduling?: Scheduling | null;
};

/** A listing on the Top Pick's own board, as the match returns it. */
export type MatchListing = CatalogItem & MatchedListingFields;

/**
 * Another shop's best listing for the job. An allowlist: no supplier or
 * service id, shop name, address, contact or logo ever travels in one, so
 * nothing here can say which press it is.
 */
export type OtherListing = Pick<
  CatalogItem,
  | "id"
  | "name"
  | "photos"
  | "fromPriceMinor"
  | "clientFromPriceMinor"
  | "pricingUnit"
  | "packageQty"
  | "distanceZone"
  | "distanceKm"
  | "rating"
  | "categoryCode"
  | "subcategoryCode"
  | "basePriceMinor"
  | "clientBasePriceMinor"
  | "effectivePriceMinor"
  | "clientEffectivePriceMinor"
  | "measurementKind"
  | "measureUnit"
  | "minimumWidthMilli"
  | "minimumHeightMilli"
  | "minimumLengthMilli"
  | "minimumOrderQuantity"
  | "unitName"
  | "minimumOrderPieces"
  | "table"
  | "printerMaxWidthFeet"
  | "priceTiers"
  | "speedTiers"
  | "pricingBasis"
  | "turnaroundDays"
  | "minimumTurnaroundDays"
  | "turnaroundMinutes"
  | "minimumTurnaroundMinutes"
  | "productionDayMinutes"
  | "turnaroundHours"
  | "rush"
  | "acceptedFormats"
  | "optionGroups"
  | "version"
  | "shopHours"
  | "sampleAvailable"
  | "samplePriceMinor"
  | "clientSamplePriceMinor"
> &
  MatchedListingFields & { minimumTurnaroundHours?: number | null };

export type MatchResult = {
  /** The ranking GRIDGO actually matched on, echoed back. */
  ranking?: MatchFactor[];
  /** The Top Pick's one badge. Render this, never the legacy `reasons`. */
  matchReason?: MatchReasonBadge;
  /** Every other shop's best listing for the job, in the same strict order. */
  otherListings?: OtherListing[];
  /** Sent back with a `selectToken` when a listing is added to the basket. */
  matchRequestId?: string;
  /** When every token in this answer stops working. */
  selectTokenExpiresAt?: string;
  /** The Top Pick's zone. Never carries kilometres; null with no drop-off. */
  distanceZone?: DistanceZone | null;
  /** Present only once the shop has five or more reviews. */
  rating?: ShopRating;
  /**
   * Compatibility only (gridgo-api#126 keeps it for this rollout): the
   * matching screen must never draw a field of it. Against a multi-shop
   * basket it is only `{label}` — no `supplierId` either.
   */
  shop: ShopBoard | { label: string; supplierId?: undefined };
  queue: MatchQueue;
  /** Absolute client promise; older deployments may only send queue.estimatedHours. */
  promiseBy?: string | null;
  /** Legacy working notes. Superseded by `matchReason`; never drawn. */
  reasons: MatchReason[];
  /** The Top Pick's eligible listings, best first: index 0 is the pick. */
  listings: MatchListing[];
  /** Echoed when the match was asked with a fulfilment choice (gridgo-api#148). */
  requestFulfillment?: RequestFulfilment | null;
  /** Artwork review timing behind every `readyBy` here (gridgo-api#203). */
  operatingStatus?: OperatingStatus | null;
  /** The Top Pick's Tight, Secured or Rush answer (gridgo-api#292). */
  scheduling?: Scheduling | null;
  /** On a pick-up match: the hub's point, hours and fee as they stand now. */
  hubPickup?: HubPickup | null;
  /** How many other shops could have printed it. */
  alternativesCount: number;
  score: {
    total: number;
    weights: Record<MatchFactor, number>;
    factors: Record<MatchFactor, number>;
  };
};

export type FulfilmentMode = "delivery" | "pickup";
export type ServiceLevel = "standard" | "scheduled";

/**
 * Delivery or pick-up, chosen before matching (gridgo-api#148), and the point
 * it was matched against: the client's address, or GRIDGO Office for pick-up.
 * Once a basket holds one it is locked — changing it means a new match and a
 * new basket.
 */
export type RequestFulfilment = { fulfillmentMode: FulfilmentMode; dropoff: OrderPoint | null };

/** Why a basket quote has no total yet. Codes are open: an unknown one is still "not yet". */
export type CartQuoteReason = {
  code:
    | "cart_empty"
    | "catalog_item_stale"
    | "line_unpriced"
    | "shop_unavailable"
    | "dropoff_required"
    | (string & {});
  lineId?: string;
  lineIds?: string[];
};

/** One delivery leg: a print run's lines and the zone its farthest drop falls in. */
export type CartQuoteDeliveryLine = {
  /** The cart group this fee belongs to, with its label (gridgo-api#275). Absent on an older API. */
  groupId?: string;
  label?: string;
  deliveryNumber?: number;
  shopDeliveryCount?: number;
  /** The delivery's date: the earliest of its products. */
  deadline?: string | null;
  lineIds: string[];
  distanceZone: DistanceZone | null;
  deliveryFeeMinor: number | null;
  /** Out of Zone only, one decimal. For display; never price from it. */
  distanceKm?: number;
};

/**
 * The member perk GRIDGO picked for this checkout (gridgo-api
 * `docs/ORGANIZATION_MEMBERS_API.md`). On a quote it is the use this order
 * would take; on a placed order it is that order's snapshot.
 */
export type MemberPerkLine = {
  membershipId?: string;
  /** "Sample Guild member", as GRIDGO writes it. */
  label: string;
  amountMinor: number;
  useNumber: number;
  maxOrdersPerTerm?: number;
  maxOrdersPerMonth?: number;
  rateBps?: number;
  left?: number;
  logoFileId?: string;
  fundedBy?: string;
};

/**
 * GRIDGO's own figures for a draft basket (gridgo-api#146): every amount is
 * already the client's, fee inside. Read these rather than adding anything up
 * on the phone.
 */
export type CartQuote = {
  /** Express only. Absent when QR is available now or on an older server. */
  qrOpensAt?: string;
  status: "priced" | "incomplete" | (string & {});
  reasons: CartQuoteReason[];
  clientItemSubtotalMinor: number | null;
  deliveryLines: CartQuoteDeliveryLine[];
  /** Every leg plus any pick-up fee. Null while a leg is unknown. */
  deliveryFeeMinor: number | null;
  /** On a pick-up basket chosen before matching: the hub fee, already inside `deliveryFeeMinor`. */
  pickupFeeMinor?: number;
  totalMinor: number | null;
  downpaymentPercent: number;
  downpaymentMinor: number | null;
  balanceMinor: number | null;
  /**
   * An approved organization's discount, already taken out of `totalMinor`
   * (gridgo-api#155). Drawn as its own line, never subtracted again.
   */
  organizationDiscountMinor?: number;
  /**
   * The voucher GRIDGO picked or the client applied (gridgo-api#204). A GET
   * previews it without holding it; `reservation` says when it is held.
   * Null when none applies. Absent on an API from before vouchers.
   */
  voucher?: Voucher | null;
  /** What the voucher takes off, already out of `totalMinor`. Zero when none. */
  voucherDiscountMinor?: number;
  /** Which discount won: a voucher and the organization discount never stack. */
  discountKind?: "voucher" | "organization" | "member_perk" | null;
  /** GRIDGO's member perk, already out of `totalMinor`. Draw it, never subtract it. */
  memberPerkMinor?: number | null;
  memberPerk?: MemberPerkLine | null;
  memberPerkChoices?: (MemberPerkLine & { membershipId: string })[];
  /** Each group's share of the voucher, keyed by the group's id. */
  voucherGroups?: { groupId: string; voucherDiscountMinor: number; memberPerkMinor?: number; totalMinor: number }[];
};

export type CartLineRecord = {
  documentPages?: DocumentPages | null;
  /** Copies of each page, or sets of the whole document; null until chosen. */
  quantityMode?: QuantityMode | null;
  /** Sheets printed in all; null until GRIDGO can count them. */
  totalSheets?: number | null;
  /** Null for a listing that is neither priced by colour nor one-colour. */
  colourPricing?: ColourPricing | null;
  id: string;
  /** Queue-and-calendar projection for this configured line; absent on older APIs. */
  promiseBy?: string | null;
  /**
   * The shop's id on a single-shop basket. A multi-shop basket withholds it
   * and sends `groupId` instead, so group lines by `lineGroupKey`.
   */
  supplierId?: string;
  /** Which shop group this line is in, on a multi-shop basket only. */
  groupId?: string;
  /**
   * The date this product was matched for (gridgo-client#189). Each product
   * keeps its own; null is "no rush". Absent on an API from before, which held
   * the whole basket to `cart.deadline` — read it through `lineDeadlineOf`.
   */
  deadline?: string | null;
  catalogItemId: string;
  quantity: number;
  optionIds: string[];
  /** How big it is, for a listing the shop prices by size. */
  measurement: LineMeasurement | null;
  structuredSpec: Record<string, unknown>;
  artworkFileId: string | null;
  mockupFileId: string | null;
  /** Design links on this line. Absent on an API from before them — see `lineArtworkLinks`. */
  artworkLinks?: ArtworkLink[];
  /** Files and links in display order (gridgo-api#243); read through `lineAttachments`. */
  artworkAttachments?: ArtworkAttachment[];
  /** The first ready image or PDF among them: the preview's source. */
  artworkPreviewFileId?: string | null;
  /** The client's note for this item, as GRIDGO stored it (contacts masked). */
  specialInstructions?: string;
  /** This line's own drop-off, for a run split across several addresses. */
  dropoff: OrderPoint | null;
  sortOrder: number;
  /** A withdrawn listing or a selection the shop no longer offers. */
  unavailable?: { code: string; optionIds: string[] } | null;
  /** The listing as it stands now, priced for the options on this line. */
  listing: CatalogItem | null;
  lineSubtotalMinor: number | null;
  /** GRIDGO amount for `lineSubtotalMinor` (shop + live service fee). */
  clientLineSubtotalMinor?: number | null;
  /** Resolution and colour against this product type, at the ordered size. */
  artworkGuidance?: ArtworkGuidance | null;
  /** The client's layout; null until chosen. Absent on an older API. */
  printLayout?: PrintLayoutCode | null;
  /** GRIDGO's live fit check; null for a product without layouts. */
  printLayoutCheck?: PrintLayoutCheck | null;  /**
   * The client's exact colours (gridgo-api `docs/EXACT_COLOURS_API.md`):
   * `[]` when none. Absent on an API from before them — `colorTargetsOf`.
   */
  colorTargets?: ColorTarget[];
  /** The colours GRIDGO read from each uploaded file; design links have none. */
  artworkColors?: ArtworkColorsEntry[];
  /** The cover and spine as GRIDGO holds them; null until given. */
  coverSpine?: CoverSpineRecord | null;
  /** True when checkout will refuse this line without its cover and spine. */
  coverSpineRequired?: boolean;
  /**
   * How the client approves this line at checkout: a drawn signature for
   * custom merchandise, one tap otherwise. Absent on an API from before.
   */
  approvalMethod?: ApprovalMethod;
  /**
   * A paid sample (gridgo-api#222): the line is one piece, and
   * `batchQuantity` is the batch it stands for. Null on an ordinary line.
   */
  sample?: { batchQuantity: number; replacesSampleBatchId: string | null } | null;
  /** A batch ordered from an approved sample; only its quantity can change. */
  sampleBatch?: {
    draftId: string;
    pricing: SampleBatchPricing;
    sampleOrderId: string | null;
    heldUntil: string | null;
  } | null;
};

/**
 * One shop's share of a basket, as GRIDGO prices it (gridgo-api#117).
 *
 * Every figure is GRIDGO's: items carry the service fee inside them, and
 * delivery is that group's own fee to its farthest drop-off. A figure GRIDGO
 * cannot price yet is null, never zero.
 */
export type CartGroup = {
  /** Opaque, and it moves: it is the group's first line id. Re-read it. */
  id: string;
  /** "Shop A", "Shop B" — never the shop's identity. */
  label: string;
  /**
   * The date this group is printed and delivered for: a group is one shop on
   * one date (gridgo-client#189). Absent on an older API — `groupDeadlineOf`.
   */
  deadline?: string | null;
  lineIds: string[];
  clientItemSubtotalMinor: number | null;
  deliveryFeeMinor: number | null;
  totalMinor: number | null;
  /** This group's share of a hub pick-up fee charged once per basket. */
  pickupFeeMinor?: number;
  /** This group's own organization discount, already out of `totalMinor` (#166). */
  organizationDiscountMinor?: number;
  /** This group's share of the voucher, already out of `totalMinor` (gridgo-api#204). */
  voucherDiscountMinor?: number;
  /** A member perk taken out of GRIDGO's fee, already out of `totalMinor`. */
  memberPerkMinor?: number | null;
  memberPerk?: MemberPerkLine | null;
  /** The group's client promise; null when GRIDGO cannot estimate it yet. */
  readyBy?: string | null;
  /** Tight, Secured or Rush for this group (gridgo-api#292). */
  scheduling?: Scheduling | null;
  /**
   * Which of this shop's deliveries this is, and how many it has, once the
   * client split one shop into separate deliveries (gridgo-api#275,
   * `docs/SHOP_DELIVERIES_API.md`). Absent for a shop delivering once.
   */
  deliveryNumber?: number;
  shopDeliveryCount?: number;
  /** True when this shop has two or more products, so it can be delivered separately. */
  canDeliverSeparately?: boolean;
  /** True when this shop goes out as more than one delivery. */
  separateDelivery?: boolean;
};

export type Cart = {
  id: string;
  state: "draft" | "checked_out";
  /** Moves on every change. Checkout's approval names the version reviewed. */
  version: number;
  /** Whether GRIDGO refuses checkout without an approval. Absent on older APIs. */
  approvalProofRequired?: boolean;
  serviceLevel: ServiceLevel;
  scheduledFor: string | null;
  /**
   * The basket's one deadline from before each product kept its own
   * (gridgo-client#189). Only a fallback now — read dates through
   * `lineDeadlineOf` / `groupDeadlineOf`.
   */
  deadline?: string | null;
  fulfillmentMode: FulfilmentMode;
  defaultDropoff: OrderPoint | null;
  /** Set when the basket was filled through the choose-before-matching flow; then read-only. */
  requestFulfillment?: RequestFulfilment | null;
  /** On a pick-up basket chosen before matching: the hub as it stands now. */
  hubPickup?: HubPickup | null;
  /** GRIDGO's figures for this draft. Null once checked out; absent on an older API. */
  clientQuote?: CartQuote | null;
  /** Artwork review timing right now (gridgo-api#203). */
  operatingStatus?: OperatingStatus | null;
  /** Set while GRIDGO is closed: when review happens and the estimate. Null while open. */
  checkoutNotice?: CheckoutNotice | null;
  lines: CartLineRecord[];
  /**
   * One per delivery (a shop by default; one per date once split, gridgo-api#275), in the order first added
   * (gridgo-client#189). Absent on older APIs.
   */
  groups?: CartGroup[];
  /** Two or more groups: grouped checkout, paid in full. Absent on older APIs. */
  isMultiGroup?: boolean;
  groupCount?: number;
  /** Distinct shops behind the groups; one shop on two dates is 1. */
  shopCount?: number;
  /** Set once a multi-shop basket has been checked out. */
  basketId?: string;
  checkedOutOrderId: string | null;
  createdAt: string;
  updatedAt: string;
};

/** One shop group of a placed multi-shop basket, with its live state. */
export type BasketGroup = {
  /** The group's own client projection, including independent cash collection. */
  order?: Order;
  orderId: string;
  label: string;
  /** This group's own date (gridgo-client#189); absent on an older API. */
  deadline?: string | null;
  state: string;
  clientItemSubtotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  pickupFeeMinor?: number;
  organizationDiscountMinor?: number;
  /** This group's share of the member perk, already out of its total. */
  memberPerkMinor?: number | null;
  memberPerk?: MemberPerkLine | null;
  /**
   * Which of this shop's deliveries this is, and how many it has, once the
   * client split one shop into separate deliveries (gridgo-api#275,
   * `docs/SHOP_DELIVERIES_API.md`). Absent for a shop delivering once.
   */
  deliveryNumber?: number;
  shopDeliveryCount?: number;
};

/**
 * A placed multi-shop basket: one payment and one receipt over several
 * ordinary orders, one per shop group (gridgo-api#117).
 */
export type Basket = {
  id: string;
  receiptOrderId: string;
  deadline: string | null;
  fulfillmentMode: FulfilmentMode;
  totalMinor: number;
  /** The full hub pick-up fee, charged once for the whole basket. */
  pickupFeeMinor?: number;
  payment: PaymentInstallment & { amountMinor: number };
  groups: BasketGroup[];
  /** Distinct shops behind the groups (gridgo-client#189); absent on older APIs. */
  shopCount?: number;
  groupCount?: number;
  createdAt?: string;
};

/** One shop's share of a placed order: its own pickup, drop-off and delivery. */
export type MatchedJob = {
  id: string;
  shop: ShopBoard | null;
  state: string;
  fulfillmentMode: FulfilmentMode;
  pickup: OrderPoint;
  dropoff: OrderPoint | null;
  deliveryDistanceMeters: number;
  deliveryFeeMinor: number;
  estimatedHours: number;
  scheduledFor: string | null;
};

export type MatchedOrder = {
  heldPayment?: HeldPayment | null;
  bigOrder?: Order["bigOrder"];
  cash?: OrderCash;
  id: string;
  state: string;
  itemSubtotalMinor: number;
  serviceFeeRateBps: number;
  serviceFeeMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  fulfillmentMode: FulfilmentMode;
  serviceLevel: ServiceLevel;
  scheduledFor: string | null;
  paymentPlan: {
    method: "qr_manual" | "cash";
    downpaymentMinor: number;
    balanceMinor: number;
    downpaymentStatus: string;
    downpaymentPercent?: number;
    /** `gridgo_voucher` when a whole-order launch voucher settled it at checkout. */
    downpaymentMethod?: string;
    downpaymentConfirmationSource?: string | null;
  };
  jobs: MatchedJob[];
  invoiceNumber: string;
  createdAt: string;
};

export type InvoiceLine = {
  id: string;
  jobId: string;
  itemName: string;
  quantity: number;
  /** The confirmed product, frozen at checkout. Absent on ordinary lines. */
  productSelection?: ProductionProductSelection | null;
  /** The shop's figures. Withheld from a client on a multi-shop receipt. */
  unitPriceMinor?: number;
  amountMinor?: number;
  /** GRIDGO's figures, fee inside (gridgo-api#132). */
  clientUnitPriceMinor?: number | null;
  clientAmountMinor?: number | null;
  artworkFileId: string | null;
  mockupFileId: string | null;
  artworkLinks?: ArtworkLink[];
  artworkAttachments?: ArtworkAttachment[];
  /** The agreed layout; null for a product without layouts. */
  printLayout?: PrintLayoutCode | null;
  dropoff: OrderPoint | null;
};

/** One shop group's section of a combined multi-shop receipt. */
export type InvoiceGroup = {
  orderId: string;
  label: string;
  /** This group's own date (gridgo-client#189); absent on an older API. */
  deadline?: string | null;
  lines: InvoiceLine[];
  clientItemSubtotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  pickupFeeMinor?: number;
  /** This group's own organization discount, already out of `totalMinor` (#166). */
  organizationDiscountMinor?: number;
  /** This group's share of the voucher, already out of `totalMinor` (gridgo-api#204). */
  voucherDiscountMinor?: number;
  /** A member perk taken out of GRIDGO's fee, already out of `totalMinor`. */
  memberPerkMinor?: number | null;
  memberPerk?: MemberPerkLine | null;
  /**
   * Which of this shop's deliveries this is, and how many it has, once the
   * client split one shop into separate deliveries (gridgo-api#275,
   * `docs/SHOP_DELIVERIES_API.md`). Absent for a shop delivering once.
   */
  deliveryNumber?: number;
  shopDeliveryCount?: number;
};

export type Invoice = {
  invoiceNumber: string;
  orderId: string;
  /** Set on the one combined receipt of a multi-shop basket. */
  basketId?: string;
  issuedAt: string;
  currency: string;
  lines: InvoiceLine[];
  /** One section per shop group, on a multi-shop receipt only. */
  groups?: InvoiceGroup[];
  /** Shop items before the fee. Deprecated on client reads — use `clientItemSubtotalMinor`. */
  itemSubtotalMinor?: number;
  /** GRIDGO's printing figure for the whole invoice, fee rounded once on the aggregate. */
  clientItemSubtotalMinor?: number | null;
  serviceFeeRateBps?: number;
  serviceFeeMinor?: number;
  /** One leg per job. `shopName` is withheld from clients in phase 3 — never draw it. */
  deliveryLines: { jobId: string; shopName?: string; amountMinor: number }[];
  /** Every fulfilment charge; a pick-up's hub fee is already inside it. */
  deliveryFeeMinor: number;
  /** Present on a pick-up chosen before matching: the hub fee inside `deliveryFeeMinor`. */
  pickupFeeMinor?: number;
  totalMinor: number;
  paymentPlan: {
    method: "qr_manual" | "cash";
    downpaymentMinor: number;
    balanceMinor: number;
    downpaymentPercent?: number;
  };
  /** An approved organization's discount, already inside `totalMinor`. */
  organizationDiscountMinor?: number;
  /** The voucher line, already inside `totalMinor` (gridgo-api#204). */
  voucher?: VoucherLine | null;
  voucherDiscountMinor?: number;
  /** A member perk taken out of GRIDGO's fee, already out of `totalMinor`. */
  memberPerkMinor?: number | null;
  memberPerk?: MemberPerkLine | null;
  /** The officer of record when the order was placed (gridgo-client#164). */
  organizationOfficer?: OrganizationOfficerSnapshot | null;
};

/**
 * What this client asked GRIDGO to match on.
 *
 * `version: 0` means they never answered and the ranking returned is the
 * platform default — the app treats that as "not yet ranked" and asks, rather
 * than matching on a preference nobody gave.
 */
export async function getPreferences(): Promise<ClientPreferences> {
  const result = await request<{ preferences: ClientPreferences }>("/me/preferences");
  return result.preferences;
}

export async function savePreferences(ranking: MatchFactor[]): Promise<ClientPreferences> {
  const result = await request<{ preferences: ClientPreferences }>("/me/preferences", {
    method: "PUT",
    body: JSON.stringify({ ranking }),
  });
  return result.preferences;
}

export async function listAddresses(): Promise<ClientAddress[]> {
  const result = await request<{ addresses: ClientAddress[] }>("/me/addresses");
  return result.addresses;
}

export async function saveAddress(input: {
  label: string;
  addressLine: string;
  point: OrderPoint;
  isDefault?: boolean;
}): Promise<ClientAddress> {
  const result = await request<{ address: ClientAddress }>("/me/addresses", {
    method: "POST",
    body: JSON.stringify(input),
  });
  nextAddresses.clear();
  return result.address;
}

/**
 * `DELETE /me/addresses/:id` — removes one of the client's own saved addresses.
 *
 * `defaultCleared` says it was the default; GRIDGO picks no replacement, so
 * the app asks. Orders, baskets and receipts keep their own copy of where they
 * were going. Unknown, already deleted and another client's ids are all
 * `404 address_not_found`.
 */
export async function deleteAddress(addressId: string): Promise<{ defaultCleared: boolean }> {
  const result = await request<{ ok: boolean; defaultCleared?: boolean }>(
    `/me/addresses/${encodeURIComponent(addressId)}`,
    { method: "DELETE" },
  );
  nextAddresses.clear();
  return { defaultCleared: result.defaultCleared === true };
}

// ---------------------------------------------------------------------------
// The account itself
//
// `GET /me` is the client account as GRIDGO holds it, `PATCH /me` corrects the
// parts this app is allowed to change, and `POST /me/business-application` is
// how a personal account asks Operations to become a business or organization.
// The account type does not change until that case is approved.
//
// A correction carries the version it was read at, and GRIDGO **requires** it:
// a `PATCH` without `expectedVersion` is refused outright, and one carrying a
// version that has moved comes back `409 account_version_conflict`. Operations
// correcting a number while the client is editing it is exactly that case, and
// the screen offers the latest rather than putting the old value back.
//
// Contract: `src/account-profile-routes.js` in gridgo-api. Every response is
// the `{ user }` envelope, and the user carries `version`.
// ---------------------------------------------------------------------------

/** The details this app may change. Email and account type are not among them. */
export type AccountPatch = {
  name?: string;
  phone?: string;
  orgName?: string;
};

/** The account, re-read. Carries the `version` every correction must quote. */
export async function getAccount(): Promise<User> {
  const result = await request<{ user: User; approvalCase?: ApprovalCaseSummary | null }>("/me");
  return withBusinessApplication(result.user, result.approvalCase);
}

// ---------------------------------------------------------------------------
// Client Home (client#335). Contract: gridgo-api `docs/CLIENT_HOME_API.md`.
// ---------------------------------------------------------------------------

/** Light, dark, or follow the phone. Saved on the account. */
export type AccountThemePreference = "system" | "light" | "dark";

const THEME_PREFERENCES: readonly AccountThemePreference[] = ["system", "light", "dark"];

function readThemePreference(value: unknown): AccountThemePreference | null {
  return THEME_PREFERENCES.find((known) => known === value) ?? null;
}

/**
 * The theme saved on the account, from `GET /auth/me/client`
 * (`clientProfile.themePreference`). Null when the API does not send one.
 */
export async function getAccountThemePreference(): Promise<AccountThemePreference | null> {
  const body = await request<{ clientProfile?: { themePreference?: unknown } | null }>("/auth/me/client");
  return readThemePreference(body?.clientProfile?.themePreference);
}

/** `PATCH /me/theme`. The last write wins; repeating the current value is a no-op. */
export async function saveAccountThemePreference(
  themePreference: AccountThemePreference,
): Promise<AccountThemePreference> {
  const body = await request<{ themePreference?: unknown }>("/me/theme", {
    method: "PATCH",
    body: JSON.stringify({ themePreference }),
  });
  return readThemePreference(body?.themePreference) ?? themePreference;
}

/** The order the smart tile shows: one of four steps. */
export type HomeActiveOrder = {
  orderId: string;
  state: string;
  /** 1 placed, 2 printing, 3 on the way / ready for pickup, 4 delivered. */
  step: number;
  stepKey: "placed" | "printing" | "on_the_way" | "delivered" | (string & {});
  stepCount: number;
  fulfillmentMode: "delivery" | "pickup" | (string & {});
  basketId: string | null;
  awaitingPayment: boolean;
  promisedAt: string | null;
  statusAt: string | null;
  time: { kind: "promised" | "since" | "delivered" | (string & {}); at: string } | null;
};

/** The client's soonest-expiring unused tester-programme voucher. */
export type HomeTesterVoucher = {
  voucherId: string;
  kind: "mission" | "referral" | "bug_report" | (string & {});
  valueMinor: number;
  code: string | null;
  expiresAt: string;
  secondsRemaining: number;
  daysLeft: number;
  redeemable: boolean;
  reserved: boolean;
};

/** `GET /me/home-summary`: everything the smart tile shows, in one call. */
export type HomeSummary = {
  serverTime: string;
  tile: "missions" | "active_order" | "tester_voucher" | "invite" | (string & {});
  missions: (FoundingTester & { total?: number }) | null;
  activeOrder: HomeActiveOrder | null;
  activeOrderCount: number;
  testerVoucher: HomeTesterVoucher | null;
  bugReport: { rewardAvailable: boolean; amountMinor: number } | null;
};

export async function getHomeSummary(): Promise<HomeSummary> {
  return request<HomeSummary>("/me/home-summary");
}

// ---------------------------------------------------------------------------
// Google Play tester program. Contract: gridgo-api `docs/TESTER_PROGRAM_API.md`.
// Separate from Founding Tester: no reward, no voucher.
// ---------------------------------------------------------------------------

export type TesterFeedbackTrigger = "streak_3" | "streak_7" | "streak_10" | "streak_14" | "completed_order";

export type TesterProgramState =
  | { enrolled: false }
  | {
      enrolled: true;
      app: string;
      /** Today's day in the run once checked in, else the next one to check. */
      day: number;
      streak: number;
      checkedInToday: boolean;
      runComplete: boolean;
      /** The run is complete or the app is production approved. */
      stopped: boolean;
      /**
       * The app is production approved (additive; an older GRIDGO omits it,
       * read as false). Tells approval apart from a completed run, which
       * `stopped` alone cannot.
       */
      productionApproved?: boolean;
      /** Today in Manila, `YYYY-MM-DD`, by GRIDGO's clock. */
      manilaDate: string;
      nudge: { trigger: TesterFeedbackTrigger } | null;
    };

export type TesterFeedbackEvent = "shown" | "tapped" | "dismissed";

/** A pure read; it never checks in. `{ enrolled: false }` for everyone else. */
export async function getTesterProgram(): Promise<TesterProgramState> {
  return request<TesterProgramState>("/me/tester-program?app=client");
}

/** Idempotent per Manila day. `404 not_enrolled` when the account is not a tester. */
export async function testerCheckIn(version: string, source: "open" | "button"): Promise<TesterProgramState> {
  return request<TesterProgramState>("/me/tester-program/check-in", {
    method: "POST",
    body: JSON.stringify({ app: "client", version, source }),
  });
}

export async function reportTesterFeedback(event: TesterFeedbackEvent, trigger: TesterFeedbackTrigger): Promise<void> {
  await request<{ ok: true }>("/me/tester-program/feedback", {
    method: "POST",
    body: JSON.stringify({ app: "client", event, trigger }),
  });
}

// ---------------------------------------------------------------------------
// Google Play closed-test opt-in. Contract: gridgo-api `docs/PLAY_OPTIN_API.md`.
// Every call names this app, the phone's platform and this build's channel.
// ---------------------------------------------------------------------------

export type PlayOptinStep = "confirm_gmail" | "join_group" | "open_optin" | "install_from_play" | "opted_in";

export type PlayOptinState = {
  app: string;
  /** GRIDGO's answer to "draw the card": Android, not Play, campaign on, not opted in, under three dismissals. */
  show: boolean;
  step: PlayOptinStep | (string & {});
  gmailSuggestion: string | null;
  /** `automatic`: GRIDGO adds the Gmail to the group. `link`: the person joins through `groupJoinUrl`. */
  groupMode: "automatic" | "link" | (string & {});
  campaignEnabled: boolean;
  optInUrl: string;
  groupJoinUrl: string | null;
  target: number;
  optedIn: boolean;
  dismissCount: number;
  playStoreUrl: string;
};

export type PlayOptinInstall = { platform: "android" | "ios" | "web"; channel: "play" | "sideload" };

export type PlayOptinEvent = "shown" | "tapped" | "dismissed" | "group_opened" | "optin_opened";

/** Also the install report: a Play build's read is what records its opt-in. */
export async function getPlayOptin(install: PlayOptinInstall): Promise<PlayOptinState> {
  const query = new URLSearchParams({ app: "client", platform: install.platform, channel: install.channel });
  return request<PlayOptinState>(`/me/play-optin?${query.toString()}`);
}

export async function confirmPlayOptinGmail(
  install: PlayOptinInstall,
  email: string,
  googleAccount: boolean,
): Promise<PlayOptinState> {
  return request<PlayOptinState>("/me/play-optin/confirm-gmail", {
    method: "POST",
    body: JSON.stringify({ app: "client", ...install, email, ...(googleAccount ? { googleAccount: true } : {}) }),
  });
}

export async function reportPlayOptinEvent(install: PlayOptinInstall, type: PlayOptinEvent): Promise<void> {
  await request<{ ok: true }>("/me/play-optin/event", {
    method: "POST",
    body: JSON.stringify({ app: "client", ...install, type }),
  });
}

/**
 * File a report through `POST /issue-reports` with the client's session, so
 * the report records its reporter — the only way a confirmed bug can earn the
 * tester's one-time voucher (gridgo-api `docs/ISSUE_REPORTS_API.md`).
 */
export async function fileIssueReport(input: {
  issue: string;
  category?: "bug" | "feature" | "other";
}): Promise<{ id: string; createdAt: string }> {
  return request<{ id: string; createdAt: string }>("/issue-reports", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

// ---------------------------------------------------------------------------
// Founding Tester path and invites (client#323). Contract: gridgo-api
// `docs/FOUNDING_TESTER_API.md`. Every route answers `FoundingTesterRead`, and
// the installation ID is this app's own UUID v4 (`lib/installationId.ts`).
// ---------------------------------------------------------------------------

/** The five steps and the invite counts. A pure read: it never issues a reward. */
export async function getFoundingTester(): Promise<FoundingTesterRead> {
  return request<FoundingTesterRead>("/me/founding-tester");
}

/** Records this installation against the signed-in account. Idempotent. */
export async function recordTesterInstallation(installationId: string): Promise<FoundingTesterRead> {
  return request<FoundingTesterRead>("/me/founding-tester/installation", {
    method: "POST",
    body: JSON.stringify({ installationId }),
  });
}

/** Makes the client's permanent invite code, or returns the one already made. */
export async function createTesterInvite(installationId: string | null): Promise<FoundingTesterRead> {
  return request<FoundingTesterRead>("/me/founding-tester/invite", {
    method: "POST",
    body: JSON.stringify(installationId ? { installationId } : {}),
  });
}

/**
 * "Track your order": the client opened this order's tracking screen. Only
 * that screen calls it — an order showing up on Home is not tracking it.
 */
export async function acknowledgeTesterTracking(
  orderId: string,
  installationId: string | null,
): Promise<FoundingTesterRead> {
  return request<FoundingTesterRead>(`/orders/${encodeURIComponent(orderId)}/tester-tracking`, {
    method: "POST",
    body: JSON.stringify(installationId ? { installationId } : {}),
  });
}

// ---------------------------------------------------------------------------
// Invite a friend (gridgo-api#596). Contract: gridgo-api
// `docs/INVITE_FRIEND_API.md`. Behind the `inviteFriend` release switch: off,
// `GET` answers `{enabled:false}` and both `POST`s answer
// `409 invite_friend_off`; an older GRIDGO answers 404.
// ---------------------------------------------------------------------------

/** The invite, as GRIDGO answers every Invite a friend route. Counts only. */
export type InviteFriendRead = {
  serverTime: string;
  enabled: boolean;
  /** The client's permanent personal code; null until `POST /me/invite-friend/code`. */
  code?: string | null;
  /** The GRIDGO invite link carrying the code; null while Super Admin has not set its address. */
  link?: string | null;
  voucherValidityDays?: number;
  counts?: { downloaded: number; firstOrder: number; vouchersEarned: number };
  /** The caller's own referral, when they joined with someone else's code. The inviter is never named. */
  invitedBy?: { status: string; countedAt?: string | null; firstOrderAt?: string | null } | null;
};

export async function getInviteFriend(): Promise<InviteFriendRead> {
  return request<InviteFriendRead>("/me/invite-friend");
}

/** Makes the client's personal code if missing (idempotent). */
export async function createInviteFriendCode(installationId: string | null): Promise<InviteFriendRead> {
  return request<InviteFriendRead>("/me/invite-friend/code", {
    method: "POST",
    body: JSON.stringify(installationId ? { installationId } : {}),
  });
}

/** Sign-up with a friend's code, sent once right after the account is made. */
export async function claimInviteFriend(code: string, installationId: string): Promise<InviteFriendRead> {
  return request<InviteFriendRead>("/me/invite-friend/claim", {
    method: "POST",
    body: JSON.stringify({ code, installationId }),
  });
}

export async function patchAccount(
  patch: AccountPatch,
  expectedVersion: number,
): Promise<User> {
  const result = await request<{ user: User; approvalCase?: ApprovalCaseSummary | null }>("/me", {
    method: "PATCH",
    body: JSON.stringify({ expectedVersion, ...patch }),
  });
  return withBusinessApplication(result.user, result.approvalCase);
}

export function newIdempotencyKey(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  return `apply-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export type MatchInput = {
  subcategoryCode: string;
  /**
   * This order's ranking. Omit to use the one saved on the account — which is
   * what skipping the per-order step means. Never saves the preference.
   */
  ranking?: MatchFactor[];
  addressId?: string;
  dropoff?: OrderPoint | null;
  /**
   * The basket this product joins. GRIDGO rechecks a shop's queue with what
   * the basket already has there, and keeps shop identities out of a
   * multi-shop answer (gridgo-api#117). The product keeps its own `deadline`
   * (gridgo-client#189).
   * Sent only once the basket has a line — see `basketMatchContext`.
   */
  cartId?: string;
  /**
   * Add more from one shop group of the basket: matching is held to that
   * group's shop without the client ever naming it. Needs `cartId`.
   */
  groupId?: string;
  /**
   * When the client needs it. A filter, not a preference: a shop that cannot
   * finish by this is not offered rather than ranked lower, because "can you
   * make Friday" is not something to weigh against a price.
   */
  deadline?: string | null;
  /**
   * Delivery or pick-up, chosen before matching (gridgo-api#148). Delivery
   * needs `dropoff` or `addressId`; pick-up is matched against GRIDGO Office.
   * Omitted on a basket that started before the choice moved here, which
   * keeps its checkout-time choice.
   */
  fulfillmentMode?: FulfilmentMode;
};

/**
 * The one shop, and why.
 *
 * A drop-off is required when the client ranked distance first — there is no
 * "nearest" until GRIDGO knows what it is near — and the API refuses without
 * one rather than quietly matching on the other two.
 */
export async function matchShop(input: MatchInput): Promise<MatchResult> {
  return request<MatchResult>("/me/matches", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** The next-best shop, given every one already seen. */
export async function matchNextShop(
  input: MatchInput & { excludedSupplierIds: string[] },
): Promise<MatchResult> {
  return request<MatchResult>("/me/matches/next", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** Why a shop group has nothing more to offer. Open: a newer reason must not crash. */
export type CartGroupEmptyReason = "no_orderable_listings" | "deadline_not_met" | (string & {});

/**
 * What one shop group of the basket can still take (gridgo-api#244), for
 * "Add more from Shop A". The same anonymous card as another shop's listing on
 * the match — no shop, no address, no ids that say whose — and no
 * `selectToken`: a pick is matched to the group to get one.
 */
export type CartGroupListings = {
  groupId: string;
  /** GRIDGO's label for the group, the same as the basket's ("Shop A"). */
  label: string;
  deadline: string | null;
  listings: OtherListing[];
  /** Null whenever `listings` has something in it. */
  emptyReason: CartGroupEmptyReason | null;
};

export async function getCartGroupListings(
  cartId: string,
  groupId: string,
): Promise<CartGroupListings> {
  return request<CartGroupListings>(
    `/me/carts/${encodeURIComponent(cartId)}/groups/${encodeURIComponent(groupId)}/listings`,
  );
}

/* -------------------------------------------------------------------------- */
/* Quote requests: custom signage and 3D printing (gridgo-api#226)             */
/* -------------------------------------------------------------------------- */

/**
 * A brief Operations prices by hand (gridgo-api `docs/QUOTE_REQUESTS_API.md`).
 * The client projection carries no shop, supplier id, shop price or listing
 * id; `clientPriceMinor` is already GRIDGO's all-in price.
 */
export type QuoteRequestStatus =
  | "requested"
  | "quoting"
  | "published"
  | "accepted"
  | "ordered"
  | "expired"
  | "cancelled"
  | (string & {});

export type QuoteProductionTime =
  | { mode: "same_day"; hours?: number | null }
  | { mode: "days"; minDays?: number | null; maxDays?: number | null }
  | { mode: string & {}; [key: string]: unknown };

export type QuoteOption = {
  label: string;
  rank?: number;
  clientPriceMinor: number;
  productionTime?: QuoteProductionTime | null;
  /** GRIDGO's client promise for this option. */
  readyBy?: string | null;
  eventDateFit?: "before" | "after" | null;
  recommendedOptions?: string | null;
  distanceZone?: DistanceZone | null;
  rating?: ShopRating | null;
  /** False once the request is no longer open for a choice. */
  acceptable?: boolean;
};

export type QuoteRequest = {
  productSelection?: import("@/lib/previewProducts").ProductSnapshot;
  id: string;
  status: QuoteRequestStatus;
  version: number;
  productType: string;
  productTypeName?: string | null;
  use: string;
  placement: "indoor" | "outdoor" | (string & {});
  size: string;
  quantity: number;
  notes?: string | null;
  budgetMinor?: number | null;
  eventDate?: string | null;
  referenceFiles?: { fileId: string; originalFilename: string | null }[];
  requestFulfillment?: RequestFulfilment | null;
  ranking?: string[];
  options: QuoteOption[];
  matchReason?: MatchReasonBadge | null;
  publishedAt?: string | null;
  validUntil?: string | null;
  acceptedOption?: string | null;
  acceptedAt?: string | null;
  cartId?: string | null;
  orderId?: string | null;
  cancelledAt?: string | null;
  cancelledBy?: string | null;
  cancelReason?: string | null;
  expiredAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type QuoteRequestInput = {
  productType: string;
  use: string;
  placement: "indoor" | "outdoor";
  size: string;
  quantity: number;
  referenceFileIds: string[];
  notes?: string;
  budgetMinor?: number;
  eventDate?: string;
  fulfillmentMode: FulfilmentMode;
  dropoff?: OrderPoint;
};

export async function createQuoteRequest(input: QuoteRequestInput): Promise<QuoteRequest> {
  const result = await request<{ quoteRequest: QuoteRequest }>("/me/quote-requests", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.quoteRequest;
}

export async function listQuoteRequests(): Promise<QuoteRequest[]> {
  const result = await request<{ quoteRequests: QuoteRequest[] }>("/me/quote-requests");
  return result.quoteRequests ?? [];
}

export async function getQuoteRequest(id: string): Promise<QuoteRequest> {
  const result = await request<{ quoteRequest: QuoteRequest }>(
    `/me/quote-requests/${encodeURIComponent(id)}`,
  );
  return result.quoteRequest;
}

/** Accepting opens a fresh draft cart holding the option; checkout is the ordinary one. */
export async function acceptQuoteOption(
  id: string,
  option: string,
  expectedVersion?: number,
): Promise<{ quoteRequest: QuoteRequest; cart: Cart }> {
  return request<{ quoteRequest: QuoteRequest; cart: Cart }>(
    `/me/quote-requests/${encodeURIComponent(id)}/accept`,
    { method: "POST", body: JSON.stringify({ option, expectedVersion }) },
  );
}

export async function cancelQuoteRequest(id: string, reason?: string): Promise<QuoteRequest> {
  const result = await request<{ quoteRequest: QuoteRequest }>(
    `/me/quote-requests/${encodeURIComponent(id)}/cancel`,
    { method: "POST", body: JSON.stringify(reason ? { reason } : {}) },
  );
  return result.quoteRequest;
}

// ---- Sample First (gridgo-api#222, docs/SAMPLE_FIRST_API.md) ----

export type SampleBatchPricing = "held" | "current";

export type SampleBatchStatus =
  | "awaiting_sample"
  | "approved"
  | "ordered"
  | "rejected"
  | "cancelled"
  | (string & {});

/** The sample decision copied onto the sample and batch orders. */
export type SampleDecision = {
  draftId: string;
  decision: "approved" | "rejected" | (string & {});
  method?: string;
  at: string;
  samplePhotoFileId?: string | null;
  note?: string | null;
  reason?: string;
  next?: "resample" | "cancel";
};

/** A batch price GRIDGO worked out: item money, before service fee and delivery. */
export type SampleBatchPrice = { quantity: number; clientItemMinor: number };

/** The batch a client meant to order, kept while the sample is made. */
export type SampleBatch = {
  id: string;
  status: SampleBatchStatus;
  tags?: string[];
  catalogItemId: string;
  itemName: string | null;
  sampleOrderId: string;
  sampleOrderState: string | null;
  batchOrderId: string | null;
  previousDraftId: string | null;
  replacedByDraftId: string | null;
  batch: {
    quantity: number;
    optionIds?: string[];
    specialInstructions?: string | null;
    [key: string]: unknown;
  };
  holdDays: number;
  sampleDeliveredAt: string | null;
  heldUntil: string | null;
  holdActive: boolean;
  holdExpired: boolean;
  heldPrice: SampleBatchPrice | null;
  currentPrice: SampleBatchPrice | null;
  canOrderAtHeldPrice: boolean;
  heldPriceBlocker: string | null;
  canOrderAtCurrentPrice: boolean;
  /** A tick today; an unknown method is approved with its own evidence. */
  approval: {
    version: number;
    method: string;
    accepted: boolean;
    samplePhotoFileId: string | null;
    note?: string | null;
    at: string;
  } | null;
  rejection: { version: number; reason: string; next: "resample" | "cancel"; at: string } | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export async function listSampleBatches(): Promise<SampleBatch[]> {
  const result = await request<{ sampleBatches: SampleBatch[] }>("/me/sample-batches");
  return result.sampleBatches ?? [];
}

/** `quantity` prices both the held and today's figure for another batch size. */
export async function getSampleBatch(id: string, quantity?: number): Promise<SampleBatch> {
  const query = quantity != null ? `?quantity=${encodeURIComponent(String(quantity))}` : "";
  const result = await request<{ sampleBatch: SampleBatch }>(
    `/me/sample-batches/${encodeURIComponent(id)}${query}`,
  );
  return result.sampleBatch;
}

/** Approve with a tick and a photo uploaded as `approval_sample_photo`. */
export async function approveSampleBatch(
  id: string,
  input: { samplePhotoFileId: string; note?: string },
): Promise<SampleBatch> {
  const result = await request<{ sampleBatch: SampleBatch }>(
    `/me/sample-batches/${encodeURIComponent(id)}/approve`,
    {
      method: "POST",
      body: JSON.stringify({ accepted: true, method: "tick", ...input }),
    },
  );
  return result.sampleBatch;
}

export async function rejectSampleBatch(
  id: string,
  input: { reason: string; next: "resample" | "cancel" },
): Promise<SampleBatch> {
  const result = await request<{ sampleBatch: SampleBatch }>(
    `/me/sample-batches/${encodeURIComponent(id)}/reject`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.sampleBatch;
}

export async function cancelSampleBatch(id: string, reason?: string): Promise<SampleBatch> {
  const result = await request<{ sampleBatch: SampleBatch }>(
    `/me/sample-batches/${encodeURIComponent(id)}/cancel`,
    { method: "POST", body: JSON.stringify(reason ? { reason } : {}) },
  );
  return result.sampleBatch;
}

/** A new basket holding the batch, at the held or today's price. */
export async function createSampleBatchCart(
  id: string,
  input: { pricing: SampleBatchPricing; quantity?: number },
): Promise<Cart> {
  const result = await request<{ cart: Cart }>(
    `/me/sample-batches/${encodeURIComponent(id)}/cart`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.cart;
}

export type CartFulfilment = {
  fulfillmentMode?: FulfilmentMode;
  serviceLevel?: ServiceLevel;
  scheduledFor?: string | null;
  defaultDropoff?: OrderPoint | null;
  /** The basket's one deadline, ISO. Only an older basket has one (gridgo-client#189). */
  deadline?: string;
};

export async function createCart(input: CartFulfilment = {}): Promise<Cart> {
  const result = await request<{ cart: Cart }>("/me/carts", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return result.cart;
}

export async function getCart(cartId: string, options?: Pick<RequestOptions, "fresh">): Promise<Cart> {
  const result = await request<{ cart: Cart }>(`/me/carts/${encodeURIComponent(cartId)}`, {}, options);
  return result.cart;
}

export async function setCartFulfilment(
  cartId: string,
  input: CartFulfilment,
): Promise<Cart> {
  const result = await request<{ cart: Cart }>(
    `/me/carts/${encodeURIComponent(cartId)}/fulfillment`,
    { method: "PUT", body: JSON.stringify(input) },
  );
  return result.cart;
}

/** One drop-off for the whole run, or a different one per line. */
export async function setCartDropoffs(
  cartId: string,
  input: {
    defaultDropoff?: OrderPoint | null;
    lines?: { lineId: string; dropoff: OrderPoint | null }[];
  },
): Promise<Cart> {
  const result = await request<{ cart: Cart }>(
    `/me/carts/${encodeURIComponent(cartId)}/dropoffs`,
    { method: "PUT", body: JSON.stringify(input) },
  );
  return result.cart;
}

/**
 * How one shop's products travel (gridgo-api#275, `docs/SHOP_DELIVERIES_API.md`):
 * `by_deadline` is one delivery per product date, each with its own delivery
 * fee; `none` puts them all in one delivery by the earliest date. `groupId` is
 * any current group of that shop. Refused with `409 deadline_not_met`
 * (`{lineIds, deadline}`) when a delivery could not be ready by its date.
 */
export async function setCartDeliveries(
  cartId: string,
  groupId: string,
  split: "by_deadline" | "none",
): Promise<Cart> {
  const result = await request<{ cart: Cart }>(
    `/me/carts/${encodeURIComponent(cartId)}/groups/${encodeURIComponent(groupId)}/deliveries`,
    { method: "PUT", body: JSON.stringify({ split }) },
  );
  return result.cart;
}

export async function addCartLine(
  cartId: string,
  input: {
    catalogItemId: string;
    /**
     * A listing picked on the match screen travels as its token, so the
     * server resolves the press and keeps the job's deadline on the line.
     * Both or neither; without them this is the plain catalogue add.
     */
    matchRequestId?: string;
    selectToken?: string;
    optionIds: string[];
    quantity: number;
    /** Required by a listing the shop prices by size; refused by any other. */
    measurement?: LineMeasurement | null;
    pageRange?: string | null;
    structuredSpec?: Record<string, unknown>;
    artworkFileId?: string | null;
    /** Replaces the line's links; `[]` clears them. Omit to keep them. */
    artworkLinks?: ArtworkLink[];
    /** Up to 300 characters; GRIDGO masks contact details before saving. */
    specialInstructions?: string;
    /** Only for a listing that offers layouts; GRIDGO refuses it on any other. */
    printLayout?: PrintLayoutCode | null;
    /** Copies of each page or sets of the document; a colour-priced listing needs one. */
    quantityMode?: QuantityMode | null;
    /** Up to eight exact colours; omit when the client named none. */
    colorTargets?: ColorTargetInput[];
    dropoff?: OrderPoint | null;
    /**
     * Order one sample piece instead (gridgo-api#222). `quantity` is then the
     * batch the sample stands for. Only into an empty basket.
     */
    sample?: boolean;
    /** With `sample`: the draft rejected for a new sample that this replaces. */
    replacesSampleBatchId?: string;
  },
): Promise<Cart> {
  const result = await request<{ cart: Cart }>(
    `/me/carts/${encodeURIComponent(cartId)}/lines`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.cart;
}

/** What a line write may change; omit a field to keep it. */
export type CartLineChange = Parameters<typeof updateCartLine>[2];

export async function updateCartLine(
  cartId: string,
  lineId: string,
  input: {
    quantity?: number;
    optionIds?: string[];
    measurement?: LineMeasurement | null;
    pageRange?: string | null;
    structuredSpec?: Record<string, unknown>;
    artworkFileId?: string | null;
    /** Replaces the line's links; `[]` clears them. Omit to keep them. */
    artworkLinks?: ArtworkLink[];
    /**
     * Replaces every file and link, in this order (at most 10). Never sent
     * with `artworkFileId` or `artworkLinks`: GRIDGO refuses the mix.
     */
    artworkAttachments?: ArtworkAttachmentInput[];
    /** Empty clears the note; omit to keep it. */
    specialInstructions?: string;
    /** A layout the listing offers, or null to clear it; omit to keep it. */
    printLayout?: PrintLayoutCode | null;
    /** Copies of each page or sets of the document; null clears it; omit to keep it. */
    quantityMode?: QuantityMode | null;
    /** Replaces the whole list; `[]` clears it; omit to keep it. */
    colorTargets?: ColorTargetInput[] | null;
    dropoff?: OrderPoint | null;
    /**
     * The whole cover and spine form, or null to clear it; omit to keep it.
     * A separate cover's file must already be one of this line's files.
     */
    coverSpine?: CoverSpineInput | null;
    /**
     * Move this product to another date (gridgo-client#189). GRIDGO rechecks
     * the listing against it and refuses with `409 deadline_not_met`.
     */
    deadline?: string;
  },
): Promise<Cart> {
  const result = await request<{ cart: Cart }>(
    `/me/carts/${encodeURIComponent(cartId)}/lines/${encodeURIComponent(lineId)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return result.cart;
}

/**
 * Ask GRIDGO to measure the basket's artwork for the paper and layout chosen
 * (gridgo-api `docs/COLOUR_PRICING_API.md`). Idempotent: `{}` makes sure the
 * current request exists; `retry` re-runs a failed one (after 30 seconds).
 * The answer is only a receipt — the result arrives on the basket, so read it
 * with `getCart`.
 */
export async function requestColourAnalysis(cartId: string, options: { retry?: boolean } = {}): Promise<void> {
  await request(`/me/carts/${encodeURIComponent(cartId)}/colour-analysis`, {
    method: "POST",
    body: JSON.stringify(options.retry ? { retry: true } : {}),
  });
}

/**
 * GRIDGO's fit check for a configuration not saved yet (gridgo-api
 * `docs/PRINT_LAYOUT_API.md`): the same object a cart line carries, for the
 * options on screen. Read-only. Null for a product without layouts.
 */
export async function getPrintLayoutCheck(input: {
  catalogItemId: string;
  optionIds: string[];
  /** The client's own ready artwork, at most ten. */
  fileIds: string[];
  layout?: PrintLayoutCode | null;
}): Promise<PrintLayoutCheck | null> {
  const query = new URLSearchParams({ catalogItemId: input.catalogItemId });
  if (input.optionIds.length) query.set("optionIds", input.optionIds.join(","));
  if (input.fileIds.length) query.set("fileIds", input.fileIds.slice(0, 10).join(","));
  if (input.layout) query.set("layout", input.layout);
  const result = await request<{ check: PrintLayoutCheck | null }>(`/me/print-layout-check?${query}`);
  return result.check ?? null;
}

/**
 * Rate the shop that ran a finished order.
 *
 * Once per order — the platform refuses a second, which is the honest answer
 * when two devices race rather than something to paper over here.
 */
/** One day, and whether GRIDGO could finish this kind of work by the end of it. */
export type DeadlineDay = {
  /** Local calendar day, `YYYY-MM-DD`. */
  day: string;
  /**
   * The legacy answer, still sent beside `status`:
   * `cannot` — nobody could finish by then.
   * `tight`  — somebody could, but the choice is narrow (Rush is `tight` too).
   * `open`   — comfortably achievable.
   *
   * Never a count. A client is not told how many shops print something.
   */
  state: "cannot" | "tight" | "open";
  /**
   * Tight, Secured or Rush (gridgo-api#292, `docs/SCHEDULING_API.md`).
   * Absent on an older API — read through `dayChoiceOf`.
   */
  status?: SchedulingStatus;
  /**
   * Why a `cannot` day cannot: GRIDGO is closed, the cutoff passed, it is
   * before the shop's shortest time, or nobody offers this at all. Null when
   * reachable; absent on an older API.
   */
  reason?: DeadlineDayReason | null;
  /** The ready time behind this day's status; null on an impossible day. */
  readyBy?: string | null;
  /** The faster speed a Rush day needs. Carries no shop. */
  rushTier?: CatalogSpeedTier | null;
};

export type SchedulingStatus = "not_possible" | "tight" | "secured" | "rush" | (string & {});

export type DeadlineDayReason =
  | "gridgo_closed_sunday"
  | "gridgo_closed"
  | "outside_operating_hours"
  | "after_dispatch_cutoff"
  | "before_shortest_time"
  | "no_eligible_listing"
  /** gridgo-api#203's single reason, before #292 split it. */
  | "review_production_delivery_exceeds_deadline"
  | (string & {});

/**
 * Tight, Secured or Rush for one listing, group or order (gridgo-api#292).
 * Every instant is a client estimate, never the shop's production deadline.
 */
export type Scheduling = {
  source?: string;
  version?: number;
  status: SchedulingStatus;
  reason?: DeadlineDayReason | null;
  earliestReadyBy?: string | null;
  securedReadyBy?: string | null;
  /** The ready time for the date asked for. */
  readyBy?: string | null;
  sameDay?: boolean;
  tightDeadline?: boolean;
  /** "Tight deadline" — GRIDGO's own words. */
  label?: string | null;
  /** The listed faster speed this answer needs, with its client prices. */
  rushTier?: CatalogSpeedTier | null;
  expressListing?: boolean;
};

/**
 * Today's last order time (gridgo-api#352, `docs/SCHEDULING_API.md`). `at` is
 * exclusive: at that instant today stops being selectable. A hint about now,
 * not a reservation, and `passed: false` does not mean today is open: GRIDGO
 * may not have opened yet, so read it with `days`.
 */
export type SameDayOrderBy = {
  at: string;
  passed: boolean;
};

export type DeadlineDays = {
  days: DeadlineDay[];
  /** The earliest ready instant, whatever the display horizon. */
  earliest: string | null;
  /** Artwork review timing the days were counted from. */
  operatingStatus?: OperatingStatus | null;
  /** Null when no order time today could reach today; absent on an older API. */
  sameDayOrderBy?: SameDayOrderBy | null;
};

/**
 * Which days GRIDGO could make, for one kind of work.
 *
 * Answered by the platform because the queues and capacities behind it are the
 * shops' own. `earliest` is null when nobody prints this at all.
 */
export async function deadlineDays(
  subcategoryCode: string,
  // Four months. A print deadline is regularly further out than a fortnight,
  // and a shorter window reads to a client as GRIDGO refusing the date rather
  // than the calendar simply stopping.
  days = 120,
): Promise<DeadlineDays> {
  const query = `?subcategoryCode=${encodeURIComponent(subcategoryCode)}&days=${days}`;
  return request<DeadlineDays>(`/me/deadline-days${query}`);
}

/**
 * Season windows: when shops fill up early (`docs/SEASON_WINDOWS_API.md`).
 *
 * Public and awareness only. Read through `parseSeasonWindows`, which drops a
 * malformed row rather than failing the read.
 */
export async function getSeasonWindows(): Promise<SeasonWindows> {
  return parseSeasonWindows(await request<unknown>("/season-windows"));
}

export async function rateOrder(
  orderId: string,
  input: { qualityStars: number; speedStars: number; valueStars: number; tags?: string[]; comment?: string },
): Promise<void> {
  await request(`/orders/${encodeURIComponent(orderId)}/review`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * `GET /shops/:supplierId/ratings` — a shop's private rating summary for a
 * signed-in client; null under five reviews (gridgo-api `docs/SHOP_RATINGS_API.md`).
 */
export async function getShopRatings(supplierId: string): Promise<ShopRatingSummary | null> {
  return parseShopRatings(await request<unknown>(`/shops/${encodeURIComponent(supplierId)}/ratings`));
}

/**
 * `GET /shops/:supplierId/profile` — the shop profile on the Express map
 * (gridgo-client#560). Null when GRIDGO has none to show: the switch is off,
 * an older API, or a shop the client may not see (404 or 403).
 */
export async function getShopProfile(supplierId: string): Promise<ShopProfile | null> {
  try {
    return parseShopProfile(await request<unknown>(`/shops/${encodeURIComponent(supplierId)}/profile`));
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) return null;
    throw error;
  }
}

export async function removeCartLine(cartId: string, lineId: string): Promise<Cart> {
  const result = await request<{ cart: Cart }>(
    `/me/carts/${encodeURIComponent(cartId)}/lines/${encodeURIComponent(lineId)}`,
    { method: "DELETE" },
  );
  return result.cart;
}

/**
 * Accept artwork warnings on a line. Replaces the line's acceptances, so send
 * every one the client keeps; `[]` withdraws them all. `409
 * artwork_warning_not_found` means the line changed: re-read it.
 */
export async function acceptArtworkWarnings(
  cartId: string,
  lineId: string,
  accept: { fileId: string; code: string }[],
): Promise<Cart> {
  const result = await request<{ cart: Cart }>(
    `/me/carts/${encodeURIComponent(cartId)}/lines/${encodeURIComponent(lineId)}/artwork-warnings`,
    { method: "PUT", body: JSON.stringify({ accept }) },
  );
  return result.cart;
}

/**
 * What the client approved, for the whole basket: GRIDGO refuses the order with
 * `checkout_total_changed`, and writes nothing, if it would come to anything
 * else. Due now is the full total for cash or one full payment, and 0 when a
 * voucher covers it. A GRIDGO from before this check ignores both.
 */
export type ApprovedAmounts = { expectedTotalMinor?: number; expectedDueNowMinor?: number };

/**
 * Place the order.
 *
 * QR Ph sends its reference and receipt screenshot; cash sends its method only. The
 * payment is submitted, never confirmed, because Operations matches it against
 * the GRIDGO wallet by hand. The order comes back waiting for Operations QA.
 *
 * `payment` is null only when a whole-order launch voucher leaves nothing to
 * pay up front (the quote's `downpaymentMinor` is 0): GRIDGO then settles the
 * first payment with the voucher and refuses neither a reference nor proof,
 * because there is no transfer to evidence.
 */
export async function checkoutCart(
  cartId: string,
  payment: { reference: string; proofFileId: string } | { method: "cash" } | null,
  artworkRights?: ArtworkRightsBody | null,
  approval?: ApprovalBody | null,
  /** The member perk on screen; GRIDGO refuses with `member_perk_changed` if it moved. */
  expectedMemberPerkMinor?: number,
  /** Kept for the basket until GRIDGO answers for sure (`lib/checkoutReconcile.ts`). */
  idempotencyKey?: string,
  expectedMembershipId?: string | null,
  approved?: ApprovedAmounts,
): Promise<{ order: MatchedOrder; invoice: Invoice; basket?: Basket }> {
  return request(`/me/carts/${encodeURIComponent(cartId)}/checkout`, {
    method: "POST",
    ...(idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : {}),
    body: JSON.stringify({
      ...(payment ? { payment: { method: "qr_manual", ...payment } } : {}),
      // GRIDGO records the rights statement against every order the basket
      // becomes, so it rides on checkout rather than on the upload.
      ...(artworkRights
        ? { legalConsentVersion: LEGAL_CONSENT_VERSION, artworkRights }
        : {}),
      // One approval for the whole basket; GRIDGO keeps a record per order.
      ...(approval ? { approval } : {}),
      ...(expectedMemberPerkMinor === undefined ? {} : { expectedMemberPerkMinor }),
      ...(expectedMembershipId === undefined ? {} : { expectedMembershipId }),
      ...approved,
    }),
  });
}

/** A placed multi-shop basket with every group's live state. */
export async function getBasket(basketId: string): Promise<Basket> {
  const result = await request<{ basket: Basket }>(`/baskets/${encodeURIComponent(basketId)}`);
  return result.basket;
}

/**
 * Send the basket's one payment again after Operations turned it back.
 *
 * A multi-shop group's own payment routes answer `409 basket_payment_required`:
 * one transfer covers every group, so it is submitted once, here.
 */
export async function submitBasketPayment(
  basketId: string,
  reference: string,
  proofFileId: string,
): Promise<Basket> {
  const result = await request<{ basket: Basket }>(
    `/baskets/${encodeURIComponent(basketId)}/payment/submit`,
    {
      method: "POST",
      body: JSON.stringify({ method: "qr_manual", reference, proofFileId }),
    },
  );
  return result.basket;
}

export async function getInvoice(orderId: string): Promise<Invoice> {
  const result = await request<{ invoice: Invoice }>(
    `/orders/${encodeURIComponent(orderId)}/invoice`,
  );
  return result.invoice;
}

export type { PhysicalInvoiceDraft, PhysicalInvoiceRequest };

export async function getPhysicalInvoice(orderId: string): Promise<PhysicalInvoiceRequest | null> {
  try {
    const result = await request<{ request: PhysicalInvoiceRequest }>(
      `/orders/${encodeURIComponent(orderId)}/physical-invoice`,
    );
    return result.request;
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.body as { error?: string } | null)?.error === "physical_invoice_not_found"
    ) {
      return null;
    }
    throw error;
  }
}

export async function requestPhysicalInvoice(
  orderId: string,
  draft: PhysicalInvoiceDraft,
): Promise<PhysicalInvoiceRequest> {
  const result = await request<{ request: PhysicalInvoiceRequest }>(
    `/orders/${encodeURIComponent(orderId)}/physical-invoice`,
    { method: "POST", body: JSON.stringify(draft) },
  );
  return result.request;
}

// ---------------------------------------------------------------------------
// Vouchers — see docs/VOUCHERS_API.md in gridgo-api (gridgo-api#204)
// ---------------------------------------------------------------------------

export type VoucherStatus = "available" | "used" | "expired" | "void" | (string & {});

/**
 * One wallet item. GRIDGO pays for it: it is never cash and never someone
 * else's. `redeemable` is false while it is held for an order (`reservation`)
 * or its offer is paused — it still sits under Available.
 */
type VoucherBase = {
  id: string;
  campaignId: string;
  name: string | null;
  status: VoucherStatus;
  issuedAt: string;
  expiresAt: string;
  secondsRemaining: number;
  redeemable: boolean;
  reservation: { id: string; cartId: string; expiresAt: string } | null;
  fundedBy: "GRIDGO" | (string & {});
  transferable: false;
  cashValue: false;
  /**
   * The voucher's own code, private to its holder. Only a survey reward
   * carries one (gridgo-api `docs/SURVEY_API.md`); typing it elsewhere finds
   * this same voucher and never makes another.
   */
  code?: string | null;
  /**
   * A launch voucher (gridgo-api `docs/VOUCHERS_API.md#launch-promotions`):
   * the Founding 30 or a Friend Pass. Absent on every other voucher.
   */
  promotionKind?: "founding" | "friend_pass" | (string & {});
  /** True when it comes off the whole order — printing and delivery — not only GRIDGO's charges. */
  coversOrderTotal?: boolean;
  /** When GRIDGO raised a Friend Pass to the Founding amount; null otherwise. */
  upgradedAt?: string | null;
};

export type FixedVoucher = VoucherBase & { kind?: never; valueMinor: number };
/** A delivery reward has no face value. Only the cart quote supplies its savings. */
export type Voucher = FixedVoucher | (VoucherBase & { kind: "delivery_reward"; valueMinor?: never });

/** The voucher as an order or invoice snapshotted it. */
export type VoucherLine = {
  id: string;
  campaignId?: string;
  label?: string;
  fundedBy?: string;
  amountMinor: number;
  /** A launch voucher's line covers the whole order. */
  coversOrderTotal?: boolean;
};

export type VoucherTab = "available" | "used" | "expired" | "all";

export type VoucherList = { serverTime: string; vouchers: Voucher[] };

/** `GET /me/vouchers?tab=` — Expired also carries void items. */
export async function listVouchers(tab: VoucherTab = "all"): Promise<VoucherList> {
  return request<VoucherList>(`/me/vouchers?tab=${encodeURIComponent(tab)}`);
}

/**
 * `POST /me/vouchers/code` — claims a shared code. Idempotent: a code already
 * claimed answers with the same wallet item and `issued: false`.
 */
export async function addVoucherCode(code: string): Promise<{ voucher: Voucher; issued: boolean }> {
  return request(`/me/vouchers/code`, { method: "POST", body: JSON.stringify({ code }) });
}

export function chooseCartPerk(cartId: string, membershipId: string | null): Promise<{ cart: Cart }> {
  return request(`/me/carts/${encodeURIComponent(cartId)}/member-perk`, membershipId === null
    ? { method: "DELETE" }
    : { method: "PUT", body: JSON.stringify({ membershipId }) });
}

export type CartVoucherResult = { cart: Cart; serverTime: string };

/** `GET /me/carts/:id/voucher` — the quote with GRIDGO's automatic pick. Holds nothing. */
export async function getCartVoucher(cartId: string, options?: Pick<RequestOptions, "fresh">): Promise<CartVoucherResult> {
  return request(`/me/carts/${encodeURIComponent(cartId)}/voucher`, {}, options);
}

/** `POST /me/carts/:id/voucher` — applies a wallet voucher or a code, and holds it for 30 minutes. */
export async function applyCartVoucher(
  cartId: string,
  input: { voucherId: string } | { code: string },
): Promise<CartVoucherResult> {
  return request(`/me/carts/${encodeURIComponent(cartId)}/voucher`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** `DELETE /me/carts/:id/voucher` — takes it off and stops GRIDGO picking it again for this basket. */
export async function removeCartVoucher(cartId: string): Promise<CartVoucherResult> {
  return request(`/me/carts/${encodeURIComponent(cartId)}/voucher`, { method: "DELETE" });
}

// ---------------------------------------------------------------------------
// Launch promotions — gridgo-api `docs/VOUCHERS_API.md#launch-promotions`
// ---------------------------------------------------------------------------

export type PromotionInviteStatus =
  | "invited"
  | "claimed"
  | "used"
  | "expired"
  | "void"
  | "skipped_already_founder"
  | (string & {});

/** One Friend Pass invitation, as its Founder or the invited friend reads it. */
export type PromotionInvite = {
  id: string;
  founder: { id: string; name?: string | null; email?: string | null };
  email: string;
  friendEmail?: string;
  clientId: string | null;
  status: PromotionInviteStatus;
  /**
   * Why a still-`invited` pass has not reached anyone. `no_client_account` is
   * the usual wait; `account_already_attributed` means that friend's account
   * already took another Founder's invite, so this one never will.
   */
  unmatchedReason?: string | null;
  createdAt: string;
  claimedAt: string | null;
  valueMinor: number | null;
  upgradedAt: string | null;
};

/** A Friend Pass waiting for this client to claim it. */
export type PromotionOffer = PromotionInvite & { amountMinor: number; endsAt: string };

/** `GET /me/promotions`, and the answer to every promotion mutation. */
export type Promotions = {
  serverTime: string;
  /** Today's amounts for the survey, mission and invite rewards, before one is issued. */
  rewards?: { surveyMinor?: number; missionMinor?: number; inviteMinor?: number };
  founding: {
    claimable: boolean;
    amountMinor: number;
    slotsLeft: number;
    endsAt: string;
    voucher: FixedVoucher | null;
  };
  friendPass: {
    canInvite: boolean;
    invite: PromotionInvite | null;
    invites?: PromotionInvite[];
    offer: PromotionOffer | null;
    voucher: FixedVoucher | null;
  };
};

export async function getPromotions(): Promise<Promotions> {
  return request<Promotions>(`/me/promotions`);
}

/** `POST /me/promotions/founding/claim` — takes one Founding slot at today's amount. */
export async function claimFoundingVoucher(): Promise<Promotions> {
  return request<Promotions>(`/me/promotions/founding/claim`, { method: "POST", body: "{}" });
}

/** `POST /me/promotions/friend-pass/claim` — claims the Friend Pass waiting for this client. */
export async function claimFriendPass(): Promise<Promotions> {
  return request<Promotions>(`/me/promotions/friend-pass/claim`, { method: "POST", body: "{}" });
}

/** `POST /me/promotions/friend-pass/invite` — a Founder names one friend by email. */
export async function inviteFriendPass(email: string): Promise<Promotions> {
  return request<Promotions>(`/me/promotions/friend-pass/invite`, {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

// ---------------------------------------------------------------------------
// Post-order survey — see docs/SURVEY_API.md in gridgo-api (report 81CA4493)
// ---------------------------------------------------------------------------

export type SurveyFulfillmentKind = "delivery" | "pickup";
export type SurveyStatus = "open" | "expired" | "submitted" | (string & {});

/** The allowlisted codes GRIDGO accepts. Labels are the app's (`lib/survey.ts`). */
export type SurveyOptions = {
  fulfillmentTags: Record<SurveyFulfillmentKind, string[]>;
  easeTags: string[];
  priceFeeling: string[];
  /** The pricing questions (gridgo-api `docs/PRICING_FEEDBACK_API.md`). Absent from an older API. */
  directShopComparison?: string[];
  priceWorthTags?: string[];
  orderAgainAtPrice?: string[];
};

export type SurveyAnswers = {
  fulfillmentStars: number;
  fulfillmentTags: string[];
  easeStars: number;
  easeTags: string[];
  /** 1–5: very cheap, cheap, fair, expensive, very expensive. */
  priceFeeling: number;
  expectedPriceMinor: number | null;
  /** The three optional pricing questions. Never counted towards the voucher. */
  directShopComparison: string | null;
  /** Choose any; `not_worth_it` is only ever sent alone. */
  priceWorthTags: string[];
  orderAgainAtPrice: string | null;
  qualityStars: number | null;
  recommendScore: number | null;
  improvementNote: string | null;
};

export type OrderSurvey = {
  orderId: string;
  status: SurveyStatus;
  fulfillmentKind: SurveyFulfillmentKind;
  openedAt: string;
  expiresAt: string;
  dismissedAt: string | null;
  submittedAt: string | null;
  answers: SurveyAnswers | null;
  needsFollowUp: boolean;
  rewardStatus: "issued" | "cooldown" | (string & {}) | null;
  reward: FixedVoucher | null;
  /** A preview, not a reservation: another order's survey can use it first. */
  rewardEligible: boolean;
  nextRewardAt: string | null;
  /** Only for a low star score while the issue window is open; re-read every time. */
  reportProblem: { label: string; path: string; method: string } | null;
  /**
   * Which reward this survey belongs to (gridgo-api VOUCHERS_API.md). For
   * `founding_tester` the voucher is the one for all five steps, and `reward`
   * is that wallet item once issued. Absent from an older API: the survey programme.
   */
  rewardProgram?: "founding_tester" | "survey" | (string & {}) | null;
};

export type OrderSurveyRead = { serverTime: string; options?: SurveyOptions; survey: OrderSurvey | null };

/** `GET /orders/:id/survey` — null when the order has no survey. */
export async function getOrderSurvey(orderId: string): Promise<OrderSurveyRead> {
  return request(`/orders/${encodeURIComponent(orderId)}/survey`);
}

/** `GET /me/surveys` — every survey open to the client now, dismissed ones included. */
export async function listOpenSurveys(): Promise<{ serverTime: string; options?: SurveyOptions; surveys: OrderSurvey[] }> {
  return request("/me/surveys");
}

/** `POST /orders/:id/survey/dismiss` — hides the automatic prompt; idempotent, answers stay possible. */
export async function dismissOrderSurvey(orderId: string): Promise<OrderSurveyRead> {
  return request(`/orders/${encodeURIComponent(orderId)}/survey/dismiss`, { method: "POST" });
}

/** `POST /orders/:id/survey` — the one final submission. A replay returns the original. */
export async function submitOrderSurvey(orderId: string, answers: SurveyAnswers): Promise<OrderSurveyRead> {
  return request(`/orders/${encodeURIComponent(orderId)}/survey`, {
    method: "POST",
    body: JSON.stringify(answers),
  });
}

// ---------------------------------------------------------------------------
// Sharing a delivered order — see docs/SHARING_AND_REMINDERS_API.md in gridgo-api
// ---------------------------------------------------------------------------

export type ShareCardPresentation = "after_survey" | "order_repeat";
export type ShareCardAction = "shown" | "maybe_later" | "close";
export type ShareTapAction = "share" | "send_to_friend";

export type OrderShare = {
  orderId: string;
  /** A delivered order, or one whose survey was sent. */
  available: boolean;
  /** The first word of the client's saved name; may be empty. */
  firstName: string;
  /** The label was awarded, not merely in reach. */
  foundingTester: boolean;
  /** Null before `prepare`. */
  inviteCode: string | null;
  /** Null until Operations sets the sign-up form: then the code goes alone. */
  inviteLink: string | null;
  card: {
    firstShownAt: string | null;
    dismissedAt: string | null;
    repeatShownAt: string | null;
    closedAt: string | null;
    showAfterSurvey: boolean;
    showFromOrder: boolean;
  };
};

export type OrderShareRead = { serverTime: string; share: OrderShare };

/** `GET /orders/:id/share` — the share data as it stands; never writes. */
export async function getOrderShare(orderId: string): Promise<OrderShareRead> {
  return request(`/orders/${encodeURIComponent(orderId)}/share`);
}

/** `POST /orders/:id/share/prepare` — makes sure the invite code exists; idempotent. */
export async function prepareOrderShare(orderId: string): Promise<OrderShareRead> {
  return request(`/orders/${encodeURIComponent(orderId)}/share/prepare`, { method: "POST", body: "{}" });
}

/** `POST /orders/:id/share/card` — the share card was shown, put off, or closed. */
export async function recordShareCard(
  orderId: string,
  presentation: ShareCardPresentation,
  action: ShareCardAction,
): Promise<OrderShareRead> {
  return request(`/orders/${encodeURIComponent(orderId)}/share/card`, {
    method: "POST",
    body: JSON.stringify({ presentation, action }),
  });
}

/**
 * `POST /orders/:id/share/taps` — one tap on Share or Send to a friend. A retry
 * reuses the tap's `eventId` and counts once. Never a reward.
 */
export async function recordShareTap(
  orderId: string,
  eventId: string,
  action: ShareTapAction,
): Promise<OrderShareRead & { eventId: string; recorded: boolean; replay: boolean }> {
  return request(`/orders/${encodeURIComponent(orderId)}/share/taps`, {
    method: "POST",
    body: JSON.stringify({ eventId, action }),
  });
}

// ---------------------------------------------------------------------------
// Checkout exit question — see docs/PRICING_FEEDBACK_API.md in gridgo-api
// ---------------------------------------------------------------------------

/**
 * `POST /me/carts/:id/checkout-visit` — tells GRIDGO checkout was reached.
 * Callers fire and forget: it never blocks or changes checkout.
 */
export async function recordCheckoutVisit(cartId: string): Promise<void> {
  await request(`/me/carts/${encodeURIComponent(cartId)}/checkout-visit`, { method: "POST" });
}

export type CheckoutExitOption = { code: string; label: string };

export type CheckoutExitPrompt = {
  id: string;
  question: string;
  status: "unanswered" | "answered" | "skipped" | (string & {});
  reachedAt: string;
  askedAt: string;
  answeredAt: string | null;
  skippedAt: string | null;
  reason: string | null;
  otherText: string | null;
};

export type CheckoutExitPromptRead = {
  serverTime: string;
  question?: string;
  options?: CheckoutExitOption[];
  /** Null when nothing is due. A prompt returned here is never returned again. */
  prompt: CheckoutExitPrompt | null;
  nextEligibleAt?: string | null;
};

/** `POST /me/checkout-exit-feedback/prompt` — claims the question when it is due. */
export async function claimCheckoutExitPrompt(): Promise<CheckoutExitPromptRead> {
  return request("/me/checkout-exit-feedback/prompt", { method: "POST" });
}

export type CheckoutExitAnswer = { reason: string; otherText?: string } | { skip: true };

/** `POST /me/checkout-exit-feedback/:id` — the first answer or skip is final. */
export async function answerCheckoutExitPrompt(
  promptId: string,
  answer: CheckoutExitAnswer,
): Promise<{ serverTime: string; prompt: CheckoutExitPrompt }> {
  return request(`/me/checkout-exit-feedback/${encodeURIComponent(promptId)}`, {
    method: "POST",
    body: JSON.stringify(answer),
  });
}

// ---------------------------------------------------------------------------
// Approval proof — see docs/APPROVAL_PROOF_API.md in gridgo-api
// ---------------------------------------------------------------------------

/** `one_tap` is "I approve this order"; `drawn` is a handwritten signature. */
export type ApprovalMethod = "one_tap" | "drawn";

/** What an order was told to collect, snapshotted when it was placed. */
export type ApprovalRequirement = {
  version: number;
  required: boolean;
  method: ApprovalMethod;
};

export type ApprovalDevice = { id: string; platform: string; appVersion: string };

/** Sent with checkout, or with the sample decision. */
export type ApprovalBody = {
  accepted: true;
  method: ApprovalMethod;
  signatureFileId?: string;
  samplePhotoFileId?: string;
  expectedCartVersion?: number;
  expectedSnapshotSha256?: string;
  device: ApprovalDevice;
};

/** One item as it was approved. Fields an older order never had stay absent. */
export type ApprovalSnapshotItem = {
  id?: string;
  itemNameSnapshot?: string;
  descriptionSnapshot?: string;
  quantity?: number;
  quantityMode?: QuantityMode | null;
  measurement?: ProductionItem["measurement"];
  documentPages?: DocumentPages | null;
  structuredSpecSnapshot?: Record<string, unknown>;
  artworkFileId?: string | null;
  artworkAttachments?: ArtworkAttachment[];
  artworkLinks?: ArtworkLink[];
  mockupFileId?: string | null;
  printLayout?: PrintLayoutCode | null;
  colorTargets?: ColorTarget[];
  coverSpine?: CoverSpineRecord | null;
  specialInstructions?: string;
  artworkGuidance?: ArtworkGuidance | null;
  options?: { groupNameSnapshot?: string; optionLabelSnapshot?: string; groupKindSnapshot?: string }[];
  colourPricing?: { pages?: { pageNumber?: number; page?: number; tier?: string }[] } & Record<string, unknown>;
};

export type ApprovalSnapshotFile = {
  fileId: string;
  contentSha256?: string;
  originalFilename?: string;
  detectedContentType?: string;
  size?: number;
};

/** The frozen specification a record holds. Never rebuilt from live data. */
export type ApprovalSnapshot = {
  orderId?: string;
  basketId?: string | null;
  quoteVersion?: number | null;
  sampleRoundAt?: string | null;
  items?: ApprovalSnapshotItem[];
  quoteLines?: {
    productId?: string;
    label?: string;
    quantity?: number;
    size?: string;
    material?: string;
    finish?: string;
    specialInstructions?: string;
  }[];
  specification?: {
    title?: string;
    quantity?: number;
    size?: string;
    material?: string;
    finish?: string;
    specialInstructions?: string;
    artworkLinks?: ArtworkLink[];
    artworkGuidance?: ArtworkGuidance | null;
  };
  artwork?: ApprovalSnapshotFile[];
};

export type ApprovalProofRecord = {
  id: string;
  version: number;
  phase: "checkout" | "sample" | (string & {});
  /** `legacy_unrecorded` means no approval was collected — never "approved". */
  status: "approved" | "legacy_unrecorded" | (string & {});
  method: ApprovalMethod | null;
  at: string;
  account?: { id?: string; name?: string; email?: string; accountType?: string } | null;
  device?: ApprovalDevice | null;
  userAgent?: string;
  statement: string | null;
  signatureFileId: string | null;
  samplePhotoFileId: string | null;
  sampleRoundAt?: string | null;
  evidence?: { fileId: string; purpose: string; contentSha256?: string; detectedContentType?: string; size?: number }[];
  snapshot: ApprovalSnapshot;
  snapshotSha256: string;
};

/** What an ordinary order read carries: the requirement and one line per record. */
export type OrderApprovalProof = {
  requirement: ApprovalRequirement | null;
  records: Pick<ApprovalProofRecord, "id" | "phase" | "status" | "method" | "at" | "snapshotSha256">[];
  readUrl?: string;
  downloadUrl?: string;
};

export type ApprovalProofRead = {
  requirement: ApprovalRequirement | null;
  approvalProofs: ApprovalProofRecord[];
  /** The current candidate for a new approval — not evidence of one. */
  review: { snapshot: ApprovalSnapshot; snapshotSha256: string };
};

/** `GET /orders/:id/approval-proof` — every record, and the current review. */
export async function getApprovalProof(orderId: string): Promise<ApprovalProofRead> {
  const result = await request<Partial<ApprovalProofRead>>(
    `/orders/${encodeURIComponent(orderId)}/approval-proof`,
  );
  return {
    requirement: result.requirement ?? null,
    approvalProofs: Array.isArray(result.approvalProofs) ? result.approvalProofs : [],
    review: result.review ?? { snapshot: {}, snapshotSha256: "" },
  };
}

/** The signed-in request for the approval record PDF, for `lib/fileSave.ts`. */
export async function approvalProofDownloadRequest(
  orderId: string,
): Promise<{ url: string; headers: Record<string, string> }> {
  const token = await getAuthToken();
  const headers: Record<string, string> = { ...clientHeaders, Accept: "application/pdf" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    headers["X-GRIDGO-Role"] = "client";
  }
  return {
    url: `${getApiBase()}/orders/${encodeURIComponent(orderId)}/approval-proof/download`,
    headers,
  };
}

// ---------------------------------------------------------------------------
// Acknowledgement receipts — gridgo-api docs/ACKNOWLEDGEMENT_RECEIPTS_API.md
// ---------------------------------------------------------------------------

/** One checkout line, frozen at issue. `unitPriceMinor: null` means none was recorded. */
export type AcknowledgementReceiptLine = {
  id: string;
  description: string;
  quantity: number;
  unitPriceMinor: number | null;
  subtotalMinor: number;
};

/** A nonzero checkout installment as GRIDGO recorded it. */
export type AcknowledgementReceiptPayment = {
  code: string;
  /** `digital`, `cash` or `unknown`; kept open so a new value cannot crash a read. */
  type: string;
  method: string | null;
  reference: string | null;
  amountMinor: number;
  amountReceivedMinor: number | null;
  changeMinor: number | null;
};

/**
 * The delivery acknowledgement receipt: an immutable snapshot of the original
 * checkout, numbered in one running AR series. Never an official receipt.
 */
export type AcknowledgementReceipt = {
  version: number;
  orderId: string;
  orderNumber: string;
  arNumber: string;
  issuedAt: string;
  issuedTo: string;
  currency: string;
  lines: AcknowledgementReceiptLine[];
  deliveryFeeMinor: number;
  organizationDiscountMinor: number;
  voucherDiscountMinor: number;
  memberPerkMinor?: number | null;
  memberPerkLabel?: string | null;
  /** Signed; returned even when zero. */
  roundingAdjustmentMinor: number;
  grandTotalMinor: number;
  payments: AcknowledgementReceiptPayment[];
  note: string;
  /**
   * Who signed it on the rider's phone, from the response beside the receipt.
   * Null until then, and for a delivery signed on paper. Never part of the
   * frozen receipt.
   */
  signature?: AcknowledgementSignature | null;
};

/** The digital signature's record: the signer's name and when they signed. */
export type AcknowledgementSignature = { signerName: string; signedAt: string };

function acknowledgementSignature(value: unknown): AcknowledgementSignature | null {
  if (!value || typeof value !== "object") return null;
  const { signerName, signedAt } = value as Record<string, unknown>;
  if (typeof signerName !== "string" || !signerName.trim() || typeof signedAt !== "string") return null;
  return { signerName: signerName.trim(), signedAt };
}

/**
 * `GET /orders/:id/acknowledgement-receipt`. Null when GRIDGO has not issued
 * one (`acknowledgement_receipt_not_found`) — pick-up work, an order not yet
 * at the door, or one delivered before receipts existed. Every other refusal
 * throws, so a failed read is never mistaken for "no receipt".
 */
export async function getAcknowledgementReceipt(orderId: string): Promise<AcknowledgementReceipt | null> {
  try {
    const result = await request<{ receipt: AcknowledgementReceipt; signature?: unknown }>(
      `/orders/${encodeURIComponent(orderId)}/acknowledgement-receipt`,
    );
    return { ...result.receipt, signature: acknowledgementSignature(result.signature) };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404 && error.message === "acknowledgement_receipt_not_found") {
      return null;
    }
    throw error;
  }
}

/** The signed-in request for the receipt PDF, for `lib/fileSave.ts`. */
export async function acknowledgementReceiptDownloadRequest(
  orderId: string,
): Promise<{ url: string; headers: Record<string, string> }> {
  const token = await getAuthToken();
  const headers: Record<string, string> = { ...clientHeaders, Accept: "application/pdf" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    headers["X-GRIDGO-Role"] = "client";
  }
  return {
    url: `${getApiBase()}/orders/${encodeURIComponent(orderId)}/acknowledgement-receipt/download`,
    headers,
  };
}

// ---------------------------------------------------------------------------
// Files — see docs/STORAGE_API.md in gridgo-api for the authoritative contract
// ---------------------------------------------------------------------------

export type UploadAsset = {
  /** Local file URI from the picker. Never read into memory. */
  uri: string;
  name: string;
  /** Picker MIME. iOS often reports a generic type; the server decides. */
  mimeType?: string | null;
  /** Browser `File` from the web picker. Required for `FormData` on web. */
  file?: Blob;
};

export type UploadHandle = {
  /**
   * Resolves only when the server returns a ready file record: `201` for a new
   * upload, or `200` replaying the one an earlier try with the same
   * idempotency key already stored.
   */
  done: Promise<StoredFile>;
  /** Abandon the transfer (client left the screen, or chose another file). */
  cancel: () => void;
};

/** Transport options for one `POST /files` (see `lib/upload/`). */
export type UploadOptions = {
  /**
   * Sent as `Idempotency-Key`. A retry of the same file sends the same key, so
   * a GRIDGO that replays keys answers with the file it already stored. One
   * without replay ignores the header and stores the bytes again, which is
   * harmless: the screen only ever holds the newest id.
   */
  idempotencyKey?: string;
  /** No progress event for this long while bytes are still going: `upload_stalled`. */
  stallMs?: number;
  /**
   * How long the bytes may take to leave: `upload_timeout`. Without
   * `checkMs` it is the whole request's budget, answer included.
   */
  totalMs?: number;
  /**
   * Once every byte is out, how long GRIDGO may take to store and check the
   * file before the app stops waiting: `upload_unconfirmed`. Its own clock,
   * because time spent checking is not a slow line.
   */
  checkMs?: number;
};

/**
 * The network in front of GRIDGO, not GRIDGO, refused the request for its size:
 * a `413` with no JSON from the API (gridgo-api#520).
 */
export const UPLOAD_PROXY_TOO_LARGE = "upload_proxy_too_large";

/** `Retry-After` in seconds, or null when absent or unreadable. */
function retryAfterSeconds(value: string | null | undefined): number | null {
  const seconds = Number(value);
  return value != null && value !== "" && Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/**
 * What one `POST /files` answer means, before the caller decides what to do.
 *
 * - `201`, or a `200` replay of the same idempotency key, with a file id is
 *   the stored file. Either without an id is never success.
 * - A `413` with GRIDGO's JSON keeps `maxBytes`; one without it came from the
 *   network in front of GRIDGO and is named as that.
 * - A `524` is the network giving up while GRIDGO was still checking: every
 *   byte arrived and the file may be stored, so it is unconfirmed, not failed.
 * - `409 upload_in_progress` carries its `Retry-After`.
 */
export function readUploadReply(
  status: number,
  data: unknown,
  retryAfter?: string | null,
): { file: StoredFile } | { error: ApiError } {
  if (status === 201 || status === 200) {
    const file = (data as { file?: StoredFile } | null)?.file;
    if (file?.fileId) return { file };
    return { error: new ApiError(status, { error: "file_metadata_invalid" }) };
  }
  const body = data && typeof data === "object" ? (data as { error?: unknown }) : null;
  const code = typeof body?.error === "string" ? body.error : null;
  if (status === 413 && !code) return { error: new ApiError(413, { error: UPLOAD_PROXY_TOO_LARGE }) };
  if (status === 524) return { error: new ApiError(524, { error: "upload_unconfirmed" }) };
  if (status === 409 && code === "upload_in_progress") {
    return { error: new ApiError(409, { ...body, retryAfterSeconds: retryAfterSeconds(retryAfter) }) };
  }
  return { error: new ApiError(status, data) };
}

async function uploadFilePart(asset: UploadAsset): Promise<Blob> {
  if (asset.file) return asset.file;
  if (Platform.OS === "web") {
    const response = await fetch(asset.uri);
    const blob = await response.blob();
    return new File([blob], asset.name, {
      type: asset.mimeType || blob.type || "application/octet-stream",
    });
  }
  // React Native's FormData takes this shape for a file part and streams it.
  return {
    uri: asset.uri,
    name: asset.name,
    type: asset.mimeType || "application/octet-stream",
  } as unknown as Blob;
}

/**
 * Stream one file to `POST /files`.
 *
 * XMLHttpRequest rather than fetch for two reasons: it reports upload
 * progress, and React Native's implementation streams the multipart file part
 * straight from the URI. Reading a 100 MB artwork into a JS string or base64
 * would put a mid-range Android device out of memory.
 *
 * `onProgress` reaching 1 means the bytes left the phone — not that the file
 * is stored. Only the resolved {@link StoredFile} proves that.
 */
export function uploadFile(
  asset: UploadAsset,
  purpose: string,
  onProgress?: (fraction: number | null) => void,
  options: UploadOptions = {},
): UploadHandle {
  const owner = liveGeneration();
  noteChangeSent();
  let xhr = new XMLHttpRequest();
  let cancelled = false;

  const transfer = (request: XMLHttpRequest, auth: ResolvedToken, filePart: Blob) =>
    new Promise<{ status: number; data: unknown; retryAfter: string | null }>((resolve, reject) => {
      const form = new FormData();
      form.append("purpose", purpose);
      form.append("file", filePart);

      request.open("POST", `${getApiBase()}/files`);
      request.responseType = "text";
      request.setRequestHeader("Accept", "application/json");
      if (auth.token) request.setRequestHeader("Authorization", `Bearer ${auth.token}`);
      if (clientHeaders["X-GRIDGO-App"]) request.setRequestHeader("X-GRIDGO-App", clientHeaders["X-GRIDGO-App"]);
      request.setRequestHeader("X-GRIDGO-Role", "client");
      if (options.idempotencyKey) request.setRequestHeader("Idempotency-Key", options.idempotencyKey);
      // Content-Type is left unset on purpose: the platform supplies the
      // multipart boundary, and overriding it corrupts the request body.

      // Three clocks, because a dead line, a slow line and a slow answer are
      // different things. The stall clock runs only while bytes are still
      // going (armed by the first progress event, stopped once everything is
      // sent: GRIDGO checking a file is not a stall). The total clock is the
      // transfer's budget. The check clock starts when the last byte leaves
      // and ends the wait for GRIDGO's answer.
      let ended: "stalled" | "timeout" | "unconfirmed" | null = null;
      // Every byte went out: a dropped line after this is GRIDGO's answer
      // going missing, not a file that never arrived.
      let sentAll = false;
      let stallTimer: ReturnType<typeof setTimeout> | null = null;
      const stopStall = () => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = null;
      };
      const armStall = () => {
        stopStall();
        if (!options.stallMs) return;
        stallTimer = setTimeout(() => {
          ended = "stalled";
          request.abort();
        }, options.stallMs);
      };
      let totalTimer: ReturnType<typeof setTimeout> | null = options.totalMs
        ? setTimeout(() => {
            ended = "timeout";
            stopStall();
            request.abort();
          }, options.totalMs)
        : null;
      let checkTimer: ReturnType<typeof setTimeout> | null = null;
      const startCheck = () => {
        if (!options.checkMs || checkTimer) return;
        if (totalTimer) clearTimeout(totalTimer);
        totalTimer = null;
        checkTimer = setTimeout(() => {
          ended = "unconfirmed";
          request.abort();
        }, options.checkMs);
      };
      const settle = () => {
        stopStall();
        if (totalTimer) clearTimeout(totalTimer);
        if (checkTimer) clearTimeout(checkTimer);
      };

      if (request.upload) {
        request.upload.onprogress = (event: ProgressEvent) => {
          const fraction =
            event.lengthComputable && event.total > 0 ? event.loaded / event.total : null;
          if (fraction != null && fraction >= 1) {
            sentAll = true;
            stopStall();
            startCheck();
          } else armStall();
          if (owner !== liveGeneration() || !onProgress) return;
          onProgress(fraction);
        };
      }

      request.onload = () => {
        settle();
        try {
          assertLiveGeneration(owner);
        } catch (error) {
          reject(error);
          return;
        }
        let data: unknown = null;
        const text = typeof request.response === "string" ? request.response : "";
        if (text) {
          try {
            data = JSON.parse(text);
          } catch {
            data = text;
          }
        }
        let retryAfter: string | null = null;
        try {
          retryAfter = request.getResponseHeader?.("Retry-After") ?? null;
        } catch {
          retryAfter = null;
        }
        resolve({ status: request.status, data, retryAfter });
      };

      request.onerror = () => {
        settle();
        reject(sentAll ? new ApiError(0, { error: "upload_unconfirmed" }) : new ConnectionError("upload: network error"));
      };
      request.ontimeout = () => {
        settle();
        reject(new ApiError(0, { error: "upload_timeout" }));
      };
      request.onabort = () => {
        settle();
        reject(
          new ApiError(0, {
            error:
              ended === "stalled"
                ? "upload_stalled"
                : ended === "timeout"
                  ? "upload_timeout"
                  : ended === "unconfirmed"
                    ? "upload_unconfirmed"
                    : "upload_cancelled",
          }),
        );
      };

      request.send(form);
    });

  const done = (async () => {
    let auth = await resolveToken();
    assertLiveGeneration(owner);
    const filePart = await uploadFilePart(asset);
    if (cancelled) throw new ApiError(0, { error: "upload_cancelled" });
    let reply = await transfer(xhr, auth, filePart);
    // Same rule as `request()`: a 401 on the identity provider's cached token
    // buys one freshly minted token and one more try. A file picker sends the
    // app to the background, and the cached token can be past its minute by
    // the time the file comes back; refusing that one used to empty the
    // signed-in area (#338).
    if (reply.status === 401 && auth.source === "provider") {
      auth = await resolveToken(true);
      assertLiveGeneration(owner);
      if (cancelled) throw new ApiError(0, { error: "upload_cancelled" });
      xhr = new XMLHttpRequest();
      reply = await transfer(xhr, auth, filePart);
    }
    if (reply.status === 401 && auth.token) {
      if (auth.source === "legacy") setToken(null);
      notifyUnauthorized();
    }
    // An answer without an id is not success; never invent one.
    const read = readUploadReply(reply.status, reply.data, reply.retryAfter);
    if ("file" in read) return read.file;
    throw read.error;
  })();

  return {
    done,
    cancel: () => {
      cancelled = true;
      xhr.abort();
    },
  };
}

/** Bind a ready file to an order. Returns the file and the updated order. */
export async function attachFileToOrder(
  fileId: string,
  orderId: string,
  artworkRights?: ArtworkRightsBody | null,
): Promise<{ file: StoredFile; order: Order }> {
  return request(`/files/${fileId}/attach`, {
    method: "POST",
    body: JSON.stringify({
      orderId,
      ...(artworkRights
        ? { legalConsentVersion: LEGAL_CONSENT_VERSION, artworkRights }
        : {}),
    }),
  });
}

/**
 * Short-lived signed URL for reading a stored file.
 * Never persist it — it is a capability, not identity. Ask again when it expires.
 */
export async function getFileDownloadUrl(
  fileId: string,
): Promise<{ fileId: string; url: string; expiresAt: string; expiresInSeconds: number }> {
  return request(`/files/${fileId}/download-url`);
}

/**
 * Resolve the artwork's preview picture, rendering it first if GRIDGO has not
 * yet (`GET /files/:fileId/preview-url`). `path` is the file's own
 * `preview.downloadUrlPath` when it sent one.
 */
export async function getFilePreviewUrl(fileId: string, path?: string | null): Promise<ArtworkPreviewLink> {
  return request(path || `/files/${encodeURIComponent(fileId)}/preview-url`);
}

/**
 * Retry a failed preview (`POST /files/:fileId/preview`). Refused with
 * `429` inside the 30-second cooldown and `503 preview_busy` while another
 * file renders.
 */
export async function retryFilePreview(fileId: string, path?: string | null): Promise<ArtworkPreviewLink> {
  return request(path || `/files/${encodeURIComponent(fileId)}/preview`, { method: "POST", body: "{}" });
}

/**
 * One page of a prepared Express print (gridgo-api#484): resolve its
 * `downloadUrlPath` (`/files/:id/preview-url?page=N`) to a signed image, or
 * POST its `retryPath` to render it again (30-second cooldown per page).
 */
export async function getPagePreviewUrl(path: string): Promise<ArtworkPreviewLink> {
  return request(path);
}

export async function retryPagePreview(path: string): Promise<ArtworkPreviewLink> {
  return request(path, { method: "POST", body: "{}" });
}

/**
 * Tell GRIDGO the phone could not draw a signed preview: storage reads go
 * straight to MinIO, so the API never sees that failure otherwise. Codes only.
 */
export async function reportFilePreviewFailure(
  fileId: string,
  reason: "image_load_failed" | "download_failed",
): Promise<void> {
  await request(`/files/${encodeURIComponent(fileId)}/preview-failure`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function getFile(fileId: string): Promise<StoredFile> {
  const result = await request<{ file: StoredFile }>(`/files/${fileId}`);
  return result.file;
}

/**
 * Delete the client's own artwork early (gridgo-api `docs/STORAGE_API.md`,
 * `DELETE /files/:fileId`). Allowed only once every order using the file is
 * completed and nothing is open on it; refused with `409 file_retention_hold`
 * or `409 file_in_use` otherwise. The answer's `state` is `deleted`, or
 * `delete_pending` when a case opened while storage was being cleared.
 */
export async function deleteFile(fileId: string): Promise<StoredFile> {
  const result = await request<{ file: StoredFile }>(`/files/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
  });
  return result.file;
}

// ---------------------------------------------------------------------------
// My files — the client's opt-in artwork library (gridgo-api#325,
// `docs/STORAGE_API.md` "My files"). Only files the client saved are listed.
// ---------------------------------------------------------------------------

/** Bytes the client's saved files take, against the platform's per-client limit. */
export type SavedFilesUsage = { usedBytes: number; limitBytes: number };

export type SavedFile = {
  fileId: string;
  purpose: "artwork" | "mockup" | (string & {});
  originalFilename: string;
  size: number;
  detectedContentType: string;
  savedAt: string;
  preview: ArtworkFilePreview | null;
  /** A signed picture to draw: the image itself, or a PDF's ready thumbnail. Null when there is none. */
  previewUrl: string | null;
  /** A signed link to the original. Null while storage cannot be read. */
  downloadUrl: string | null;
  /** When both signed links stop working. Never persist either. */
  expiresAt: string | null;
  /** Storage could not be read for this file just now; it is still saved. */
  unavailable?: boolean;
  error?: "minio_unavailable" | "storage_object_missing" | "storage_object_mismatch" | (string & {});
};

export type SavedFilesPage = {
  files: SavedFile[];
  usage: SavedFilesUsage;
  /** The offset of the next page, or null on the last one. */
  nextOffset: number | null;
};

/** `GET /me/files` — newest save first, 50 to a page. */
export async function listSavedFiles(offset = 0): Promise<SavedFilesPage> {
  return request(`/me/files?offset=${offset}`);
}

/**
 * Save a file to My files, or take it out (`PATCH /me/files/:fileId`). Taking it
 * out keeps the file; it goes back to the 30-day rule. Saving past the limit is
 * `409 saved_files_limit_reached` with `limitBytes`, `usedBytes` and `fileSizeBytes`.
 */
export async function setFileSaved(
  fileId: string,
  saved: boolean,
): Promise<{ file: StoredFile; usage: SavedFilesUsage }> {
  return request(`/me/files/${encodeURIComponent(fileId)}`, {
    method: "PATCH",
    body: JSON.stringify({ saved }),
  });
}

/**
 * Delete a saved file for good (`DELETE /me/files/:fileId`): the original and
 * its thumbnail, not only the library choice. Refused with `409 file_in_use`
 * or `409 file_retention_hold` while an order or case still needs it.
 */
export async function deleteSavedFile(
  fileId: string,
): Promise<{ file: StoredFile; usage: SavedFilesUsage }> {
  return request(`/me/files/${encodeURIComponent(fileId)}`, { method: "DELETE" });
}

// ---------------------------------------------------------------------------
// Refunds — see docs/REFUNDS_API.md in gridgo-api (policy `available_funds_v1`)
// ---------------------------------------------------------------------------

export type RefundKind = "cancellation" | "complaint";
export type RefundProvider = "gcash" | "maya" | "bank" | "other";

/** The client's own receiving account. `revision` rises with each replacement. */
export type RefundDestination = {
  provider: string;
  accountName: string;
  qrFileId: string;
  ownershipConfirmed: boolean;
  revision: number;
};

/**
 * What Operations approved, as the client may read it. `principalMinor` is
 * the shop's share and is never drawn on its own: the client reads it with
 * `feeMinor` inside it (`refundBreakdown` in `lib/refunds.ts`).
 */
export type RefundSettlement = {
  id: string;
  principalMinor: number;
  feeMinor: number;
  deliveryMinor: number;
  totalMinor: number;
  /** `cancelled | fulfilled_with_refund`. */
  disposition: string;
  /** Operations' decision note. Written for the client to read. */
  reason: string;
  approvedAt: string;
  /** A voucher remedy with no client cash: `paid` means closed, and no transfer exists. */
  noCashSettlement?: boolean;
};

/** The transfer Operations recorded. Its screenshot is evidence, not a receipt. */
export type RefundPayment = {
  id: string;
  reference: string;
  receiptFileId: string;
  amountMinor: number;
  paidAt: string;
  evidenceLabel: string;
};

export type RefundHistoryEntry = { kind: string; reason: string; at: string };

/**
 * The exact cash a cancellation returns right now
 * (`GET /orders/:id/cancellation-quote`, gridgo-api
 * `docs/REFUNDS_AND_FAULT_API.md`). `refund` has the shape of a settlement's
 * amounts, and is drawn the same way: the fee inside Printing, never alone.
 * The token is opaque and stands for the order's facts as quoted; confirming
 * with it after they change is refused as `409 cancellation_quote_stale`.
 */
export type CancellationQuote = {
  policyVersion: string;
  quoteToken: string;
  beforeProduction: boolean;
  refund: RefundAmounts;
};

export type RefundAmounts = Pick<RefundSettlement, "principalMinor" | "feeMinor" | "deliveryMinor" | "totalMinor">;

export type Refund = {
  id: string;
  orderId: string;
  /** Open string: an unknown status must never crash the screen. */
  status: string;
  version: number;
  policyVersion: string;
  kind: string;
  reason: string;
  evidenceFileIds: string[];
  /** A voucher-paid order with no client cash: settled without a receiving QR or a transfer. */
  noCashSettlementEligible?: boolean;
  destination: RefundDestination | null;
  beforeProduction: boolean;
  late: boolean;
  filingDeadlineAt: string | null;
  createdAt: string;
  updatedAt: string;
  history: RefundHistoryEntry[];
  settlement: RefundSettlement | null;
  payment: RefundPayment | null;
  /** The quote the client confirmed. Absent on a request filed without one. */
  cancellationQuote?: CancellationQuote | null;
};

export type RefundDestinationInput = {
  qrFileId: string;
  provider: RefundProvider;
  accountName: string;
  ownershipConfirmed: true;
};

export type RefundRequestInput = {
  kind: RefundKind;
  reason: string;
  evidenceFileIds: string[];
  destination: RefundDestinationInput;
  /** Only on a cancellation, and only the token of the quote the client just confirmed. */
  cancellationQuoteToken?: string;
};

/**
 * What cancelling returns now. Refused with the contract's codes when there
 * is no automatic quote (`cancellationQuoteRefusal` in `lib/refunds.ts`).
 * Reserves nothing and changes nothing.
 */
export async function getCancellationQuote(orderId: string): Promise<CancellationQuote> {
  const result = await request<{ quote: CancellationQuote }>(
    `/orders/${encodeURIComponent(orderId)}/cancellation-quote`,
  );
  return result.quote;
}

/** Every refund on one order, oldest first as the API keeps them. */
export async function listOrderRefunds(orderId: string): Promise<Refund[]> {
  const result = await request<{ refunds: Refund[] }>(
    `/orders/${encodeURIComponent(orderId)}/refund-requests`,
  );
  return result.refunds;
}

export async function getRefund(refundId: string): Promise<Refund> {
  const result = await request<{ refund: Refund }>(`/refund-requests/${encodeURIComponent(refundId)}`);
  return result.refund;
}

/**
 * File a refund request. The idempotency key belongs to this exact body: a
 * retry after a lost answer sends the same key and gets the saved result
 * rather than a second request.
 */
export async function requestRefund(
  orderId: string,
  input: RefundRequestInput,
  idempotencyKey: string,
): Promise<Refund> {
  const result = await request<{ refund: Refund }>(
    `/orders/${encodeURIComponent(orderId)}/refund-requests`,
    {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(input),
    },
  );
  return result.refund;
}

/** Replace the receiving QR. Operations checks the new one before paying. */
export async function replaceRefundDestination(
  refundId: string,
  input: RefundDestinationInput & { expectedVersion: number },
  idempotencyKey: string,
): Promise<Refund> {
  const result = await request<{ refund: Refund }>(
    `/refund-requests/${encodeURIComponent(refundId)}/destination`,
    {
      method: "PATCH",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(input),
    },
  );
  return result.refund;
}

/** Withdraw a request Operations has not settled yet. */
export async function withdrawRefund(
  refundId: string,
  input: { expectedVersion: number; reason: string },
  idempotencyKey: string,
): Promise<Refund> {
  const result = await request<{ refund: Refund }>(
    `/refund-requests/${encodeURIComponent(refundId)}/withdraw`,
    {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(input),
    },
  );
  return result.refund;
}

// ---------------------------------------------------------------------------
// When the shop cannot carry on: a replacement, a new date, or a refund
// ---------------------------------------------------------------------------

/**
 * The client's view of a shop that could not take or finish an order. The
 * shop, its address and the internal dates are never sent to a client.
 * `status` is an open string: `awaiting_client | ops_review |
 * refund_requested | refunded | accepted` today.
 */
export type ShopRecovery = {
  id: string;
  status: string;
  /** `shop | gridgo | client`; absent on an API from before gridgo-api#225. */
  fault?: string;
  createdAt: string;
  refundRequestId: string | null;
  /** The best-ranked replacement. Null when no shop can take it. */
  replacement: ShopRecoveryOption | null;
  /** Up to three more anonymous matches, in rank order (gridgo-api#225). */
  alternatives?: ShopRecoveryOption[];
  /** True only when the replacement needs no extra payment. */
  canAccept: boolean;
  canPickAlternative?: boolean;
  canPayDifference?: boolean;
  canRefund: boolean;
  /** Set once the client chose to pay the rest: the change request to pay. */
  topUp?: { changeRequestId: string; amountMinor: number } | null;
};

/**
 * One shop GRIDGO offers in place of the one that could not carry on. The shop
 * itself is never named. `optionId` is sent back to pick an alternative.
 */
export type ShopRecoveryOption = {
  optionId?: string | null;
  /** The client-ready date with this shop. */
  promiseBy: string;
  /** Absent on an API from before gridgo-api#225. Read through `lib/shopRecovery.ts`. */
  pricing?: ShopMovePricing | null;
};

/**
 * The substitute-shop price rule (gridgo-api `docs/SHOP_RECOVERY_API.md`
 * #substitute-shop-price-rule). `rule` is an open string: `cheaper | same |
 * covered | above_cap`, or `not_applicable` with `ruleApplies: false` on a
 * client-caused move. The prices are the shops' own figures, so a screen draws
 * only the differences and its own fee-inclusive printing (`lib/shopRecovery.ts`).
 */
export type ShopMovePricing = {
  ruleApplies: boolean;
  rule: string;
  originalPriceMinor: number;
  newPriceMinor: number;
  differenceMinor: number;
  gridgoCoverMinor: number;
  clientPaysMinor: number;
  refundMinor: number;
};

/** One accepted move to another shop, as the owning client sees it. */
export type ShopMove = Partial<ShopMovePricing> & {
  recoveryId: string;
  at: string;
  fault?: string;
  /** `replacement | alternative` */
  choice?: string;
  /** `applied | awaiting_payment | refund_requested` */
  status: string;
  refundRequestId?: string | null;
  /** `reserved | reconciliation_required`, or null. */
  refundStatus?: string | null;
  topUpChangeRequestId?: string | null;
};

/**
 * A shop's request for a later deadline, as the client sees it. Open strings:
 * `status` is `pending | accepted | declined | expired | operations_required`,
 * `resolution` is null or `rematch_offered | no_match | operations_required |
 * rematched | refund_requested | resolved`.
 */
export type RescheduleRequest = {
  id: string;
  orderId: string;
  reason: string;
  status: string;
  requestedAt: string;
  /** The 24-hour answer window closes here. */
  expiresAt: string;
  answeredAt: string | null;
  resolution: string | null;
  refundRequestId: string | null;
  workHeld: boolean;
  originalPromiseBy: string | null;
  proposedPromiseBy: string | null;
  canRequestRefund?: boolean;
  /** Another shop for the same item, specs and price; held for 15 minutes. */
  rematch?: {
    id: string;
    promiseBy: string;
    expiresAt: string;
    sameProductAndSpecs: boolean;
    priceUnchanged: boolean;
  } | null;
};

/**
 * Take the replacement shop, or an alternative by its `optionId`. An offer
 * above GRIDGO's cover needs `acceptTopUpMinor` equal to what the client pays
 * (`409 shop_move_top_up_consent_required` otherwise). A `409
 * shop_recovery_offer_changed` carries a refreshed offer in its body and is
 * never accepted for the client.
 */
export async function acceptShopRecovery(
  orderId: string,
  recoveryId: string,
  choice: { optionId?: string; acceptTopUpMinor?: number } = {},
): Promise<ShopRecovery | null> {
  const result = await request<{ recovery: ShopRecovery | null }>(
    `/orders/${encodeURIComponent(orderId)}/shop-recovery/accept`,
    { method: "POST", body: JSON.stringify({ recoveryId, ...choice }) },
  );
  return result.recovery;
}

/** Choose a full refund instead. Opens a refund request; it moves no money. */
export async function refundShopRecovery(
  orderId: string,
  recoveryId: string,
  idempotencyKey: string,
): Promise<ShopRecovery | null> {
  const result = await request<{ recovery: ShopRecovery | null }>(
    `/orders/${encodeURIComponent(orderId)}/shop-recovery/refund`,
    {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ recoveryId }),
    },
  );
  return result.recovery;
}

/** Accept or decline the shop's proposed date. */
export async function answerReschedule(
  orderId: string,
  requestId: string,
  answer: "accept" | "decline",
): Promise<RescheduleRequest> {
  const result = await request<{ request: RescheduleRequest }>(
    `/orders/${encodeURIComponent(orderId)}/reschedule-request/answer`,
    { method: "POST", body: JSON.stringify({ requestId, answer }) },
  );
  return result.request;
}

/** Look for another shop again, or take the one on offer. */
export async function rematchReschedule(
  orderId: string,
  input: { requestId: string; action: "refresh" } | { requestId: string; action: "accept"; offerId: string },
): Promise<RescheduleRequest> {
  const result = await request<{ request: RescheduleRequest }>(
    `/orders/${encodeURIComponent(orderId)}/reschedule-request/rematch`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return result.request;
}

/** After declining the date: a full refund instead of another shop. */
export async function refundReschedule(
  orderId: string,
  requestId: string,
  idempotencyKey: string,
): Promise<RescheduleRequest> {
  const result = await request<{ request: RescheduleRequest }>(
    `/orders/${encodeURIComponent(orderId)}/reschedule-request/refund`,
    {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ requestId }),
    },
  );
  return result.request;
}

// ---------------------------------------------------------------------------
// Tracking and issues
// ---------------------------------------------------------------------------

/**
 * The rider's newest position the client may see, and GRIDGO's judgement of
 * it. `ping` is null before pick-up and after delivery; `tracking` is null on
 * an API from before gridgo-api#217.
 */
export async function getRiderTracking(
  orderId: string,
): Promise<{ ping: LocationPing | null; tracking: RiderTracking | null }> {
  const result = await request<{ ping: LocationPing | null; tracking?: RiderTracking | null }>(
    `/dispatch/${encodeURIComponent(orderId)}/location`,
  );
  return { ping: result.ping ?? null, tracking: result.tracking ?? null };
}

/** The conversation with this order's rider (`lib/deliveryChat.ts`). */
export async function getDeliveryChat(
  orderId: string,
): Promise<{ chat: DeliveryChatSummary; messages: DeliveryChatMessage[] }> {
  return request(`/orders/${encodeURIComponent(orderId)}/delivery-chat`);
}

/** `attachmentFileIds` are `delivery_chat_image` uploads; a photo may be the whole message. */
export async function sendDeliveryMessage(
  orderId: string,
  body: string,
  options?: { attachmentFileIds?: string[] },
): Promise<{ chat: DeliveryChatSummary; message: DeliveryChatMessage }> {
  return request(`/orders/${encodeURIComponent(orderId)}/delivery-chat/messages`, {
    method: "POST",
    body: JSON.stringify({
      body,
      ...(options?.attachmentFileIds?.length ? { attachmentFileIds: options.attachmentFileIds } : {}),
    }),
  });
}

/**
 * One page of the masked conversation with the print shop (`lib/shopChat.ts`),
 * oldest first. `after` is the last message already shown; reading a page
 * marks it read, and `chat.unread` is the count from before.
 */
export async function getShopChat(
  orderId: string,
  options?: { after?: string | null },
): Promise<{ chat: ShopChat; messages: ShopChatMessage[]; nextAfter: string | null }> {
  const query = options?.after ? `?after=${encodeURIComponent(options.after)}` : "";
  const result = await request<{ chat?: unknown; messages?: unknown[]; nextAfter?: unknown }>(
    `/orders/${encodeURIComponent(orderId)}/client-shop-chat${query}`,
  );
  return {
    chat: shopChatFrom(result.chat),
    messages: (result.messages ?? []).flatMap((row) => shopChatMessageFrom(row) ?? []),
    nextAfter: typeof result.nextAfter === "string" ? result.nextAfter : null,
  };
}

/** `attachmentFileIds` are `client_shop_chat_attachment` uploads; a file may be the whole message. */
export async function sendShopChatMessage(
  orderId: string,
  body: string,
  attachmentFileIds: string[] = [],
): Promise<{ chat: ShopChat; message: ShopChatMessage | null; warning: string | null }> {
  const result = await request<{ chat?: unknown; message?: unknown; warning?: unknown }>(
    `/orders/${encodeURIComponent(orderId)}/client-shop-chat/messages`,
    { method: "POST", body: JSON.stringify({ body, attachmentFileIds }) },
  );
  const chat = shopChatFrom(result.chat);
  const warning = typeof result.warning === "string" && result.warning.trim() ? result.warning.trim() : chat.warning;
  return { chat: { ...chat, warning }, message: shopChatMessageFrom(result.message), warning };
}

/**
 * An Express order's chat (`lib/expressChat.ts`): the same route, read with
 * the fields Express adds — staff names, system lines, hidden-number markers,
 * quick replies and the calling switch.
 */
export async function getExpressShopChat(
  orderId: string,
  options?: { after?: string | null },
): Promise<{ chat: ExpressChatInfo; messages: ExpressChatMessage[]; nextAfter: string | null }> {
  const query = options?.after ? `?after=${encodeURIComponent(options.after)}` : "";
  const result = await request<{ chat?: unknown; messages?: unknown[]; nextAfter?: unknown }>(
    `/orders/${encodeURIComponent(orderId)}/client-shop-chat${query}`,
  );
  return {
    chat: expressChatFrom(result.chat),
    messages: (result.messages ?? []).flatMap((row) => expressMessageFrom(row) ?? []),
    nextAfter: typeof result.nextAfter === "string" ? result.nextAfter : null,
  };
}

/** A typed message, or one of the chat's quick replies by its code. */
export async function sendExpressShopChat(
  orderId: string,
  payload: { body: string } | { quickMessage: { code: string } },
): Promise<{ chat: ExpressChatInfo; message: ExpressChatMessage | null }> {
  const result = await request<{ chat?: unknown; message?: unknown; warning?: unknown }>(
    `/orders/${encodeURIComponent(orderId)}/client-shop-chat/messages`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  const chat = expressChatFrom(result.chat);
  const warning = typeof result.warning === "string" && result.warning.trim() ? result.warning.trim() : chat.warning;
  return { chat: { ...chat, warning }, message: expressMessageFrom(result.message) };
}

/** Flags the conversation for Operations. Repeating it is harmless: the first reason stands. */
export async function reportShopChatMessage(
  orderId: string,
  messageId: string,
  reason: ShopChatReportReason,
): Promise<void> {
  await request(
    `/orders/${encodeURIComponent(orderId)}/client-shop-chat/messages/${encodeURIComponent(messageId)}/reports`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

// ---------------------------------------------------------------------------
// Voice calls with the rider (`lib/orderCalls.ts`, gridgo-api `docs/CALLS_API.md`)
// ---------------------------------------------------------------------------

function callsPath(orderId: string, callId?: string, action?: string): string {
  return `/orders/${encodeURIComponent(orderId)}/calls${callId ? `/${encodeURIComponent(callId)}` : ""}${action ? `/${action}` : ""}`;
}

function requireCall(raw: { call?: unknown }): OrderCall {
  const call = readCall(raw?.call);
  if (!call) throw new ApiError(502, { error: "invalid_call_response" });
  return call;
}

/** This phone's calls on the order, live first then newest. */
export async function listOrderCalls(orderId: string): Promise<OrderCall[]> {
  const result = await request<{ calls?: unknown }>(callsPath(orderId));
  return readCalls(result?.calls);
}

/** Start ringing the rider. `409 call_already_active` means a call is already live. */
export async function startOrderCall(orderId: string): Promise<OrderCall> {
  return requireCall(
    await request<{ call?: unknown }>(callsPath(orderId), {
      method: "POST",
      body: JSON.stringify({ pair: "delivery" }),
    }),
  );
}

export async function getOrderCall(orderId: string, callId: string): Promise<OrderCall> {
  return requireCall(await request<{ call?: unknown }>(callsPath(orderId, callId)));
}

export type OrderCallAction = "accept" | "decline" | "cancel" | "end" | "heartbeat";

export async function actOnOrderCall(
  orderId: string,
  callId: string,
  action: OrderCallAction,
): Promise<OrderCall> {
  return requireCall(
    await request<{ call?: unknown }>(callsPath(orderId, callId, action), {
      method: "POST",
      body: "{}",
    }),
  );
}

/** Fresh STUN/TURN servers for this call. Never reused for another. */
export async function getOrderCallIce(orderId: string, callId: string): Promise<CallIceConfig> {
  const result = await request<Partial<CallIceConfig>>(callsPath(orderId, callId, "ice"));
  return {
    iceServers: Array.isArray(result?.iceServers) ? result.iceServers : [],
    expiresAt: typeof result?.expiresAt === "string" ? result.expiresAt : null,
    relayAvailable: result?.relayAvailable === true,
  };
}

export type OutgoingCallSignal =
  | { clientId: string; kind: "offer" | "answer"; sdp: string }
  | { clientId: string; kind: "ice"; candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };

export async function sendOrderCallSignal(
  orderId: string,
  callId: string,
  signal: OutgoingCallSignal,
): Promise<{ id: number }> {
  return request(callsPath(orderId, callId, "signals"), {
    method: "POST",
    body: JSON.stringify(signal),
  });
}

/** The other side's signals after `after`, with the call's current state. */
export async function listOrderCallSignals(
  orderId: string,
  callId: string,
  after: number,
): Promise<{ signals: CallSignal[]; cursor: number; call: OrderCall | null }> {
  const result = await request<{ signals?: unknown; cursor?: unknown; call?: unknown }>(
    `${callsPath(orderId, callId, "signals")}?after=${after}`,
  );
  const signals = Array.isArray(result?.signals) ? (result.signals as CallSignal[]) : [];
  const cursor = typeof result?.cursor === "number" ? result.cursor : after;
  return { signals, cursor, call: readCall(result?.call) };
}

/**
 * Report a problem while the order's issue window is open. The photos are
 * `refund_evidence` uploads; GRIDGO gathers the rest of the case itself, and
 * that bundle is Operations' only — it is never sent to, or asked of, a client.
 */
export async function reportIssue(
  orderId: string,
  input: { problemType: string; description: string; photoFileIds: string[] },
): Promise<{ issue: Issue }> {
  return request(`/orders/${orderId}/issues`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * The client saying the order arrived with no problems.
 *
 * Closes the issue window now rather than on the clock: the platform marks
 * the job `completed` in the client's name and releases what it was holding
 * for the supplier. Refused with `issue_open` while a report is open.
 */
export async function confirmDelivery(orderId: string): Promise<Order> {
  const result = await request<{ order: Order }>(`/orders/${orderId}/confirm`, {
    method: "POST",
  });
  return result.order;
}

export async function listIssues(orderId?: string): Promise<Issue[]> {
  const suffix = orderId ? `?orderId=${encodeURIComponent(orderId)}` : "";
  const result = await request<{ issues: Issue[] }>(`/issues${suffix}`);
  return result.issues;
}

/** Format PHP minor units (centavos) for display. */
export function formatPhp(minor: number): string {
  return `₱${(minor / 100).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export type SupportChatPartyRole = "client" | "supplier" | "rider";
export type SupportChatSenderRole = SupportChatPartyRole | "ops_admin" | "super_admin";

export type SupportChatThread = {
  id: string;
  partyUserId: string;
  partyRole: SupportChatPartyRole;
  partyName?: string | null;
  partyEmail?: string | null;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  lastMessageSenderRole?: SupportChatSenderRole | null;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
};

export type SupportChatAttachment = {
  fileId: string;
  contentType?: string | null;
  originalFilename?: string | null;
};

export type SupportChatMessage = {
  id: string;
  threadId: string;
  senderUserId: string;
  senderRole: SupportChatSenderRole;
  senderName?: string | null;
  senderImageUrl?: string | null;
  body: string;
  attachments?: SupportChatAttachment[];
  createdAt: string;
  mine: boolean;
};

export async function getSupportChatMe(): Promise<{
  threads?: SupportChatThread[];
  thread: SupportChatThread | null;
  messages: SupportChatMessage[];
  unreadCount?: number;
}> {
  return request("/support-chat/me");
}

export async function getSupportChatThread(
  threadId: string,
  filters?: { q?: string; media?: boolean },
): Promise<{
  thread: SupportChatThread;
  messages: SupportChatMessage[];
}> {
  const params = new URLSearchParams();
  if (filters?.q?.trim()) params.set("q", filters.q.trim());
  if (filters?.media) params.set("media", "1");
  const query = params.toString();
  return request(
    `/support-chat/threads/${encodeURIComponent(threadId)}${query ? `?${query}` : ""}`,
  );
}

/** Message pages are oldest first. The thread response contains only the first 100. */
export function getMoreSupportMessages(threadId: string, after: string): Promise<{
  messages: SupportChatMessage[];
}> {
  return request(
    `/support-chat/threads/${encodeURIComponent(threadId)}/messages?after=${encodeURIComponent(after)}&limit=100`,
  );
}

export async function openSupportChatThread(): Promise<{ thread: SupportChatThread }> {
  return request("/support-chat/me/threads", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

/**
 * `newThread` starts a fresh conversation with this message rather than
 * adding to the latest one — ignored when `threadId` names a thread.
 */
export async function sendSupportChatMessage(
  body: string,
  threadId?: string,
  options?: { newThread?: boolean; attachmentFileIds?: string[] },
): Promise<{
  thread: SupportChatThread;
  message: SupportChatMessage;
}> {
  return request("/support-chat/me/messages", {
    method: "POST",
    body: JSON.stringify({
      body,
      ...(threadId ? { threadId } : options?.newThread ? { newThread: true } : {}),
      ...(options?.attachmentFileIds?.length
        ? { attachmentFileIds: options.attachmentFileIds }
        : {}),
    }),
  });
}

export async function deleteSupportChatThread(threadId: string): Promise<void> {
  await request(`/support-chat/threads/${encodeURIComponent(threadId)}`, {
    method: "DELETE",
  });
}

export async function markSupportChatRead(threadId?: string): Promise<{
  thread: SupportChatThread | null;
  unreadCount?: number;
}> {
  if (threadId) {
    return request(`/support-chat/threads/${encodeURIComponent(threadId)}/read`, {
      method: "PATCH",
      body: JSON.stringify({}),
    });
  }
  return request("/support-chat/me/read", { method: "PATCH", body: JSON.stringify({}) });
}

/* --------------------------------------------------------------------------
   Organization and business accounts (gridgo-client#160, #163–#166)

   Contracts: gridgo-api `docs/ORGANIZATION_ACCOUNTS_API.md` (applications,
   officer of record, reminders) and `docs/ORGANIZATION_MONEY_API.md`
   (discount and statements).
   -------------------------------------------------------------------------- */

/** The officer stamped on an order or invoice when it was placed. */
export type OrganizationOfficerSnapshot = {
  id: string;
  fullName: string;
  verifiedAt: string | null;
};

/** The verified officer currently responsible for the organization. */
export type OrganizationOfficer = OrganizationOfficerSnapshot & {
  startedAt?: string | null;
  endedAt?: string | null;
};

export type ClientOrganization = {
  logoFileId?: string;
  userId: string;
  name: string | null;
  school: string | null;
  email: string | null;
  /** Null while the first officer is still being verified. */
  currentOfficer: OrganizationOfficer | null;
  confirmedAt: string | null;
  nextConfirmationAt: string | null;
  /** Set while the quarterly "is this still the officer?" question is open. */
  confirmationRequestedAt: string | null;
  approvalCase: Pick<ApprovalCaseSummary, "id" | "status" | "version" | "applicationRevision"> | null;
  actions: string[];
};

/** Which checklist a business applicant follows. */
export type BusinessType = "sole_proprietor" | "partnership" | "corporation";

export type GovernmentIdType = "philid" | "ephilid" | "passport" | "drivers_license" | "umid";

/** The person behind an application: an organization's officer, a business's signatory. */
export type ApplicantPerson = {
  fullName: string;
  dateOfBirth: string;
  address: string;
  phone: string;
  governmentIdType: GovernmentIdType;
  governmentIdExpiresOn?: string;
  governmentIdHasNoExpiry?: boolean;
  originalId: true;
  detailsMatchId: true;
  /** Organizations only. */
  studentIdExpiresOn?: string;
};

export type ClientApplicationInput =
  | {
      accountType: "organization";
      businessName: string;
      businessNature: string;
      school: string;
      organizationEmail: string;
      officer: ApplicantPerson;
      documents: Record<string, string>;
      facultyAdviserContact?: string;
      expectedVersion?: number;
    }
  | {
      accountType: "business";
      businessType: BusinessType;
      businessName: string;
      businessNature: string;
      signatory: ApplicantPerson;
      documents: Record<string, string>;
      expectedVersion?: number;
    };

export type ApplicationChecklist = {
  requiredDocuments: Record<string, string[]>;
  optionalDocuments: Record<string, string[]>;
  optionalFields: string[];
  filePurpose: string;
  /** Operations asked a business applicant for the otherwise optional permit. */
  businessPermitRequired: boolean;
};

export async function getApplicationChecklist(): Promise<ApplicationChecklist> {
  return request("/me/client-application/checklist");
}

/** The applicant's details as they were sent; every field optional because an older revision may lack it. */
export type SubmittedApplicant = Partial<Omit<ApplicantPerson, "originalId" | "detailsMatchId">>;

/**
 * What the client sent last, read back while it is with Operations or was
 * sent back (gridgo-api `docs/ORGANIZATION_ACCOUNTS_API.md`, gridgo-client#187).
 * `documents` lists only files GRIDGO still holds ready to be sent again.
 */
export type SubmittedApplication = {
  accountType: "organization" | "business";
  businessType?: BusinessType;
  businessName?: string;
  businessNature?: string;
  school?: string;
  organizationEmail?: string;
  facultyAdviserContact?: string;
  /** The revision was an officer handover. */
  handover?: boolean;
  officer?: SubmittedApplicant;
  signatory?: SubmittedApplicant;
  documents?: Record<string, { fileId: string; name: string | null }>;
};

/** A document Operations asked for again, with what they said about it. */
export type SentBackDocument = { key: string; label: string; note: string | null };

export type ClientApplicationView = {
  approvalCase: { id: string; status: string; version: number; applicationRevision: number } | null;
  application: SubmittedApplication | null;
  sentBack: { reason: string | null; documents: SentBackDocument[] } | null;
};

export async function getClientApplication(): Promise<ClientApplicationView> {
  return request("/me/client-application");
}

/** Sends a six-digit code to the organization's shared sign-in email. */
export async function requestOrganizationEmailCode(
  email: string,
): Promise<{ expiresAt: string; resendAfter: string }> {
  return request("/me/organization/email-code", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function verifyOrganizationEmailCode(
  code: string,
): Promise<{ verified: true; expiresAt: string }> {
  return request("/me/organization/email-code/verify", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

/**
 * Send (or correct) an organization or business application with its whole
 * checklist. `expectedVersion` is set when a case already exists — a pending
 * or turned-down one being corrected, or an approved organization verifying
 * its first officer. The account stays as it is until Operations approves.
 */
export async function submitClientApplication(
  input: ClientApplicationInput,
  idempotencyKey: string,
): Promise<User> {
  await request("/me/business-application", {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
  return getAccount();
}

/** Null when this account has no organization record. */
export async function getOrganization(): Promise<ClientOrganization | null> {
  const result = await request<{ organization: ClientOrganization | null }>("/me/organization");
  return result.organization ?? null;
}

/**
 * Hand the account to a new officer. Needs a fresh email code first; the
 * current officer stays responsible until Operations approves the new one.
 */
export async function handoverOrganizationOfficer(
  input: { expectedVersion: number; officer: ApplicantPerson; documents: Record<string, string> },
  idempotencyKey: string,
): Promise<ClientOrganization | null> {
  const result = await request<{ organization: ClientOrganization | null }>(
    "/me/organization/officer/handover",
    {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(input),
    },
  );
  return result.organization ?? null;
}

/** "Yes, they are still the officer." */
export async function confirmOrganizationOfficer(
  officerId: string,
): Promise<ClientOrganization | null> {
  const result = await request<{ organization: ClientOrganization | null }>(
    "/me/organization/officer/confirm",
    { method: "POST", body: JSON.stringify({ officerId }) },
  );
  return result.organization ?? null;
}

export type StatementPeriod =
  | { kind: "this_month" }
  | { kind: "this_quarter" }
  | { kind: "custom"; from: string; to: string };

export type StatementRow = {
  date: string;
  closedAt: string;
  orderId: string;
  product: string;
  amountMinor: number;
  organizationDiscountMinor: number;
  invoiceNumber: string;
  /** The officer at the time of the order; a string, `{ name }` or blank. */
  officerOfRecord: string | { name?: string; fullName?: string } | null;
};

export type OrganizationStatement = {
  notice: string;
  currency: string;
  period: { from: string; to: string; timezone: string };
  orderCount: number;
  totalSpendMinor: number;
  discountEarnedMinor: number;
  orders: StatementRow[];
};

export function statementQuery(
  period: StatementPeriod,
  format: "json" | "pdf" | "csv" = "json",
): string {
  const params = new URLSearchParams();
  if (period.kind === "custom") {
    params.set("period", "custom");
    params.set("from", period.from);
    params.set("to", period.to);
  } else {
    params.set("period", period.kind);
  }
  if (format !== "json") params.set("format", format);
  return `/me/organization/statements?${params.toString()}`;
}

export async function getOrganizationStatement(
  period: StatementPeriod,
): Promise<OrganizationStatement> {
  const result = await request<{ statement: OrganizationStatement }>(statementQuery(period));
  return result.statement;
}

/**
 * What an export download needs: the absolute URL and the headers a signed-in
 * request carries. The bytes are fetched by `lib/statementExport.ts`, which
 * knows how each platform keeps a file.
 */
export async function statementExportRequest(
  period: StatementPeriod,
  format: "pdf" | "csv",
): Promise<{ url: string; headers: Record<string, string> }> {
  const token = await getAuthToken();
  const headers: Record<string, string> = {
    ...clientHeaders,
    Accept: format === "pdf" ? "application/pdf" : "text/csv",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    headers["X-GRIDGO-Role"] = "client";
  }
  return { url: `${getApiBase()}${statementQuery(period, format)}`, headers };
}

export async function answerDropoffConfirmation(orderId: string, answer: DropoffAnswer): Promise<DropoffConfirmation> {
  const result = await request<{ confirmation: DropoffConfirmation }>(
    `/orders/${encodeURIComponent(orderId)}/dropoff-confirmation`,
    { method: "POST", body: JSON.stringify(answer) },
  );
  return result.confirmation;
}

const pinPath = (orderId: string, action?: string) =>
  `/orders/${encodeURIComponent(orderId)}/delivery-pin${action ? `/${action}` : ""}`;

/** Price a new pin before saving it. Read-only: it reserves nothing. */
export async function previewDeliveryPin(orderId: string, point: DeliveryPinPoint): Promise<DeliveryPinPreview> {
  const result = await request<{ preview: DeliveryPinPreview }>(pinPath(orderId, "preview"), {
    method: "POST",
    body: JSON.stringify({ point }),
  });
  return result.preview;
}

/** Confirm presence at the pin in use, optionally with notes and a receiver. */
export async function confirmDeliveryPin(
  orderId: string,
  input: { expectedVersion: number; notes?: string; receiverName?: string },
  idempotencyKey: string,
): Promise<DeliveryPin> {
  const result = await request<{ deliveryPin: DeliveryPin }>(pinPath(orderId, "confirm"), {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
  return result.deliveryPin;
}

/** The one change, at the exact previewed difference. A positive one waits for payment. */
export async function changeDeliveryPin(
  orderId: string,
  input: {
    expectedVersion: number;
    point: DeliveryPinPoint;
    notes: string;
    receiverName: string;
    feeDifferenceMinor: number;
    acknowledgeOneChange: true;
  },
  idempotencyKey: string,
): Promise<DeliveryPin> {
  const result = await request<{ deliveryPin: DeliveryPin }>(pinPath(orderId, "change"), {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
  return result.deliveryPin;
}

/** Hand over the QR transfer for a higher-fee pin. Operations still has to confirm it. */
export async function submitDeliveryPinPayment(
  orderId: string,
  input: { expectedVersion: number; proofFileId: string; reference: string },
  idempotencyKey: string,
): Promise<DeliveryPin> {
  const result = await request<{ deliveryPin: DeliveryPin }>(pinPath(orderId, "payment"), {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
  return result.deliveryPin;
}

const changePath = (orderId: string, changeId: string, action: string) =>
  `/orders/${encodeURIComponent(orderId)}/change-requests/${encodeURIComponent(changeId)}/${action}`;

/** Approve or decline a shop's change. A priced approval still has to be paid. */
export async function answerOrderChange(
  orderId: string,
  changeId: string,
  input: { expectedVersion: number; answer: "accept" | "decline" },
  idempotencyKey: string,
): Promise<OrderChangeRequest> {
  const result = await request<{ changeRequest: OrderChangeRequest }>(changePath(orderId, changeId, "answer"), {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
  return result.changeRequest;
}

/** Hand over the QR top-up for an approved change. Operations still has to confirm it. */
export async function submitOrderChangePayment(
  orderId: string,
  changeId: string,
  input: { expectedVersion: number; proofFileId: string; reference: string },
  idempotencyKey: string,
): Promise<OrderChangeRequest> {
  const result = await request<{ changeRequest: OrderChangeRequest }>(changePath(orderId, changeId, "payment"), {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
  return result.changeRequest;
}

// ---------------------------------------------------------------------------
// Legal documents, consent and privacy requests
//
// `docs/LEGAL_API.md` in gridgo-api is the contract. The library is public:
// sign-up reads it before an account exists. Every acceptance carries the
// exact version IDs read here, never a hard-coded "version 1".
// ---------------------------------------------------------------------------

/** The consent protocol this build speaks. Any other value is refused. */
export const LEGAL_CONSENT_VERSION = 1;

export type LegalAudience = "all" | "client" | "supplier" | "rider" | "staff";

export type LegalVersion = {
  /** Opaque version ID — what an acceptance names. */
  id: string;
  /** The stable slot, e.g. `terms-of-service`. */
  documentId: string;
  version: number;
  title: string;
  audience: LegalAudience | string;
  /** Plain text. Never rendered as HTML. */
  text: string;
  pdfFileId?: string | null;
  pdfUrl?: string | null;
  effectiveAt: string;
  publishedAt?: string | null;
  placeholder: boolean;
  material: boolean;
  penalties?: boolean;
  changeSummary?: string | null;
  status: "placeholder" | "live" | string;
};

export type LegalPending = {
  blocking: boolean;
  pending: LegalVersion[];
  notices: LegalVersion[];
};

/** Who is agreeing from where: caller-reported, never a hardware identity. */
export type LegalAcceptanceContext = { app: string; device: string };

export type EnrollmentConsentBody = LegalAcceptanceContext & {
  accepted: true;
  versionIds: string[];
  method: "checkbox";
  junior: boolean;
  guardian?: boolean;
  marketing: boolean;
};

export type ArtworkRightsBody = LegalAcceptanceContext & {
  accepted: true;
  versionIds: string[];
  method: "checkbox";
};

export async function listLegalDocuments(
  audience: LegalAudience = "client",
): Promise<LegalVersion[]> {
  const result = await request<{ documents: LegalVersion[] }>(
    `/legal/documents?audience=${encodeURIComponent(audience)}`,
  );
  return result.documents ?? [];
}

export async function getLegalVersion(versionId: string): Promise<LegalVersion> {
  const result = await request<{ document: LegalVersion }>(
    `/legal/versions/${encodeURIComponent(versionId)}`,
  );
  return result.document;
}

export function getLegalVersionPdf(
  versionId: string,
): Promise<{ url: string; expiresAt: string; expiresInSeconds: number }> {
  return request(`/legal/versions/${encodeURIComponent(versionId)}/pdf`);
}

export function getLegalPending(): Promise<LegalPending> {
  return request<LegalPending>("/me/legal/pending");
}

export function acceptLegalVersions(
  versionIds: string[],
  context: LegalAcceptanceContext,
): Promise<LegalPending & { recorded: number }> {
  return request("/me/legal/accept", {
    method: "POST",
    body: JSON.stringify({
      accepted: true,
      versionIds,
      method: "blocking_screen",
      ...context,
    }),
  });
}

export type PrivacyRequestKind = "access" | "correction" | "deletion";

export type PrivacyRequest = {
  id: string;
  kind: PrivacyRequestKind | string;
  status: "pending" | "in_progress" | "completed" | "rejected" | string;
  details?: string | null;
  resolution?: string | null;
  requestedAt: string;
  dueAt: string;
  updatedAt?: string | null;
};

export async function createPrivacyRequest(
  kind: PrivacyRequestKind,
  details?: string,
): Promise<PrivacyRequest> {
  const trimmed = details?.trim();
  const result = await request<{ request: PrivacyRequest }>("/me/privacy-requests", {
    method: "POST",
    body: JSON.stringify({ kind, confirmed: true, ...(trimmed ? { details: trimmed } : {}) }),
  });
  return result.request;
}

export async function listPrivacyRequests(): Promise<PrivacyRequest[]> {
  const result = await request<{ requests: PrivacyRequest[] }>("/me/privacy-requests");
  return result.requests ?? [];
}

/**
 * File the account-deletion request the Apple revocation route attaches to
 * (gridgo-api `docs/APPLE_REVOCATION_API.md`). Idempotent: a pending request
 * answers the same `202`.
 */
export async function fileAccountDeletionRequest(): Promise<void> {
  await request<{ ok: true }>("/me/account-deletion-request", {
    method: "POST",
    body: JSON.stringify({ confirmed: true }),
  });
}

export type AppleRevocationRecord = {
  clientId: string;
  status: "revoked" | "retry_required" | string;
  attemptedAt?: string | null;
  revokedAt?: string | null;
  error?: string | null;
};

export type AccountDeletionRequest = {
  id: string;
  status: string;
  /** The latest attempt per bundle id. Empty means unknown, not "not needed". */
  appleRevocations: AppleRevocationRecord[];
};

/** The caller's pending account-deletion request, or null when there is none. */
export async function getAccountDeletionRequest(): Promise<AccountDeletionRequest | null> {
  const result = await request<{ request: AccountDeletionRequest | null }>(
    "/me/account-deletion-request",
  );
  return result.request ?? null;
}

/**
 * Send a fresh Apple authorization code for revocation. Never logged; the
 * answer is read by `readAppleRevocationReply` in `lib/appleRevocation.ts`.
 * A final 401 is left to the caller (`deferUnauthorized`), so the Delete
 * account screen can say why before the session is recovered.
 */
export async function revokeAppleAuthorization(
  clientId: string,
  authorizationCode: string,
): Promise<unknown> {
  return request<unknown>(
    "/me/account-deletion-request/apple-revocation",
    {
      method: "POST",
      body: JSON.stringify({ confirmed: true, clientId, authorizationCode }),
    },
    { deferUnauthorized: true },
  );
}

/** Owning-client projection only, no wallet or shop settlement data. */
export async function getOrderCash(orderId: string): Promise<CashDetail> {
  const result = await request<{ cash: CashDetail }>(`/orders/${encodeURIComponent(orderId)}/cash`);
  return result.cash;
}

export async function submitCashRepayment(
  orderId: string,
  body: CashRepaymentBody,
  idempotencyKey: string,
): Promise<Pick<CashDetail, "version" | "status" | "repayment">> {
  const result = await request<{ cash: Pick<CashDetail, "version" | "status" | "repayment"> }>(
    `/orders/${encodeURIComponent(orderId)}/cash/repayment`,
    { method: "POST", headers: { "Idempotency-Key": idempotencyKey }, body: JSON.stringify(body) },
  );
  return result.cash;
}

// ---------------------------------------------------------------------------
// Express document printing — gridgo-api `docs/EXPRESS_API.md`
// ---------------------------------------------------------------------------

export type ExpressShop = {
  supplierId: string;
  catalogItemIds: string[];
  /** A home printer's name is its barangay, never a person. */
  name: string;
  address: string;
  /** Null for a home printer: its pin is private. */
  location: OrderPoint | null;
  distanceMeters: number;
  /** Null below the public rating threshold — never draw a zero. */
  rating: { average: number; count: number } | null;
  jobsAhead: number;
  readyAt: string | null;
  isNew: boolean;
  busy: boolean;
} & Partial<ExpressPrinterFacts>;

export type ExpressFareLimit = "nearby" | "up_to_149" | "any";
export type ExpressPrinterSort =
  | "nearest"
  | "cheapest"
  | "top_rated"
  | "fewest_jobs"
  | "ready_soonest"
  | "nearby"
  | "all_davao"
  | "fastest"
  | "lowest_price";
export type ExpressPaymentTiming = "checkout" | "after_acceptance" | (string & {});

/**
 * What `POST /express/shops` adds to a card (gridgo-api `docs/EXPRESS_API.md`,
 * "Who prints it? (B26328C8)"). Absent on the legacy `GET` list.
 */
export type ExpressPrinterFacts = {
  printerType: "shop" | "home" | (string & {});
  verified?: boolean;
  verificationLevel: "verified" | "starter" | (string & {});
  isOpenNow: boolean;
  /** The only thing that enables a card: open alone is not enough (rider hours). */
  selectable: boolean;
  openStatus: "open" | "night" | "closed" | (string & {});
  zone: { code: "A" | "B" | "C" | null; key: string; label: string } | null;
  /** Delivery only; null for pickup. */
  deliveryFeeMinor: number | null;
  /** The fare the fare limit is checked against, even for pickup. */
  deliveryFareMinor: number | null;
  /** Pickup only: a straight-line estimate, not a routed walk. */
  walkingTimeMinutes: number | null;
  barangay: string | null;
  distanceApproximate: boolean;
  /** This card's exact checkout quote; only on selectable cards. */
  quote: ExpressQuote | null;
  paymentTiming: ExpressPaymentTiming | null;
  /**
   * The client's total for this order at this printer (1A336F51): the quote's
   * own `totalMinor`, delivery included on Deliver. What a pin shows.
   */
  price?: ExpressCardPrice | null;
  /** The shop's logo, signed like a catalogue photo; always null for a home printer. */
  logo?: ShopLogo | null;
  services?: ExpressService[];
  paymentMethods?: ExpressPaymentMethod[];
  /** Holds this month's Top Shop award. */
  topShop?: boolean;
  /**
   * The award itself (862A3564): `month` is the month it was earned, shown
   * during the next Manila month. Never a rank or a score.
   */
  topShopBadge?: TopShopBadge | null;
  /** Whether this printer can deliver right now. */
  deliveryAvailable?: boolean;
  /**
   * `false` on an approved, live shop that cannot take this Express job,
   * listed after the ones that can so the map is never empty while shops
   * exist (gridgo-client#498). Never priced or selectable. Absent: available.
   */
  expressAvailable?: boolean;
  /** Why `expressAvailable` is false. Open: an unknown reason reads generically. */
  unavailableReason?: ExpressUnavailableReason | null;
  /**
   * Closed only by its weekly hours or a closed day, priced like an open shop
   * behind the `closedShopPrice` switch (gridgo-api#597, PR #618).
   */
  closedPrice?: boolean;
  /**
   * The shop offers this print but its price waits on the files' preparation
   * (`allowPendingPreviews`, gridgo-api#543): `quote` and `price` are null and
   * the card cannot be drafted until the settled read prices it.
   */
  pricePending?: boolean;
  /** Delivery's minimum on a pending card: null until prices settle. */
  deliveryMinimumMet?: boolean | null;
  /**
   * Why a priced card is not selectable. `express_delivery_minimum_not_met`:
   * on Deliver its printing is under `expressDeliveryMinimumMinor`; the shop
   * is open and Pick up has no minimum (gridgo-api `docs/EXPRESS_API.md`).
   */
  unavailabilityReason?: "express_delivery_minimum_not_met" | (string & {}) | null;
  /**
   * Ask price (gridgo-api#530, `docs/EXPRESS_API.md#ask-price`): an approved,
   * open shop with no live rate for this print. No quote, no catalogue item,
   * `selectable: false` for instant checkout; the client can only ask it.
   */
  askPrice?: boolean;
  /** The product and unit an Ask price pin is asked about. */
  product?: ExpressProductUnit | null;
  /** When this closed shop next opens (ISO-8601), if GRIDGO sends it on Express cards. */
  nextOpeningAt?: string | null;
  /** Shop opening-hours summary, if GRIDGO sends it on Express cards. */
  hours?: ShopHours | null;
  /**
   * Knock (gridgo-api#583, piece S7): on a closed card GRIDGO lets this client
   * knock, this client's knock state and limits. Absent on an older server, with
   * `knock.enabled` off, or on a shop that cannot be knocked: no Knock is shown.
   */
  knock?: ExpressCardKnock | null;
  /** The shop's week on a knockable closed card (S7); null for a home printer. */
  weeklyHours?: ExpressWeeklyHours[] | null;
  /** Attached when this shop card came from `POST /scan-copy/shops` (paper-original pricing). */
  scanCopy?: ScanCopyShopMeta | null;
};

export type ExpressKnockStatus = "waiting" | "accepted" | "declined" | "expired" | "withdrawn" | (string & {});

/**
 * The knock facts a closed card carries (piece S7, gridgo-api#640): always the
 * reading client's own knocks on this shop. Read through `lib/knock.ts`.
 */
export type ExpressCardKnock = {
  /** Whether `POST /express/knocks` would take a knock right now. */
  canKnock?: boolean;
  /** When `canKnock` is false, the code that route would answer (`knock_too_soon`, `night_knocks_off`, …). */
  reason?: string | null;
  /** The latest knock on this shop this Manila day, within the wait, or still waiting. */
  id?: string | null;
  status?: ExpressKnockStatus | null;
  expiresAt?: string | null;
  nextKnockAt?: string | null;
  knocksLeftToday?: number | null;
  orderId?: string | null;
  /** Not sent by the map; set on a knock this phone read itself. */
  createdAt?: string | null;
  /**
   * gridgo-api#641: the shop turned Night knocks off and it is night. Sent
   * beside a cooldown or daily limit that `reason` still reports first.
   */
  nightKnocksOff?: boolean;
};

/** One open window of a shop's week (S7): `weekday` 0 = Sunday, minutes after Manila midnight. */
/** One opening window and the weekdays (0 = Sunday) it covers, grouped as gridgo-api#640 sends them. */
export type ExpressWeeklyHours = { days: number[]; opensMinute: number; closesMinute: number };

/** The job a knock carries: facts only, never a file, name or place (gridgo-api `docs/EXPRESS_API.md#knock-a-closed-shop`). */
export type ExpressKnockJob = {
  productType: "documents" | "plans" | (string & {});
  fulfillmentMode: "pickup" | "delivery" | (string & {});
  items: { paper?: string; colour?: string; planType?: string; quantity?: number }[];
};

export type ExpressKnock = {
  id: string;
  supplierId: string;
  shopName: string;
  status: ExpressKnockStatus;
  job: ExpressKnockJob | null;
  distanceMeters: number | null;
  createdAt: string | null;
  expiresAt: string | null;
  answeredAt: string | null;
  /** Set once the shop said yes: the accept-first order it opened for this client. */
  orderId?: string | null;
};

export type ExpressKnockAnswer = { knock: ExpressKnock; nextKnockAt: string | null; knocksLeftToday: number | null };

export type ExpressUnavailableReason =
  | "express_off"
  | "product_not_offered"
  | "closed_now"
  | "closed_hours"
  | "on_hold"
  | "too_far_for_delivery"
  | (string & {});

export type TopShopBadge = { type: "top_shop" | (string & {}); month: string; validFrom: string; validUntil: string };

export type ExpressService = "stapling" | "binding" | "lamination" | "rush" | (string & {});
export type ExpressPaymentMethod = "cash" | "qr_ph" | (string & {});

export type ExpressCardPrice = {
  qrOpensAt?: string;
  totalMinor: number;
  printedPages: number;
  /** The shop's own page rate; a rounded-up average when `perPageMixed`. */
  perPageMinor: number;
  perPageMixed: boolean;
};

export type ExpressPrintersRead = {
  shops: ExpressShop[];
  sort: string;
  expanded: boolean;
  expandedZones: string[];
  expansionReason: string | null;
  fareBands: DeliveryFeeBand[];
  /** Printing GRIDGO needs before it delivers; absent on an API that has no Deliver minimum yet. */
  expressDeliveryMinimumMinor?: number | null;
  /**
   * True on an `allowPendingPreviews` read while a file is still being
   * prepared: the shops that offer the print, none of them priced yet.
   */
  pricesPending?: boolean;
  /** The files still preparing on a pending read. */
  pendingPreviews?: ExpressPendingPreview[];
};

export type ExpressPendingPreview = {
  fileId: string;
  analysisKey: string;
  /** `not_requested`: no preparation exists yet, `POST /express/preview` queues it. */
  status: "pending" | "not_requested" | (string & {});
};

/** One file's settings exactly as `POST /express/drafts` takes them. */
export type ExpressDraftFile = {
  fileId: string;
  catalogItemId?: string;
  copies: number;
  pageRange?: string;
  /** Documents: a4 | short | long | a3. Plans (per-page contract): the exact plan size. */
  paper: "a4" | "short" | "long" | "a3" | "20x30" | "24x36" | "30x40" | "a2" | "a1" | "a0";
  /**
   * The released whole-file switch. Under the per-page contract documents omit
   * it (`colourMode` instead) and plans send their ink, `blue` for the blue types.
   */
  colour?: "bw" | "colour" | "blue";
  sides: "one" | "two";
  layout: "fit_to_paper" | "actual_size_centered" | "actual_size_original_position";
  note?: string;
  acceptedWarnings: ("paper_size_mismatch" | "rgb_colour")[];
  /** Per-page contract (CEB14BA0): opting in. Released apps never send it. */
  printVersion?: 2;
  colourMode?: "auto" | "all_bw" | "choose";
  /** Choose only: original page numbers, "" for none. */
  colourPages?: string;
  orientation?: "auto" | "portrait" | "landscape";
  planType?: "whiteprint" | "blue_ink" | "blue_paper";
  /** The prepared result's `analysisKey`, pinning it across later edits. */
  previewKey?: string;
  /**
   * Design links sent with this file (`lib/expressDesignLinks.ts`), in a cart
   * line's own shape. Only where `GET /settings` says `expressDesignLinks`.
   */
  artworkLinks?: ArtworkLink[];
};

/** One page of a prepared Express print (`POST /express/preview`). */
export type ExpressPreviewPage = {
  page: number;
  outputPage?: number;
  strongColourBps: number;
  measuredTier?: "bw" | "light" | "full" | (string & {});
  tier?: "bw" | "light" | "full" | (string & {});
  printColour?: "bw" | "colour" | (string & {});
  youSet?: boolean;
  /**
   * This page's picture as it prints (gridgo-api#484): resolve
   * `downloadUrlPath` (`/files/<outputFileId>/preview-url?page=N`) for a
   * signed image, `retryPath` to render it again. `page` here is the
   * one-based output position. Absent on an older API.
   */
  preview?: ExpressPagePreview | null;
};

export type ExpressPagePreview = {
  page: number;
  status: "pending" | "ready" | "failed" | (string & {});
  downloadUrlPath: string;
  retryPath?: string | null;
  error?: string | null;
};

export type ExpressPreviewFile = {
  fileId: string;
  analysisKey: string;
  status: "pending" | "ready" | "failed" | (string & {});
  /** The private prepared PDF: exactly the selected pages, colour and placement applied. */
  outputFileId?: string;
  pages?: ExpressPreviewPage[];
  counts?: { bw: number; light: number; full: number };
  print?: { paperColour?: "white" | "blue" | (string & {}) } & Record<string, unknown>;
  /** Preparation failed: the original prints in one colour mode instead. */
  fallback?: { originalFile: boolean; reason: string; message: string };
};

export type ExpressDraftBody = {
  /** Per-page contract: `plans` for plan printing; documents is the default. */
  productType?: "documents" | "plans";
  /** A manual pick. Omitted when GRIDGO picks (`selection`). */
  supplierId?: string;
  selection?: "just_print_it";
  /** Required with `selection`: how far GRIDGO may go for the fare. */
  fareLimit?: ExpressFareLimit;
  /** With `selection`: GRIDGO picks only among shops / Verified printers. */
  shopsOnly?: boolean;
  verifiedOnly?: boolean;
  location: { lat: number; lng: number };
  fulfillmentMode: "pickup" | "delivery";
  dropoff?: { lat: number; lng: number; label: string };
  files: ExpressDraftFile[];
  /**
   * Accept-first (gridgo-api `docs/EXPRESS_API.md#accept-first-express-send-accept-then-pay`,
   * report DCF1099B): send now, the shop has a minute to accept, the client pays after.
   */
  acceptFirst?: boolean;
  /** With `acceptFirst`: the list order a refused request moves along. */
  sort?: ExpressPrinterSort;
  /**
   * Knock (gridgo-api#583): a draft for a shop closed by its hours, usable only
   * by `POST /express/knocks`. Refused unless that shop can be knocked.
   */
  knock?: true;
};

/** Express quotes carry no fee rate or percentage: amounts only. */
export type ExpressQuote = Omit<CartQuote, "downpaymentPercent" | "voucherGroups"> & {
  downpaymentPercent?: number;
  /** Accept-first quotes (gridgo-api `docs/EXPRESS_API.md`, "Price: shop price plus the GRIDGO fee"). */
  printingMinor?: number;
  gridgoFeeMinor?: number;
  gridgoFeeRule?: ExpressFeeRule | null;
};

export type ExpressFeeRule = {
  minimumMinor: number;
  rateBasisPoints: number;
  applied: "rate" | "minimum" | (string & {});
  roundTotalUpToMinor?: number;
};

export type ExpressDraft = {
  cartId: string;
  confirmation: string;
  quote: ExpressQuote;
  shop: ExpressShop;
  /** `after_acceptance` for A3: checkout takes no payment; the client pays once the shop accepts. */
  paymentTiming?: ExpressPaymentTiming;
  /** True when the draft was made with `acceptFirst`. */
  acceptFirst?: boolean;
};

export type ExpressStatus =
  | "sending" | "accepted" | "printing" | "ready" | "picked_up" | "delivered" | "cancelled" | (string & {});

export type ExpressEvent = {
  state: "sending" | "accepted" | "moved" | "declined" | "timed_out" | "cancelled" | (string & {});
  at: string;
  supplierId?: string | null;
  reason?: string | null;
};

export type ExpressPrintSetting = {
  /** The file the shop prints: GRIDGO's prepared copy when one was made. */
  fileId: string;
  /** The client's own upload behind a prepared copy; absent when the shop prints the upload itself. */
  sourceFileId?: string;
  pages: DocumentPages | null;
  copies: number;
  colour: "bw" | "colour" | "blue" | (string & {});
  paper: "a4" | "short" | "long" | "a3" | (string & {});
  paperStock?: string | null;
  sides: "one" | "two";
  layout: string;
  note: string;
  acceptedWarnings: string[];
  /** Per-page contract (CEB14BA0) settings, on orders sent with it. */
  printVersion?: number;
  productType?: "documents" | "plans" | (string & {});
  colourMode?: "auto" | "all_bw" | "choose" | (string & {}) | null;
  colourPages?: string | null;
  orientation?: "auto" | "portrait" | "landscape" | (string & {});
  planType?: "whiteprint" | "blue_ink" | "blue_paper" | (string & {});
};

export type ExpressReplacementQuote = {
  mode: "resend" | "paid_reaccept";
  quoteStatus: "priced" | "awaiting_shop" | "no_shop_price";
  product?: ExpressProductUnit;
  oldUnitCount: number;
  newUnitCount?: number;
  /** paid_reaccept only: what the client has already paid on this order. */
  paidTotalMinor?: number;
  quotedTotalMinor?: number;
  differenceMinor?: number;
  canSend?: boolean;
  requiresPayment?: boolean;
};

export type ExpressReplacementPayment = {
  id: string;
  changeId: string;
  status: string;
  amountMinor: number;
  version: number;
  payBy: string;
  simulated?: boolean;
};

export type ExpressFileReplacement = {
  changesLeft: number;
  locked: boolean;
  acknowledgedAt?: string | null;
  latest: { id: string; shopAnswer: string } | null;
  pending: { id: string; answerBy: string } | null;
  payment?: ExpressReplacementPayment | null;
  refund?: { id: string; status: string; amountMinor: number; simulated?: boolean };
};

/**
 * gridgo-api's `voucherCashBlocked` as it arrives. `nextStep` is an open
 * string: `wait_for_gridgo | client_closes_order` for the client today.
 */
export type VoucherCashBlockedField = {
  reason?: string;
  code?: string;
  nextStep?: string;
  recovery?: { id: string; status: string } | null;
  message?: string;
};

export type ExpressOrder = {
  /** Set at checkout. Older requests keep their existing discussion rules. */
  priceMode?: "fixed" | "discussion";
  fileReplacement?: ExpressFileReplacement;
  status: ExpressStatus;
  originalSupplierId: string;
  currentSupplierId: string | null;
  declineCount: number;
  /** ISO time the current shop must accept by; null when not waiting on a shop. */
  acceptBy: string | null;
  events: ExpressEvent[];
  refundRequired: boolean;
  /** Six digits, leading zeroes kept. Only the owning client, only once ready for pickup. */
  pickupCode?: string;
  /** `after_acceptance` on A3: payment is asked for once the shop accepts. */
  paymentTiming?: ExpressPaymentTiming;
  /** ISO time payment evidence must be sent before, after an A3 acceptance. */
  payBy?: string | null;
  /** The A3 shop declined or timed out: the client picks again. */
  repickRequired?: boolean;
  printSettings?: ExpressPrintSetting[];
  /** `2` on an accept-first request; absent on every older flow. */
  acceptFlow?: number;
  acceptWindowSeconds?: number;
  request?: ExpressRequestLink;
  reroute?: ExpressReroute | null;
  money?: ExpressMoney;
  payment?: ExpressPaymentState;
  /** A home printer's pickup point: only this client, only from acceptance until pickup. */
  pickupPoint?: ExpressPickupPoint | null;
  /** `on_my_way_pin` when this order hands over with the PIN shown after I'm on my way (83C6494A). */
  pickupHandover?: "on_my_way_pin" | "counter_code" | (string & {});
  /** The pickup PIN: only the owning client, only after I'm on my way, gone once handed over or locked. */
  pickupPin?: string | null;
  pickupPinIssued?: boolean;
  /** Set when the client tapped I'm on my way; the walk estimate refreshes on a repeat tap. */
  onMyWay?: { at: string; updatedAt?: string; walkMinutes: number | null; clientLabel?: string | null } | null;
  /** When and how the shop handed it over. */
  handedOver?: { at: string; method: string; cashReceived: boolean } | null;
  /**
   * Cash was chosen before it was closed for this order's voucher: it cannot be
   * paid or handed over (gridgo-api `docs/EXPRESS_API.md#voucher-cash-blocked`).
   * Read through `lib/voucherCashBlocked.ts`.
   */
  voucherCashBlocked?: VoucherCashBlockedField | null;
  /** A home printer's first name, only for this client, only after it accepted and until pickup. */
  homePrinterFirstName?: string | null;
  /** Extras the shop added after agreeing them in chat (2F969819); committed when it accepts. */
  shopExtras?: ExpressShopExtras | null;
  /** The Express product and its billing unit (gridgo-api#529): "page" or "sheet". */
  product?: ExpressProductUnit | null;
  /** The shop's price discussion on this attempt (report 14BC3220); absent before one starts. */
  priceDiscussion?: ExpressPriceDiscussion | null;
  /** Ask price attempts (#530): no listed price to keep. */
  askPrice?: boolean;
  /**
   * The order a knocked shop's yes made (gridgo-api#583, S4). It is for that
   * shop only: a miss or a no closes it, never sends it to another shop.
   */
  fromKnock?: boolean;
  /** Every applied printing-price change, oldest first (gridgo-api#570); absent from an older GRIDGO. Read through `priceChangesOf`. */
  priceChanges?: ExpressPriceChange[];
};

/** `expressOrder.product`: read the unit from here, never from a product name. */
export type ExpressProductUnit = {
  type?: string | null;
  code?: string | null;
  unit: "page" | "sheet" | (string & {});
  unitCount: number | null;
  /** Plans and A3: a no-deal always opens the map. */
  requiresManualSelection?: boolean;
};

export type ExpressPriceSide = {
  printingMinor: number;
  perUnitMinor: number | null;
  gridgoFeeMinor: number | null;
};

/** The shop's price card (gridgo-api `docs/EXPRESS_API.md#price-discussion`). */
export type ExpressPriceOffer = {
  id: string;
  source?: string | null;
  product?: ExpressProductUnit | null;
  sentAt: string | null;
  reason: "heavy_ink_or_photos" | "special_paper" | "file_needs_fixing" | "other" | (string & {}) | null;
  note: string | null;
  oldPrice: ExpressPriceSide | null;
  newPrice: ExpressPriceSide;
  extrasMinor?: number | null;
  deliveryFeeMinor?: number | null;
  totalMinor: number;
};

export type ExpressPriceDiscussionStatus =
  | "discussing" | "price_sent" | "agreed" | "lowered" | "disagreed" | "timed_out" | "declined" | "cancelled" | (string & {});

/**
 * One applied printing-price change (gridgo-api#570, `docs/EXPRESS_API.md#lowering-the-price`):
 * an agreed card is `raised`, a shop's lower price is `lowered`. Oldest first.
 */
export type ExpressPriceChange = {
  id: string;
  at: string | null;
  direction: "lowered" | "raised" | (string & {});
  oldPrintingMinor: number | null;
  newPrintingMinor: number;
  perUnitMinor: number | null;
  gridgoFeeMinor: number | null;
  extrasMinor: number | null;
  /** Null on a raise recovered from a build before price history existed. */
  oldTotalMinor: number | null;
  newTotalMinor: number;
};

/** `POST /orders/:id/express/pay/start`: the amount GRIDGO holds while the client pays. */
export type ExpressPaymentStart = { at: string | null; amountMinor: number; expiresAt: string | null };

export type ExpressPriceDiscussion = {
  status: ExpressPriceDiscussionStatus;
  source?: string | null;
  startedAt: string | null;
  deadlineAt: string | null;
  listedPrintingMinor: number | null;
  product: ExpressProductUnit | null;
  offer: ExpressPriceOffer | null;
  resolvedAt: string | null;
  /** The one minute to choose after no deal; GRIDGO moves the job itself after it. */
  choiceDeadlineAt: string | null;
  destination: "another_shop" | "map" | null;
  /** Every applied price change while the discussion exists; absent from an older GRIDGO. */
  priceChanges?: ExpressPriceChange[];
};

export type ExpressShopExtra = {
  label: string;
  quantity: number;
  unitPriceMinor: number;
  amountMinor: number;
  addedBy: "shop" | (string & {});
  marker?: string;
};

export type ExpressShopExtras = {
  version: number;
  /** True once acceptance committed them into the order's total. */
  applied: boolean;
  printingMinor: number;
  extrasMinor: number;
  totalMinor: number;
  items: ExpressShopExtra[];
};

/** One shop attempt of an accept-first request; attempts share `requestId`. */
export type ExpressRequestLink = {
  requestId: string;
  attempt: number;
  previousOrderId: string | null;
  nextOrderId: string | null;
  shopInRound: number;
  shopsPerRound: number;
};

export type ExpressRerouteStatus =
  | "searching" | "moved" | "price_check" | "exhausted" | "retrying" | "accepted" | "cancelled" | "expired"
  | "discussion_choice" | "discussion_map" | (string & {});

export type ExpressRerouteAction =
  | "accept" | "pick" | "search_away" | "keep_trying" | "cancel" | "same_price" | "find_shop";

/** The next shop when it costs more: the client says yes or picks another. */
export type ExpressRerouteCandidate = {
  supplierId: string;
  name: string;
  printerType: "shop" | "home" | (string & {});
  verified?: boolean;
  distanceMeters: number | null;
  zone?: string | null;
  readyAt: string | null;
  printingMinor: number;
  gridgoFeeMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  previousTotalMinor: number;
};

export type ExpressReroute = {
  status: ExpressRerouteStatus;
  at: string;
  expiresAt: string | null;
  reason?: string | null;
  nextOrderId: string | null;
  retryUntil: string | null;
  candidate: ExpressRerouteCandidate | null;
  searchAway: { available: boolean; deliveryFeeMinor: number | null } | null;
  options: ExpressRerouteAction[];
  /** After a price discussion: every shop already asked on this request, hidden on the map. */
  excludedSupplierIds?: string[];
  /** False on an Ask price no-deal: there is no agreed price to send on. */
  samePriceAvailable?: boolean;
};

/** The client's own breakdown: the shop's price, GRIDGO's fee, delivery, discounts. */
export type ExpressMoney = {
  printingMinor: number;
  extrasMinor?: number;
  gridgoFeeMinor: number;
  feeRule: {
    minimumMinor: number;
    rateBasisPoints: number;
    applied: "rate" | "minimum" | null;
    roundTotalUpToMinor: number;
  } | null;
  deliveryFeeMinor: number | null;
  discountMinor: number;
  totalMinor: number;
  printedPages: number;
};

export type ExpressPayMethod = "cash_at_pickup" | "qr_ph";

export type ExpressPayOption = {
  method: ExpressPayMethod | (string & {});
  available: boolean;
  reason: string | null;
  confirmation?: "manual" | "gateway" | (string & {});
  shopStartsOnReceipt?: boolean;
  reviewMinutes?: number | null;
  instantMaxMinor?: number | null;
  reviewHours?: { opens: string; closes: string; timeZone: string };
};

export type ExpressPaymentState = {
  method: ExpressPayMethod | null;
  release: {
    method: string;
    kind: string;
    at: string;
    /**
     * Operations rejected the receipt after the shop had already started on it
     * (gridgo-api#573). Cleared when a new receipt is confirmed.
     */
    receiptRejected?: { at: string; reason?: string | null; resubmittedAt?: string | null } | null;
  } | null;
  review: {
    requestedAt: string;
    dueAt: string;
    overdueAt?: string;
    /** `amount_mismatch`: the receipt was sent for another amount than the one due (gridgo-api#570). */
    reason?: string | null;
    expectedAmountMinor?: number | null;
    payableAmountMinor?: number | null;
  } | null;
  /** GRIDGO's lock while a payment is started (a QR shown, a method chosen): money may have moved. */
  start?: (Partial<ExpressPaymentStart> & Record<string, unknown>) | null;
  status: string | null;
  /** A receipt sent after the order closed, kept for Operations to reconcile by hand (gridgo-api#571). */
  lateReceipt?: { at: string; reason: string; status: string } | null;
  /** Only while the payment is due: the choices and the window. */
  options: {
    amountMinor: number;
    payBy: string | null;
    defaultMethod: ExpressPayMethod | null;
    methods: ExpressPayOption[];
  } | null;
};

export type ExpressPickupPoint = {
  kind: "gate" | "guardhouse" | "landmark" | (string & {});
  description: string;
  lat: number;
  lng: number;
  barangay: string | null;
  distanceMeters: number;
  walkingTimeMinutes: number;
  onlyVisibleToYou: true;
};

export type ExpressActionResult = {
  orderId: string;
  state: string;
  expressOrder: ExpressOrder;
  /** Set when the action moved the request to a new attempt. */
  previousOrderId?: string;
};

/** `POST /orders/:id/express/reroute` — the client's answer while a request waits. */
/**
 * `POST /orders/:id/express/on-my-way`: tells the shop the client is coming
 * and creates the pickup PIN (returned as `expressOrder.pickupPin`). A repeat
 * keeps the same PIN.
 */
export async function expressOnMyWay(orderId: string): Promise<ExpressActionResult> {
  return request(`/orders/${encodeURIComponent(orderId)}/express/on-my-way`, { method: "POST", body: "{}" });
}

/** One of the tracker's fixed quick messages, sent through the order's shop chat. */
export async function sendShopQuickMessage(orderId: string, quickMessage: { code: string; time?: string }): Promise<void> {
  await request(`/orders/${encodeURIComponent(orderId)}/client-shop-chat/messages`, {
    method: "POST",
    body: JSON.stringify({ quickMessage }),
  });
}

export async function rerouteExpress(
  orderId: string,
  body:
    | { action: "accept"; expectedTotalMinor: number }
    | { action: "pick"; supplierId: string; expectedTotalMinor: number }
    | { action: "pick"; supplierId: string; askPrice: true }
    | { action: "search_away" | "keep_trying" | "same_price" | "find_shop" },
): Promise<ExpressActionResult> {
  return request(`/orders/${encodeURIComponent(orderId)}/express/reroute`, { method: "POST", body: JSON.stringify(body) });
}

/**
 * `GET /orders/:id/express/reroute/shops` — the map after a price discussion
 * (14BC3220): GRIDGO's file-aware choices for this request, every shop already
 * asked left out. Only while `reroute.status` is `discussion_map`.
 */
export async function readExpressRerouteShops(orderId: string): Promise<{ orderId: string; shops: ExpressShop[] }> {
  // `acceptFirst` adds the shops that can only be asked for a price (gridgo-api#530).
  return request(`/orders/${encodeURIComponent(orderId)}/express/reroute/shops?acceptFirst=true`);
}

/**
 * `POST /express/ask-price` (gridgo-api#530) — send prepared files to a shop
 * with no live rate. The shop has a minute to enter its prices; nothing is
 * priced or paid until the client agrees to its card. `409
 * express_ask_price_unavailable` means the pin is stale: read the map again.
 */
export async function askExpressPrice(
  body: Omit<ExpressDraftBody, "selection" | "fareLimit" | "shopsOnly" | "verifiedOnly"> & {
    supplierId: string;
    acceptFirst: true;
    looksRight: true;
    artworkRights?: ArtworkRightsBody | null;
  },
  idempotencyKey: string,
): Promise<{ order: Order }> {
  const { artworkRights, ...draft } = body;
  return request("/express/ask-price", {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    // The same consent and pickup handover as an Express checkout; never a payment.
    body: JSON.stringify({
      ...draft,
      ...(artworkRights ? { legalConsentVersion: LEGAL_CONSENT_VERSION, artworkRights } : {}),
      expressPickupPin: "on_my_way",
    }),
  });
}

/** `POST /orders/:id/express/price-offer/respond` — Agree opens Pay; Disagree opens the no-deal choice. */
export async function respondExpressPriceOffer(
  orderId: string,
  body: { offerId: string; decision: "agree" | "disagree" },
): Promise<ExpressActionResult> {
  return request(`/orders/${encodeURIComponent(orderId)}/express/price-offer/respond`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** `POST /orders/:id/express/cancel` — before paying; nothing is charged. */
export async function cancelExpressRequest(orderId: string): Promise<ExpressActionResult> {
  return request(`/orders/${encodeURIComponent(orderId)}/express/cancel`, { method: "POST", body: "{}" });
}

type ReplacementInput = { lineItemId: string; file: ExpressDraftFile };

function replacementPath(orderId: string) {
  return `/orders/${encodeURIComponent(orderId)}/express/file-replacement`;
}

export async function quoteExpressReplacement(orderId: string, body: ReplacementInput) {
  const result = await request<{ preview: ExpressReplacementQuote }>(`${replacementPath(orderId)}/preview`, {
    method: "POST", body: JSON.stringify(body),
  });
  return result.preview;
}

export function sendExpressReplacement(
  orderId: string,
  body: ReplacementInput & { approval?: ApprovalBody; expectedTotalMinor?: number; confirmNoShopPrice?: boolean; fileReplacementAcknowledged?: boolean },
  key: string,
) {
  return request<ExpressActionResult>(replacementPath(orderId), {
    method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify(body),
  });
}

export function cancelExpressReplacementPayment(orderId: string, id: string) {
  return request<ExpressActionResult>(`${replacementPath(orderId)}/cancel-payment`, {
    method: "POST", body: JSON.stringify({ id }),
  });
}

/**
 * `POST /orders/:id/express/pay/start` — the client starts paying, before the QR is shown:
 * GRIDGO holds the amount due from here, so a shop can no longer change it (gridgo-api#570).
 * Idempotent: a repeat returns the same hold. A GRIDGO without the route answers 404.
 */
export async function startExpressPayment(orderId: string): Promise<ExpressActionResult & { paymentStart: ExpressPaymentStart }> {
  return request(`/orders/${encodeURIComponent(orderId)}/express/pay/start`, { method: "POST", body: "{}" });
}

/**
 * `POST /orders/:id/express/pay` — cash at pickup, or the GRIDGO QR with its receipt.
 * `expectedAmountMinor` is the amount the client was shown and paid; an older GRIDGO ignores it.
 */
export async function payExpress(
  orderId: string,
  body: ({ method: "cash_at_pickup" } | { method: "qr_ph"; reference: string; proofFileId: string }) & {
    fileReplacementAcknowledged?: boolean;
    expectedAmountMinor?: number;
  },
): Promise<ExpressActionResult> {
  const result: unknown = await request(`/orders/${encodeURIComponent(orderId)}/express/pay`, { method: "POST", body: JSON.stringify(body) });
  // A 2xx counts only as Express Pay's own answer for this order. An HTML page, an empty or
  // mismatched body may come after GRIDGO took the payment: unknown until the order is read.
  if (!isExpressPayResult(result, orderId)) throw new ExpressPayUnreadable(orderId);
  return result;
}

/** A 2xx from Express Pay that is not its result for the order: the payment's fate is unknown. */
export class ExpressPayUnreadable extends Error {
  constructor(orderId: string) {
    super(`GRIDGO's answer for ${orderId} could not be read.`);
    this.name = "ExpressPayUnreadable";
  }
}

function isExpressPayResult(value: unknown, orderId: string): value is ExpressActionResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<ExpressActionResult>;
  return result.orderId === orderId && typeof result.state === "string" && Boolean(result.expressOrder) && typeof result.expressOrder === "object";
}

export type FriendPass = { link: string | null; signups: number; successful: number };

/** Public map facts for this client. File-aware quotes arrive separately. */
export type ExpressPrinterLocation = Pick<ExpressShop, "supplierId" | "name" | "location"> & {
  printerType: "shop" | "home";
  barangay: string | null;
  availability: "open" | "closed_now" | "closed_hours" | "on_hold" | "express_off" | "product_not_offered";
};

export async function listExpressPrinterLocations(
  product: "documents" | "plans", paper: string | null, mode: FulfilmentMode,
): Promise<ExpressPrinterLocation[]> {
  const query = new URLSearchParams({ productType: product, fulfillmentMode: mode });
  if (paper) query.set("paper", paper);
  const result = await request<{ shops: ExpressPrinterLocation[] }>(`/express/shops/locations?${query}`);
  return result.shops;
}

/** `GET /express/shops` — open shops that take Express, in the asked order. */
export async function listExpressShops(
  point: { lat: number; lng: number },
  sort: "nearest" | "top_rated" | "fewest_jobs" = "nearest",
  fulfillmentMode: FulfilmentMode | null = null,
  options: { acceptFirst?: boolean } = {},
): Promise<ExpressShop[]> {
  const query = new URLSearchParams({ lat: String(point.lat), lng: String(point.lng), sort });
  if (fulfillmentMode) query.set("fulfillmentMode", fulfillmentMode);
  // Group checkout keeps the ordinary promise. Only individual Express asks for the shop finish.
  if (options.acceptFirst) query.set("acceptFirst", "true");
  const result = await request<{ shops: ExpressShop[] }>(`/express/shops?${query}`);
  return result.shops;
}

/**
 * `POST /express/shops` — who can print these exact files, quoted per card.
 * Persists nothing. An API from before B26328C8 answers 404 or 405, which the
 * caller reads as "no printer choice screen".
 */
export async function readExpressPrinters(
  body: Omit<ExpressDraftBody, "supplierId" | "selection" | "fareLimit"> & {
    sort: ExpressPrinterSort;
    shopsOnly: boolean;
    verifiedOnly: boolean;
    acceptFirst?: boolean;
    /** Also list approved shops that cannot take this job, marked `expressAvailable: false`. */
    includeUnavailable?: boolean;
    /**
     * List the shops that offer the print while a file is still preparing,
     * prices pending (gridgo-api#543). An API without it answers
     * `409 express_preview_pending` as before.
     */
    allowPendingPreviews?: boolean;
  },
  signal?: AbortSignal,
): Promise<ExpressPrintersRead> {
  const result = await request<Partial<ExpressPrintersRead> & { shops: ExpressShop[] }>("/express/shops", {
    signal,
    method: "POST",
    body: JSON.stringify(body),
  });
  return {
    shops: result.shops ?? [],
    sort: result.sort ?? body.sort,
    expanded: result.expanded === true,
    expandedZones: result.expandedZones ?? [],
    expansionReason: result.expansionReason ?? null,
    fareBands: result.fareBands ?? [],
    expressDeliveryMinimumMinor:
      typeof result.expressDeliveryMinimumMinor === "number" ? result.expressDeliveryMinimumMinor : null,
    ...(result.pricesPending === true ? { pricesPending: true, pendingPreviews: result.pendingPreviews ?? [] } : {}),
  };
}

/**
 * `POST /express/preview` (CEB14BA0) — prepare each file exactly as it will
 * print and measure every page's colour. `202` while any file is pending:
 * the same POST again reads the result without queueing more work. An API
 * from before the per-page contract answers 404/405.
 */
export async function prepareExpressPreview(body: {
  productType: "documents" | "plans";
  files: ExpressDraftFile[];
  retry?: boolean;
}, signal?: AbortSignal): Promise<ExpressPreviewFile[]> {
  const result = await request<{ files?: ExpressPreviewFile[] }>("/express/preview", {
    signal,
    method: "POST",
    body: JSON.stringify(body),
  });
  return result.files ?? [];
}

/**
 * `DELETE /express/drafts/:cartId` — discard the client's own unplaced Express
 * draft and release anything it holds (a voucher reservation). A checked-out
 * or group cart is refused by GRIDGO and left as it is.
 */
export async function discardExpressDraft(cartId: string, signal?: AbortSignal): Promise<void> {
  await request(`/express/drafts/${encodeURIComponent(cartId)}`, { method: "DELETE", signal });
}

/**
 * `POST /express/knocks` (gridgo-api#583): ask one shop closed by its hours to
 * take the job in `cartId` (a knock draft). `409 knock_too_soon` and
 * `knock_daily_limit` carry `nextKnockAt` and `knocksLeftToday`.
 */
export async function createExpressKnock(body: { cartId: string; supplierId: string }): Promise<ExpressKnockAnswer> {
  return request<ExpressKnockAnswer>("/express/knocks", { method: "POST", body: JSON.stringify(body) });
}

/**
 * The one job a "Who prints it?" visit tells GRIDGO about (Clients waiting,
 * gridgo-api#583 S5): facts only, never a file, a name or an address.
 * Documents: `paper` and `colour`, `quantity` pages. Plans: the plan size,
 * `planType`, `colour` (`blue` for blue ink or blue paper), `quantity` sheets.
 */
export type ExpressDemandJob =
  | { productType: "documents"; paper: string; colour: "bw" | "colour"; quantity: number }
  | { productType: "plans"; paper: string; planType: string; colour: "bw" | "colour" | "blue"; quantity: number };

export type ExpressDemandBody = {
  location: { lat: number; lng: number };
  fulfillmentMode: "pickup" | "delivery";
  job: ExpressDemandJob;
};

/**
 * `POST /express/demand`: "a client near you wants to print now". Always
 * `{ok:true}`; the caller never waits on it and never reads its answer.
 */
export async function sendExpressDemand(body: ExpressDemandBody): Promise<void> {
  await request("/express/demand", { method: "POST", body: JSON.stringify(body) });
}

/** `GET /express/knocks/:id` — the client's own knock, read once per answer notice (never polled). */
export async function readExpressKnock(id: string): Promise<ExpressKnockAnswer> {
  return request<ExpressKnockAnswer>(`/express/knocks/${encodeURIComponent(id)}`);
}

/** `POST /express/drafts` — a fresh internal draft for one exact set of choices. */
export async function createExpressDraft(body: ExpressDraftBody): Promise<ExpressDraft> {
  return request<ExpressDraft>("/express/drafts", { method: "POST", body: JSON.stringify(body) });
}

/**
 * Express checkout: today's cart checkout plus the preview tick and the
 * draft's confirmation. `payment` is null when a voucher leaves nothing to pay.
 */
export async function checkoutExpress(
  cartId: string,
  input: {
    confirmation: string;
    payment: { reference: string; proofFileId: string } | { method: "cash" } | null;
    artworkRights: ArtworkRightsBody | null;
    expectedMemberPerkMinor?: number;
    /** Kept for the basket until GRIDGO answers for sure (`lib/checkoutReconcile.ts`). */
    idempotencyKey?: string;
    approved?: ApprovedAmounts;
  },
): Promise<{ order: MatchedOrder & { orderType?: string; expressOrder?: ExpressOrder | null }; invoice: Invoice }> {
  return request(`/me/carts/${encodeURIComponent(cartId)}/checkout`, {
    method: "POST",
    ...(input.idempotencyKey ? { headers: { "Idempotency-Key": input.idempotencyKey } } : {}),
    // This build shows "I'm on my way" and the PIN (83C6494A). GRIDGO ignores it on delivery.
    body: JSON.stringify({ ...expressCheckoutBody(input), expressPickupPin: "on_my_way" }),
  });
}

/** The Express checkout body, shared by a solo cart and a group checkout. */
function expressCheckoutBody(input: {
  confirmation: string;
  payment: { reference: string; proofFileId: string } | { method: "cash" } | null;
  artworkRights: ArtworkRightsBody | null;
  expectedMemberPerkMinor?: number;
  approved?: ApprovedAmounts;
}) {
  return {
    ...input.approved,
    looksRight: true,
    expressConfirmation: input.confirmation,
    ...(input.payment ? { payment: { method: "qr_manual", ...input.payment } } : {}),
    ...(input.artworkRights
      ? { legalConsentVersion: LEGAL_CONSENT_VERSION, artworkRights: input.artworkRights }
      : {}),
    ...(input.expectedMemberPerkMinor === undefined
      ? {}
      : { expectedMemberPerkMinor: input.expectedMemberPerkMinor }),
  };
}

/** `GET|POST /me/express-friend-pass` — POST makes the referral code on first use. */
export async function getFriendPass(create = false): Promise<FriendPass> {
  const result = await request<{ friendPass: FriendPass }>("/me/express-friend-pass", {
    method: create ? "POST" : "GET",
  });
  return result.friendPass;
}

/**
 * The How to order guide and the mission popup's server flags
 * (gridgo-api `docs/EXPRESS_API.md#guide-and-missions`, gridgo-client#441).
 * `missions` are the Founding Tester flags; `showPopup` is GRIDGO's own
 * answer (step one not done, not yet shown today in Manila).
 */
export type ExpressGuide = {
  missions: Partial<FoundingTester["missions"]>;
  popupLastShownDate: string | null;
  guideSeen: boolean;
  guideCompleted: boolean;
  showPopup: boolean;
};

export type ExpressGuideAction = "popup_shown" | "guide_seen" | "guide_completed" | "file_added";

/** `GET /me/express-guide`. */
export async function getExpressGuide(): Promise<ExpressGuide> {
  const result = await request<{ guide: ExpressGuide }>("/me/express-guide");
  return result.guide;
}

/** `PATCH /me/express-guide` — one action; `file_added` names an owned, ready artwork upload. */
export async function updateExpressGuide(action: ExpressGuideAction, fileId?: string): Promise<ExpressGuide> {
  const result = await request<{ guide: ExpressGuide }>("/me/express-guide", {
    method: "PATCH",
    body: JSON.stringify(fileId ? { action, fileId } : { action }),
  });
  return result.guide;
}

// ---------------------------------------------------------------------------
// Group Express — gridgo-api `docs/GROUP_EXPRESS_API.md` (29CB83A5, 0459C559,
// FE7FA7C0, F54BDF7A, 134A8F09). One host collects classmates' files into one
// Express order with one delivery fee, pays GRIDGO once, and everyone tracks it.
// ---------------------------------------------------------------------------

export type ExpressGroupState = "open" | "checkout_open" | "ordered" | "cancelled" | "completed" | (string & {});

/** One file in a group, exactly as `PUT /express/groups/:id/files` takes it. */
export type ExpressGroupFile = Omit<ExpressDraftFile, "catalogItemId" | "paper"> & { paper: "a4" | "short" | "long" };

/**
 * One person's share. Money is null while no printer can quote
 * (`quoteStatus: "pending"`). Members never see a page price: only pages and
 * totals.
 */
export type ExpressGroupAmount = {
  userId: string;
  name: string;
  fileCount: number;
  /** Selected pages including copies. */
  pageCount: number;
  printSubtotalMinor: number | null;
  deliveryShareMinor: number | null;
  amountOwedMinor: number | null;
  /** The host's own tick; tracking only, never a payment. */
  paidBack: boolean;
};

export type ExpressGroupReview = {
  qualityStars: number;
  speedStars: number;
  valueStars: number;
  riderStars?: number;
  comment: string | null;
  at: string;
};

export type ExpressGroupMe = ExpressGroupAmount & { files: ExpressGroupFile[]; review: ExpressGroupReview | null };

/** A same-zone replacement shop waiting on the host's use-or-cancel. Host only. */
export type ExpressGroupShopDecision = {
  status: "pending" | "use" | "cancel" | (string & {});
  supplierId: string;
  shopName: string;
  location: OrderPoint | null;
  distanceMeters: number;
  openedAt: string;
  /** No answer by then keeps the new shop. */
  deadlineAt: string;
  decidedAt?: string;
};

export type ExpressGroupTrackingCore = {
  orderId: string;
  state: string;
  fulfillmentMode: FulfilmentMode | (string & {});
  updatedAt: string;
  /** Host only, once ready for pickup. */
  pickupCode?: string;
  /** Host only: the code the rider asks the receiver for. */
  deliveryCode?: string;
  riderId?: string;
  /** The assigned rider's own estimate, never a routing promise. */
  estimatedArrivalAt: string | null;
  shopDecision?: ExpressGroupShopDecision;
};

export type ExpressGroup = {
  id: string;
  host: { id: string; name: string };
  state: ExpressGroupState;
  /** Before an order: the group state. After: the Express order's status. */
  status: string;
  version: number;
  fulfillmentMode: FulfilmentMode;
  closesAt: string;
  checkoutOpenedAt: string | null;
  /** Checkout must be paid before this, or the group is cancelled. */
  payBy: string | null;
  quoteStatus: "priced" | "pending" | (string & {});
  people: number;
  printingPeople: number;
  cancelReason: string | null;
  me: ExpressGroupMe;
  tracking: ExpressGroupTrackingCore | null;
  /** Host only from here down. */
  members?: ExpressGroupAmount[];
  totalMinor?: number | null;
  deliveryFeeMinor?: number | null;
  location?: OrderPoint;
  dropoff?: OrderPoint | null;
  backupReceiver?: { name: string; phone: string } | null;
  cartId?: string | null;
};

/** What an invite link shows before joining. */
export type ExpressGroupInvite = {
  id: string;
  hostName: string;
  quoteStatus: string;
  people: number;
  closesAt: string;
  fulfillmentMode: FulfilmentMode;
};

export type ExpressGroupTracking = ExpressGroupTrackingCore & {
  me: ExpressGroupMe;
  ping: { lat: number; lng: number; accuracy: number | null; at: string; leg: string } | null;
  riderTracking: RiderTracking | null;
  deliveryMilestones: DeliveryMilestone[];
};

export type ExpressGroupSetup = {
  fulfillmentMode: FulfilmentMode;
  location: { lat: number; lng: number };
  dropoff?: { lat: number; lng: number; label: string };
  backupReceiver?: { name: string; phone: string };
  timeLimitMinutes: 15 | 30 | 60;
};

export type ExpressGroupPrepared = {
  group: ExpressGroup;
  cartId: string;
  confirmation: string;
  quote: ExpressQuote;
  shop: ExpressShop;
};

function groupPath(id: string, tail = ""): string {
  return `/express/groups/${encodeURIComponent(id)}${tail}`;
}

/** `GET /me/express-groups`. An API without groups answers 404. */
export async function listMyExpressGroups(): Promise<ExpressGroup[]> {
  const result = await request<{ groups: ExpressGroup[] }>("/me/express-groups");
  return result.groups ?? [];
}

/** `POST /express/groups`. The invite token is returned once. */
export async function createExpressGroup(body: ExpressGroupSetup): Promise<{ group: ExpressGroup; inviteToken: string }> {
  return request("/express/groups", { method: "POST", body: JSON.stringify(body) });
}

export async function getExpressGroupInvite(token: string): Promise<ExpressGroupInvite> {
  const result = await request<{ group: ExpressGroupInvite }>(`/express/groups/invites/${encodeURIComponent(token)}`);
  return result.group;
}

export async function joinExpressGroup(token: string): Promise<ExpressGroup> {
  const result = await request<{ group: ExpressGroup }>(`/express/groups/invites/${encodeURIComponent(token)}/join`, {
    method: "POST",
    body: "{}",
  });
  return result.group;
}

export async function getExpressGroup(id: string): Promise<ExpressGroup> {
  const result = await request<{ group: ExpressGroup }>(groupPath(id));
  return result.group;
}

/** Replaces the caller's own files; an empty list removes them all. */
export async function saveExpressGroupFiles(id: string, files: ExpressGroupFile[]): Promise<ExpressGroup> {
  const result = await request<{ group: ExpressGroup }>(groupPath(id, "/files"), {
    method: "PUT",
    body: JSON.stringify({ files }),
  });
  return result.group;
}

export async function leaveExpressGroup(id: string): Promise<void> {
  await request(groupPath(id, "/leave"), { method: "POST", body: "{}" });
}

export async function removeExpressGroupMember(id: string, userId: string): Promise<ExpressGroup> {
  const result = await request<{ group: ExpressGroup }>(groupPath(id, `/members/${encodeURIComponent(userId)}`), {
    method: "DELETE",
  });
  return result.group;
}

async function groupAction(id: string, action: "close" | "cancel", body: object = {}): Promise<ExpressGroup> {
  const result = await request<{ group: ExpressGroup }>(groupPath(id, `/${action}`), {
    method: "POST",
    body: JSON.stringify(body),
  });
  return result.group;
}

/** Opens checkout now and locks files and people. */
export function closeExpressGroup(id: string): Promise<ExpressGroup> {
  return groupAction(id, "close");
}

export function cancelExpressGroup(id: string): Promise<ExpressGroup> {
  return groupAction(id, "cancel");
}

/** Picks the shop (pickup: the host's pick) and prices the whole group. */
export async function prepareExpressGroup(id: string, supplierId: string | null): Promise<ExpressGroupPrepared> {
  return request(groupPath(id, "/prepare"), {
    method: "POST",
    body: JSON.stringify(supplierId ? { supplierId } : {}),
  });
}

/** The one payment for the whole group, with today's Express payment options. */
export async function checkoutExpressGroup(
  id: string,
  input: {
    confirmation: string;
    payment: { reference: string; proofFileId: string } | { method: "cash" } | null;
    artworkRights: ArtworkRightsBody | null;
    expectedMemberPerkMinor?: number;
    idempotencyKey?: string;
    approved?: ApprovedAmounts;
  },
): Promise<{ group: ExpressGroup; orderId: string }> {
  return request(groupPath(id, "/checkout"), {
    method: "POST",
    ...(input.idempotencyKey ? { headers: { "Idempotency-Key": input.idempotencyKey } } : {}),
    body: JSON.stringify(expressCheckoutBody(input)),
  });
}

export async function getExpressGroupTracking(id: string): Promise<ExpressGroupTracking> {
  return request<ExpressGroupTracking>(groupPath(id, "/tracking"));
}

export async function setExpressGroupPaidBack(id: string, userId: string, paidBack: boolean): Promise<ExpressGroup> {
  const result = await request<{ group: ExpressGroup }>(
    groupPath(id, `/members/${encodeURIComponent(userId)}/paid-back`),
    { method: "PATCH", body: JSON.stringify({ paidBack }) },
  );
  return result.group;
}

export async function decideExpressGroupShop(id: string, decision: "use" | "cancel"): Promise<ExpressGroup> {
  const result = await request<{ group: ExpressGroup }>(groupPath(id, "/shop-decision"), {
    method: "POST",
    body: JSON.stringify({ decision }),
  });
  return result.group;
}

/** Private participant feedback; the host's shop rating stays `POST /orders/:id/review`. */
export async function reviewExpressGroup(
  id: string,
  body: { qualityStars: number; speedStars: number; valueStars: number; riderStars?: number; comment?: string },
): Promise<ExpressGroupReview> {
  const result = await request<{ review: ExpressGroupReview }>(groupPath(id, "/review"), {
    method: "POST",
    body: JSON.stringify(body),
  });
  return result.review;
}

// ---------------------------------------------------------------------------
// Scan and copy (paper-original drop-off orders) — docs/SCAN_AND_COPY_API.md
// ---------------------------------------------------------------------------

export type ScanCopyOriginalSize = "a4" | "a3" | "a1" | "20x30" | "24x36" | "other";

export type ScanCopyStep = {
  key: "paid" | "dropoff" | "scanning" | "ready" | "returned" | (string & {});
  label: string;
  state: "done" | "current" | "upcoming" | (string & {});
};

export type ScanCopyCorrection = {
  id: string;
  status: "pending_client" | "awaiting_topup" | "applied" | "declined" | (string & {});
  reason?: string | null;
  fromSize: ScanCopyOriginalSize | (string & {});
  fromSizeLabel: string;
  fromSheets: number;
  toSize: ScanCopyOriginalSize | (string & {});
  toSizeLabel: string;
  toSheets: number;
  oldTotalMinor: number;
  newTotalMinor: number;
  differenceMinor: number;
  direction: "increase" | "decrease" | "none" | (string & {});
  changeRequestId?: string | null;
  refundRequestId?: string | null;
  refundStatus?: string | null;
  proposedAt?: string | null;
  answeredAt?: string | null;
  appliedAt?: string | null;
};

export type ScanCopyShopSummary = {
  supplierId: string;
  name: string;
  address: string;
  location: OrderPoint | null;
  hoursLabel: string | null;
  openUntil: string | null;
};

export type ScanCopyOrder = {
  isPaperOriginal: true;
  badge: "DROP-OFF" | (string & {});
  ticketLabel?: string;
  status:
    | "awaiting_payment"
    | "awaiting_dropoff"
    | "correction_pending"
    | "scanning_and_printing"
    | "ready"
    | "completed"
    | "cancelled"
    | (string & {});
  originalSize: ScanCopyOriginalSize | (string & {});
  originalSizeLabel: string;
  customWidthMm?: number | null;
  sheets: number;
  copies: number;
  totalPrints: number;
  printPaper: string;
  colour: "bw" | "colour" | (string & {});
  sides: "one" | "two" | (string & {});
  planType?: string | null;
  timingMode: "asap" | "scheduled" | (string & {});
  scheduledDate?: string | null;
  walletProvider?: string | null;
  paidAt?: string | null;
  dropOffDeadlineAt?: string | null;
  originalVerifiedAt?: string | null;
  originalReceivedAt?: string | null;
  readyAt?: string | null;
  readyBy?: string | null;
  originalReturned: boolean;
  originalReturnedAt?: string | null;
  originalReturnMethod?: string | null;
  returnInSamePackage?: boolean;
  scanDeletedAt?: string | null;
  pricing?: {
    sheets: number;
    copies: number;
    totalPrints: number;
    clientTotalMinor: number;
    deliveryFeeMinor: number;
  };
  pendingCorrection?: ScanCopyCorrection | null;
  corrections?: ScanCopyCorrection[];
  steps?: ScanCopyStep[];
  shop?: ScanCopyShopSummary | null;
  dropOffCode?: string | null;
  noDropOff?: {
    deadlineAt?: string | null;
    reminder1SentAt?: string | null;
    reminder2SentAt?: string | null;
    autoCancelledAt?: string | null;
    refundRequestId?: string | null;
  } | null;
  unclaimed?: {
    readyAt?: string | null;
    keepUntilAt?: string | null;
    reminder7SentAt?: string | null;
    reminder21SentAt?: string | null;
    retentionEndedNotifiedAt?: string | null;
  } | null;
};

export type ScanCopyShopMeta = {
  supplierServiceId: string;
  catalogItemId: string;
  maxScanWidthMm: number;
  hoursLabel: string | null;
  openUntil: string | null;
  readyNote: string;
  sheets: number;
  copies: number;
  totalPrints: number;
  clientItemSubtotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
};

export type ScanCopyShop = {
  supplierId: string;
  supplierServiceId: string;
  catalogItemId: string;
  verified: boolean;
  verificationLevel: "verified" | "starter" | (string & {});
  printerType: "shop" | (string & {});
  name: string;
  address: string;
  location: OrderPoint | null;
  hoursLabel: string | null;
  openUntil: string | null;
  distanceMeters: number;
  distanceZone: { key: string; label: string } | null;
  zone: { code: "A" | "B" | "C" | null; key: string; label: string } | null;
  deliveryFeeMinor: number | null;
  walkingTimeMinutes: number | null;
  maxScanWidthMm: number;
  isOpenNow: boolean;
  selectable: boolean;
  rating: { average: number; count: number } | null;
  jobsAhead: number;
  readyNote: string;
  quote: {
    status: string;
    sheets: number;
    copies: number;
    totalPrints: number;
    clientItemSubtotalMinor: number;
    deliveryFeeMinor: number;
    totalMinor: number;
  };
  price: {
    printingMinor: number;
    deliveryFeeMinor: number;
    totalMinor: number;
  };
};

export type ScanCopyShopsBody = {
  originalSize: ScanCopyOriginalSize;
  customWidthMm?: number | null;
  sheets: number;
  copies: number;
  printPaper: string;
  colour: "bw" | "colour";
  sides: "one" | "two";
  planType?: string | null;
  fulfillmentMode: "pickup" | "delivery";
  location: { lat: number; lng: number; label?: string };
  dropoff?: { lat: number; lng: number; label: string } | null;
  scheduledDate?: string | null;
  timingMode: "asap" | "scheduled";
  sort?: "nearest" | "cheapest" | "top_rated";
};

export type ScanCopyShopsRead = {
  shops: ScanCopyShop[];
  timingMode: "asap" | "scheduled";
  scheduledDate: string | null;
  originalSize: ScanCopyOriginalSize;
  originalSizeLabel: string;
  sheets: number;
  copies: number;
};

export type CreateScanCopyOrderBody = ScanCopyShopsBody & {
  supplierId: string;
  expectedTotalMinor?: number;
  note?: string;
  payment?: {
    method: "qr_manual";
    reference: string;
    proofFileId: string;
    walletProvider?: string;
  } | null;
  artworkRights?: ArtworkRightsBody | null;
};

export async function readScanCopyShops(
  body: ScanCopyShopsBody,
  signal?: AbortSignal,
): Promise<ScanCopyShopsRead> {
  return request<ScanCopyShopsRead>("/scan-copy/shops", {
    method: "POST",
    body: JSON.stringify(body),
    signal,
  });
}

export async function createScanCopyOrder(
  body: CreateScanCopyOrderBody,
  idempotencyKey?: string,
): Promise<{ order: Order }> {
  return request<{ order: Order }>("/scan-copy/orders", {
    method: "POST",
    ...(idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : {}),
    body: JSON.stringify(body),
  });
}

export async function respondScanCopyCorrection(
  orderId: string,
  body: {
    correctionId: string;
    expectedVersion?: number;
    decision: "approve" | "decline";
  },
): Promise<{ order: Order }> {
  return request<{ order: Order }>(`/orders/${encodeURIComponent(orderId)}/scan-copy/correction/respond`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** One counted scan. Rechecking the result never increments the counter. */
export function resolveShopCode(code: string, scan: boolean) {
  const path = "/shop-codes/" + encodeURIComponent(code);
  return request<import("./shopCode").ShopResolution>(
    scan ? path + "/scan" : path, scan ? { method: "POST" } : {}, { requireAuth: true },
  );
}
