import * as api from "@/lib/api";
import { expressChatFrom, expressMessageFrom } from "@/lib/expressChat";
import type { Order } from "@/lib/api";
import { OPEN_CHAT } from "@/test/expressChatHarness";
import { STARTED_LINE, offerLine } from "@/test/priceDiscussionFixtures";

/**
 * The chat and order reads for a price discussion screen test. The test file
 * mocks `@/lib/api` (getOrder, getExpressShopChat, respondExpressPriceOffer,
 * rerouteExpress, cancelExpressRequest) before calling this.
 */
export function serveDiscussion(order: Order, { card = true, chatStatus = "open" }: { card?: boolean; chatStatus?: string } = {}) {
  const discussion = order.expressOrder?.priceDiscussion ?? null;
  jest.mocked(api.getOrder).mockResolvedValue(order);
  jest.mocked(api.getExpressShopChat).mockResolvedValue({
    chat: expressChatFrom({ ...OPEN_CHAT, status: chatStatus, priceDiscussion: discussion }),
    messages: [STARTED_LINE, ...(card && discussion?.offer ? [offerLine(discussion.offer)] : [])].flatMap((row) => expressMessageFrom(row) ?? []),
    nextAfter: null,
  });
}
