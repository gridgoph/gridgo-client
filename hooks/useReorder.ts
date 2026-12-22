import { useCallback, useState } from "react";
import { useRouter } from "expo-router";

import { beginPrintJob, whenHref } from "@/hooks/useStartPrintJob";
import * as api from "@/lib/api";
import { asksHowSoon, howSoonHref } from "@/lib/howSoon";
import { artworkCheckFailure } from "@/lib/artworkUpload";
import { newJobTicket, ticketIsCurrent, type JobTicket } from "@/lib/jobTicket";
import {
  reorderAnswers,
  reorderArtworkFileIds,
  reorderFulfilment,
  reorderLine,
  reorderTarget,
  type ReorderTarget,
} from "@/lib/reorder";
import { startingDraft } from "@/lib/orderDraft";
import { oneOrderOn, oneStart } from "@/lib/oneOrder";
import { printForFile } from "@/lib/productionSpecs";
import { useBasketGroupTarget } from "@/store/basketGroup";
import { useHowSoon } from "@/store/howSoon";
import { useJobFulfilment } from "@/store/jobFulfilment";
import { useListingDraft } from "@/store/listingDraft";
import { reorderRequest } from "@/store/oneOrders";
import { useOrderResume } from "@/store/orderResume";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";
import { useReorderJob, type ReorderFile } from "@/store/reorderJob";

/**
 * The catalogue is read only for an old-shape order, and the tree comes through
 * GRIDGO's read so a code newer than the phone's copy is still found.
 */
async function findTarget(order: api.Order): Promise<ReorderTarget | null> {
  const catalog = order.productId ? await api.listCatalog().catch(() => []) : [];
  const tree = await api.getProductCategories().catch(() => api.productCategoriesNow());
  return reorderTarget(order, tree, catalog);
}

/**
 * The artwork comes along only while GRIDGO still keeps it: a file past its
 * retention, deleted, or one that failed its check is left off, and the Artwork
 * step asks for it as it does on any job. Read behind the navigation, so a tap
 * never waits on it.
 */
async function keptArtwork(order: api.Order): Promise<ReorderFile[]> {
  const files = await Promise.all(reorderArtworkFileIds(order).map((id) => api.getFile(id).catch(() => null)));
  return files.flatMap((file) =>
    file && file.state === "ready" && file.purpose === "artwork" && !artworkCheckFailure(file.artworkCheck)
      ? [{ fileId: file.fileId, name: file.originalFilename, contentType: file.detectedContentType }]
      : [],
  );
}

/**
 * Repeat a past job: the current order flow, started the way any new print
 * starts (`useStartPrintJob`), with the product known and what still applies
 * carried along (`lib/reorder.ts`). It joins an open basket like a new print
 * does, and when nothing says which product it was, the client chooses.
 * Document printing asks "How soon do you need it?" first, like any new
 * document order; "Plan it for later" continues this prepared job, and "As soon
 * as possible" opens Express with its files and settings.
 *
 * The "+" sheet and the Orders tab both reorder through here.
 */
export function useReorder() {
  const router = useRouter();
  const ownerId = useSession((s) => s.user?.id ?? null);
  const generation = useReorderJob((s) => s.generation);
  const [choice, setChoice] = useState<{ order: api.Order; ticket: JobTicket } | null>(null);

  const reorder = useCallback(
    async (order: api.Order) => {
      // The newest tap wins, a double tap included. The hook's screen may be
      // gone when the lookup lands, so the launch answers to its ticket.
      const ticket = newJobTicket();
      const requestId = reorderRequest(order.id);
      if (requestId) {
        router.push({ pathname: "/services", params: { requestId, one: "1", repeat: order.id } });
        return;
      }
      if ((order.productionItems?.length ?? 0) > 1) {
        setChoice({ order, ticket });
        return;
      }
      const target = await findTarget(order);
      if (!ticketIsCurrent(ticket)) return;
      if (!target) {
        router.push("/request/category");
        return;
      }
      if (oneOrderOn(usePlatformSettings.getState().settings)) {
        const start = oneStart(target.category, target.subcategory);
        const owner = useSession.getState().user?.id;
        // Documents and plans keep their files. GRIDGO names no product for the rest, so the client picks it.
        if (start.product && owner) {
          useOrderResume.getState().prepare(owner, startingDraft(
            { category: start.category, product: start.product, name: order.title }, reorderArtworkFileIds(order)));
          router.push({ pathname: "/services", params: { category: start.category, resume: "1" } });
        } else router.push({ pathname: "/services", params: start });
        return;
      }
      useBasketGroupTarget.getState().clear();
      // Answers left on a sheet by an earlier job must not outrank this order's.
      useListingDraft.getState().clear();
      beginPrintJob(target);
      useJobFulfilment.getState().set(reorderFulfilment(order));
      const jobId = useReorderJob.getState().start({
        subcategory: target.subcategory,
        answers: reorderAnswers(order),
        files: null,
        prints: reorderArtworkFileIds(order).map((fileId) => ({
          fileId,
          setting: printForFile(order.expressOrder?.printSettings, fileId) ?? null,
        })),
        lineId: null,
        artworkNote: null,
      });
      void keptArtwork(order).then((files) => useReorderJob.getState().update(jobId, { files }));
      if (asksHowSoon(target.category, target.subcategory)) {
        useHowSoon.getState().open(target);
        router.push(howSoonHref());
      } else {
        router.push(whenHref(target));
      }
    },
    [router],
  );

  const picker = choice && choice.ticket.ownerId === ownerId && choice.ticket.generation === generation ? {
    order: choice.order,
    onClose: () => setChoice(null),
    onChoose: (item: api.ProductionItem) => {
      setChoice(null);
      if (ticketIsCurrent(choice.ticket) && choice.order.productionItems?.includes(item)) {
        void reorder(reorderLine(choice.order, item));
      }
    },
  } : null;

  return { reorder, picker };
}
