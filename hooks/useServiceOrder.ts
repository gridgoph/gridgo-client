import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { useAppActive } from "@/hooks/useAppActive";

import * as api from "@/lib/api";
import { canChoose, isListing, listingDetails, newJob, reviseJob } from "@/lib/oneOrder";
import * as flow from "@/lib/serviceOrderApi";
import {
  activeDeal,
  agreedPayment,
  agreementApproval,
  agreementScope,
  canReply,
  canSend,
  dateInput,
  dealExpired,
  editable,
  matchingShops,
  orderFlowOn,
  orderedQuantity,
  paymentMethods,
  serviceRate,
  shopAvailable,
  startJob,
  type Deal,
  type Job,
  type PrintService,
  type Proposal,
  type Shop,
} from "@/lib/serviceOrder";
import { defaultPlaceDeps, resolveDefaultPlace, type DefaultPlaceSpot } from "@/lib/expressPlace";
import { approvalDevice, approvalErrorMessage, approvalIsStale } from "@/lib/approvalProof";
import { CASH_BARRED_REASON } from "@/lib/cash";
import { apiErrorCode } from "@/lib/whoPrints";
import { needsReplacementAcknowledgement } from "@/lib/expressReplacement";
import { approvalStatus, useApproval } from "@/store/approval";
import { artworkRightsPayload, useArtworkRights } from "@/store/artworkRights";
import { userFacingError } from "@/lib/copy";
import { canonicalCategoryCode } from "@/lib/productCategories";
import { liveGeneration } from "@/lib/live";
import { PREVIEW_POLL_LIMIT, PREVIEW_STALLED, waitForPreviewPoll } from "@/store/express";
import { useSession } from "@/store/session";
import { usePlatformSettings } from "@/store/platformSettings";
import { useShopProfiles } from "@/store/shopProfiles";

type Step = "services" | "files" | "preview" | "map" | "big" | "payment";
type Selection = { shop: Shop; proposal: Proposal };
type Match = { job: Job; shops: Shop[]; place: DefaultPlaceSpot | null };

function sameRequest(prior: Deal, next: Deal) {
  return next.id === prior.id && next.supplierId === prior.supplierId && next.version >= prior.version;
}

export type Flow = ReturnType<typeof useServiceOrder>;

/** One mounted route owns the draft. Files, map pins and messages never go into navigation or storage. */
export function useServiceOrder(category: string, settings: api.PlatformSettings, requestId?: string, unified = false) {
  const router = useRouter();
  const foreground = useAppActive();
  const [step, go] = useState<Step>("services");
  const [services, setServices] = useState<PrintService[] | null>(null);
  const [requests, setRequests] = useState<flow.PendingRequest[]>([]);
  const [limits, setLimits] = useState<Awaited<ReturnType<typeof flow.limits>>>([]);
  const [retry, reload] = useState(0);
  const [job, setJob] = useState<Job | null>(null);
  const [bigForm, saveBigForm] = useState<{ need: string; qty: string; date: string; original: Job } | null>(null);
  const [match, setMatch] = useState<Match | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [selection, select] = useState<Selection | null>(null);
  const [sheet, showSheet] = useState(false);
  const [trigger, setTrigger] = useState<api.BigOrderTrigger | null>(null);
  const [received, setDeal] = useState<Deal | null>(null);
  const now = useServerDeadlineNow(received?.expiresAt);
  const deal: Deal | null = received && activeDeal(received) && dealExpired(received, now)
    ? { ...received, status: "expired", payment: undefined }
    : received;
  const [editing, setEditing] = useState(false);
  const [beforeEdit, saveOriginal] = useState<{ match: Match | null; job: Job; selection: Selection } | null>(null);
  const [error, setError] = useState("");
  const [checkoutResult, setCheckoutResult] = useState<{ orderId: string; express: boolean; receipt: boolean } | null>(null);
  // A request read can confirm checkout after a lost response. It doesn't say how the client paid.
  const placed = useMemo(() => {
    if (checkoutResult) return checkoutResult;
    if (!received?.orderId) return null;
    return { orderId: received.orderId, express: !!job?.service.express, receipt: false };
  }, [checkoutResult, received?.orderId, job?.service.express]);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [approved, approve] = useState(false);
  const [owner] = useState(liveGeneration);
  const mounted = useRef(false);
  const lock = useRef(false);
  const origin = useRef<DefaultPlaceSpot | null>(null);
  const last = useRef({ body: "", key: "" });
  const big = settings.bigOrders?.enabled === true;
  const current = () => mounted.current && owner === liveGeneration();

  useEffect(() => {
    if (placed && owner === liveGeneration())
      router.replace({
        pathname: placed.express ? "/express/order/[id]" : "/order/[id]",
        params: { id: placed.orderId, ...(placed.receipt ? { receipt: "1" } : {}) },
      });
  }, [placed, owner, router]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      useShopProfiles.getState().reset();
    };
  }, []);

  // A big order opened with the older flow off has no service list to read.
  const noServices = !!requestId && !orderFlowOn(settings);
  useEffect(() => {
    if (unified || step !== "services" || noServices) return;
    let active = true;
    flow
      .services(canonicalCategoryCode(category))
      .then((rows) => {
        if (active) {
          setServices(rows.services);
          setRequests(rows.requests ?? []);
        }
      })
      .catch(() => {
        if (active) setError("Services couldn’t load. Try again or use the existing order flow.");
      });
    if (big)
      void flow
        .limits()
        .then((rows) => {
          if (active) setLimits(rows);
        })
        .catch(() => {
          // The hint is optional. Continue always checks the live limit before showing shops.
        });
    return () => {
      active = false;
    };
  }, [big, category, noServices, retry, step, unified]);

  const limit = big ? limits.find((l) => l.serviceId === job?.service.serviceId)?.bigOrderLimit : null;
  const quantity = job && orderedQuantity(job);
  const over = !!(limit && quantity && quantity >= limit.quantity);
  const shops = match && match.job === job ? match.shops : null;

  const quoteController = useRef<AbortController | null>(null);
  const readMatch = useCallback(
    async (draft: Job, refresh = false) => {
      quoteController.current?.abort();
      setPreparing(false);
      if (!refresh) setMatch(null);
      setError("");
      const controller = new AbortController();
      quoteController.current = controller;
      const active = () => mounted.current && !controller.signal.aborted && owner === liveGeneration();
      try {
        if (!origin.current) {
          const where = await resolveDefaultPlace(true, defaultPlaceDeps(api.listAddresses), active);
          if (!active()) return;
          if ("place" in where) origin.current = where.place;
        }
        const place = origin.current;
        let result = await flow.quotes(draft, place, controller.signal);
        if (!active()) return;
        // A pending preview comes with an empty list. It is not a no-match answer.
        for (let attempt = 1; result.previewPending === true; attempt++) {
          if (attempt >= PREVIEW_POLL_LIMIT) {
            setError(PREVIEW_STALLED);
            return;
          }
          setPreparing(true);
          await waitForPreviewPoll(controller.signal);
          if (!active()) return;
          result = await flow.quotes(draft, place, controller.signal);
          if (!active()) return;
        }
        const rows = matchingShops(draft, result.shops);
        setMatch({ job: draft, shops: rows, place });
        return rows;
      } catch {
        if (active()) setError("Shop prices couldn’t load. Try again.");
      } finally {
        if (mounted.current && owner === liveGeneration() && quoteController.current === controller) setPreparing(false);
      }
    },
    [owner],
  );

  useEffect(() => {
    if (unified || step !== "preview" || !job || !quantity || !foreground) return;
    const timer = over ? null : setTimeout(() => void readMatch(job), 350);
    return () => {
      if (timer) clearTimeout(timer);
      quoteController.current?.abort();
    };
  }, [step, job, quantity, over, retry, readMatch, foreground, unified]);

  const checkingAnswer = received?.status === "waiting" && received.priceMode === "fixed" &&
    !!job?.service.express && deal?.status === "expired";
  const wasActive = useRef(foreground);
  useEffect(() => {
    const resumed = foreground && !wasActive.current;
    wasActive.current = foreground;
    // Keep checking the last server version. A shop may have accepted just
    // before expiry, starting a different deadline while this phone was away.
    const deal = received;
    if (
      !foreground ||
      paused ||
      placed ||
      !deal ||
      (!editable(deal) && !(deal.status === "agreed" && (sheet || step === "payment"))) ||
      busy ||
      editing ||
      (step !== "map" && step !== "payment")
    )
      return;
    let active = true;
    let reading = false;
    const poll = async () => {
      if (lock.current || reading || owner !== liveGeneration()) return;
      reading = true;
      try {
        const result = await flow.readDeal(deal.id);
        if (active && owner === liveGeneration() && !lock.current && sameRequest(deal, result.deal)) {
          if (
            result.deal.orderId ||
            result.deal.version > deal.version ||
            result.deal.status !== deal.status ||
            (result.deal.payment && !deal.payment)
          ) {
            setDeal(result.deal);
          }
          setError((previous) => (previous === "Waiting for an update. Reconnecting…" ? "" : previous));
        }
      } catch (error) {
        if (active && owner === liveGeneration()) {
          if (apiErrorCode(error) === "not_found") setPaused(true);
          else setError("Waiting for an update. Reconnecting…");
        }
      } finally {
        reading = false;
      }
    };
    if (resumed || checkingAnswer) void poll();
    const timer = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [received, busy, editing, step, foreground, sheet, owner, placed, paused, checkingAnswer]);

  // Choose the key only after all evidence is ready. Retrying the exact
  // same submission must keep its key, even after a lost checkout response.
  function keyFor(body: object) {
    const signature = JSON.stringify(body);
    if (last.current.body !== signature) last.current = { body: signature, key: api.newIdempotencyKey() };
    return last.current.key;
  }

  async function run(send: () => Promise<void>) {
    if (lock.current || placed || paused || !current()) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await send();
      last.current.body = "";
      return true;
    } catch (failure) {
      if (!current()) return;
      const code = apiErrorCode(failure);
      if (unified && step === "big" && code === "not_found") {
        // Ask whether the whole flow went off. If it did, the order pauses.
        await usePlatformSettings.getState().load({ refresh: true }).catch(() => undefined);
        if (!current()) return;
        return setError("GRIDGO can’t take this big order right now. Return to Preview to lower the quantity.");
      }
      if (code === "not_found") return setPaused(true);
      if (unified && step === "big") {
        if (code === "order_flow_target_changed") return setError("The quantity no longer needs GRIDGO review. Return to Preview to choose a shop.");
        if (code === "invalid_measurement" || code === "size_confirmation_required") return setError("Return to Preview to check and confirm your print size.");
      }
      const approval = approvalErrorMessage(code);
      const replacement = code === "express_file_replacement_acknowledgement_required";
      const paymentError = replacement ? "Tick the rule about changing your file, then try again."
        : code === "cash_client_barred" ? CASH_BARRED_REASON : approval;
      if (step === "payment" && paymentError && !approvalIsStale(code)) {
        setError(paymentError);
        if (replacement || code === "approval_proof_required")
          void usePlatformSettings.getState().load({ refresh: true }).catch(() => undefined);
        return;
      }
      if (deal && failure instanceof api.ApiError && failure.status === 409) {
        // The write lock prevents another checkout while we check for an existing order.
        const result = await flow.readDeal(deal.id).catch((error) => {
          if (current() && apiErrorCode(error) === "not_found") setPaused(true);
          return null;
        });
        if (!current()) return;
        if (result && sameRequest(deal, result.deal)) {
          setDeal(result.deal);
          if (result.deal.orderId) return;
          setError("The request changed. Review the latest reply before continuing.");
        } else {
          setDeal({ ...deal, payment: undefined });
          setError("Waiting for an update. Reconnecting…");
        }
        if (editing) cancelEdit();
        go("map");
        showSheet(true);
        return;
      }
      setError(approval ?? userFacingError(failure, "Couldn’t confirm that. Please try again."));
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }

  // Admin can answer hours after submission. Reopen the owned request without
  // persisting artwork, chat, prices or shop identity on a shared phone.
  function resume(id: string) {
    void run(async () => {
      const { request, deal } = await flow.readDeal(id, true);
      if (!current()) return;
      if (deal.id !== id || !request || deal.supplierId !== (request.selection?.shop.supplierId ?? null)) throw new Error();
      setJob(request.job);
      select(request.selection);
      setMatch({ job: request.job, shops: request.selection ? [request.selection.shop] : [], place: null });
      setDeal(deal);
      setEditing(false);
      go("map");
      showSheet(true);
    });
  }

  useEffect(() => {
    if (requestId) resume(requestId);
    // ServiceRoute keys this draft by category and request. A re-render must
    // never reopen the sheet the client just dismissed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);

  // A local timeout can race acceptance. Only offer a replacement once
  // GRIDGO confirms expiry, and refresh availability even for resumed jobs.
  const expiredExpress = received?.status === "expired" && received.priceMode === "fixed" &&
    !!received.supplierId && !!job?.service.express;
  useEffect(() => {
    if (!expiredExpress || !job || !foreground || paused || step !== "map") return;
    void readMatch(job, true);
    return () => quoteController.current?.abort();
  }, [expiredExpress, job, foreground, paused, step, readMatch]);
  const nextShop = expiredExpress ? shops?.find((s) => s.supplierId !== received.supplierId && shopAvailable(s)) : null;

  function clearLimitHint() {
    if (over) setLimits((rows) => rows.filter((row) => row.serviceId !== job?.service.serviceId));
  }

  function cancelPreparation() {
    if (!preparing) return;
    quoteController.current?.abort();
    setPreparing(false);
    // The live check already cleared this limit. An edit must fetch fresh prices.
    clearLimitHint();
  }

  function change(next: Job) {
    if (lock.current && !preparing) return;
    cancelPreparation();
    setError("");
    approve(false);
    setJob(unified && job ? reviseJob(job, next) : next);
  }

  function pick(service: PrintService, box?: string) {
    if (lock.current || !(unified ? canChoose(service) : serviceRate(category, service))) return;
    change(unified ? newJob(service, box) : startJob(service));
    select(null);
    setDeal(null);
    setTrigger(null);
    setEditing(false);
    go("files");
  }

  function open(shop: Shop) {
    if (busy || checkingAnswer || !shops?.includes(shop)) return;
    if (selection?.shop.supplierId !== shop.supplierId) {
      if (activeDeal(deal)) {
        setError("You already sent this request. Open that shop to see its reply.");
        return;
      }
      select({ shop, proposal: { date: dateInput(shop.readyAt), addressId: null } });
      setDeal(null);
    }
    setError("");
    showSheet(true);
  }

  function cancelEdit() {
    if (beforeEdit) {
      setMatch(beforeEdit.match);
      setJob(beforeEdit.job);
      select(beforeEdit.selection);
    }
    saveOriginal(null);
    setEditing(false);
  }

  function closeSheet() {
    // Sheet also calls onClose after a programmatic hide, including a trip to Saved places.
    if (!sheet || lock.current) return;
    if (editing && deal) cancelEdit();
    setError("");
    showSheet(false);
  }

  function beginEdit() {
    if (lock.current || (deal && !editable(deal))) return;
    if (job && selection && !editing) saveOriginal({ match, job, selection });
    setEditing(!!selection);
  }

  function edit(to: "files" | "preview") {
    if (busy || checkingAnswer || deal?.status === "agreed") return;
    if (deal && !activeDeal(deal)) {
      // A resumed request only has its original shop. Requote before choosing a new one.
      setDeal(null);
      select(null);
      setMatch(null);
      setEditing(false);
      saveOriginal(null);
      approve(false);
      setError("");
    } else beginEdit();
    showSheet(false);
    go(to);
  }

  function findShops() {
    if (!job || (!job.service.express && !approved) || !quantity || lock.current) return;
    void run(async () => {
      const hit = big ? await flow.checkLimit(job) : null;
      if (!current()) return;
      setTrigger(hit);
      if (hit) return;
      // A raised limit can invalidate the hint which skipped the preview quote.
      const available = over ? await readMatch(job) : shops;
      if (!current()) return;
      if (available === undefined) return;
      clearLimitHint();
      if (!available?.length) return setError("No shops match yet. Check your file and quantity.");
      if (selection) {
        const updated = available.find((s) => s.supplierId === selection.shop.supplierId);
        if (!updated && deal) return setError("This shop can’t print the changes. Adjust the file or quantity.");
        select(updated ? { ...selection, shop: updated } : null);
        if (!deal) setEditing(false);
        showSheet(!!updated);
      }
      go("map");
    });
  }

  function submit(target: flow.Submission, draft = job) {
    if (!draft || !orderedQuantity(draft) || (deal && (!editing || !editable(deal)))) return;
    if (target.target === "admin" && !big) return setError("Big orders are unavailable. Return to Preview.");
    if (
      target.target === "shop" &&
      (!selection || target.supplierId !== selection.shop.supplierId || !canSend(selection.shop, target))
    )
      return;
    void run(async () => {
      // The simple limit check only knows catalogue IDs. For a Preview
      // listing the Admin endpoint rechecks the selected box and piece count.
      const listing = unified && target.target === "admin" && isListing(draft);
      if (big && !listing) {
        const hit = await flow.checkLimit(draft);
        if (!current()) return;
        if (target.target === "admin" && !hit) return setError("Below the limit. Return to Preview to choose a shop.");
        if (target.target === "shop" && hit) {
          showSheet(false);
          go("preview");
          setTrigger(hit);
          return;
        }
      }
      const submission = listing ? { ...target, ...listingDetails(draft) } : target;
      const key = keyFor({ target: submission, draft: flow.jobBody(draft), replaces: deal?.id, version: deal?.version });
      const result = await flow.submit(draft, submission, deal, key);
      if (!current()) return;
      if (result.deal.supplierId !== (target.target === "shop" ? target.supplierId : null)) throw new Error();
      if (target.target === "admin") select(null);
      saveBigForm(null);
      setJob(draft);
      setDeal(result.deal);
      saveOriginal(null);
      setEditing(false);
      go("map");
      showSheet(true);
    });
  }

  async function reply(action: flow.Reply) {
    if (
      !deal ||
      !job ||
      editing ||
      !canReply(deal, job, action.action, action.action === "message" ? undefined : action.offerId)
    )
      return;
    return run(async () => {
      const key = keyFor({ id: deal.id, version: deal.version, action });
      const result = await flow.reply(deal, action, key);
      if (!sameRequest(deal, result.deal)) throw new Error();
      if (current()) setDeal(result.deal);
    });
  }

  function checkout(method: "qr" | "cash", reviewed?: string, acknowledged = false) {
    if (!deal || !job || editing) return;
    const payment = agreedPayment(deal);
    const isExpress = !!job.service.express;
    if (!payment || !paymentMethods(payment, settings, useSession.getState().user, isExpress).includes(method)) return;
    const confirmation = job.service.express ? payment.expressConfirmation : undefined;
    if (job.service.express && (!confirmation?.trim() || confirmation !== reviewed)) return;
    const acknowledgeReplacement = isExpress && method === "cash" && needsReplacementAcknowledgement(settings);
    if (acknowledgeReplacement && !acknowledged) return;

    const scope = agreementScope(deal);
    if (!useArtworkRights.getState().agreed[scope]) return;
    const proof = agreementApproval(settings, category);
    const draft = useApproval.getState().drafts[scope];
    if (proof && approvalStatus(draft, proof, scope) !== "given") return;

    void run(async () => {
      const artworkRights = await artworkRightsPayload();
      const approval: api.ApprovalBody | undefined = proof ? {
        accepted: true,
        method: proof,
        ...(proof === "drawn" ? { signatureFileId: await useApproval.getState().signatureFileId(scope) } : {}),
        device: await approvalDevice(),
      } : undefined;
      // Loading the policy or uploading ink can outlast the payment window.
      if (!current() || dealExpired(deal)) return;
      const evidence = { confirmation, acknowledgeReplacement, artworkRights, approval };
      const key = keyFor({ scope, method, evidence });
      const { orderId, express } = await flow.checkout(deal, method, key, evidence);
      if (!orderId || typeof express !== "boolean") throw new Error();
      if (current()) setCheckoutResult({ orderId, express, receipt: express && method === "qr" });
    });
  }

  function back() {
    if (busy && !preparing) return;
    cancelPreparation();
    setError("");
    if (sheet) return closeSheet();
    if (step === "payment") {
      showSheet(true);
      return go("map");
    }
    if (step === "map" && deal && !editing) {
      if (activeDeal(deal)) return router.back();
      return edit("preview");
    }
    if (step === "files" && bigForm) {
      setJob(bigForm.original);
      return go("big");
    }
    if (step === "big") saveBigForm(null);
    if (editing && (step === "files" || step === "preview") && selection) {
      cancelEdit();
      go("map");
      showSheet(true);
      return;
    }
    if (step !== "services") go(step === "files" ? "services" : step === "preview" ? "files" : "preview");
    else router.back();
  }

  return {
    category,
    unified,
    restoreJob: setJob,
    paused,
    nextShop,
    checkingAnswer,
    services,
    requests,
    resume,
    settings,
    job,
    step,
    go,
    pick,
    change,
    back,
    // A raised limit can start page polling inside findShops. Keep Preview editable while it waits.
    busy: busy && !preparing,
    uploading,
    setUploading,
    error,
    setError,
    retry: () => {
      setError("");
      reload((n) => n + 1);
    },
    bigForm,
    saveBigForm,
    limit,
    over: over && !preparing,
    trigger,
    setTrigger,
    shops,
    preparing,
    place: match?.place ?? null,
    approved,
    approve,
    findShops,
    selection,
    select,
    sheet,
    showSheet,
    closeSheet,
    open,
    deal,
    placed,
    edit,
    editing,
    beginEdit,
    submit,
    reply,
    checkout,
  };
}
