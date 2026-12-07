import { acceptWindowWords } from "@/lib/express";
import {
  recoveryAwaitsPaymentCheck,
  recoveryIsExpress,
  SHOP_RECOVERY_ACCEPT_NOTE,
  shopRecoveryAcceptNote,
  shopRecoveryNextAction,
  shopRecoveryWaitingOn,
} from "@/lib/shopRecovery";
import { NO_MATCH_RECOVERY, OFFER_RECOVERY, shopCancelledExpressOrder } from "@/test/expressShopRecovery";

// gg-e2e-dev-run-e C1: the shop cancelled while Operations still had the QR
// receipt. gridgo-api refuses both the new shop and the refund until the
// receipt is decided (`payments.initial.status === "pending_confirmation"`),
// so nothing may offer them as if they worked.
describe("a recovery that waits on Operations' payment check (C1)", () => {
  it("reads the wait from the order's own initial payment", () => {
    expect(recoveryAwaitsPaymentCheck(shopCancelledExpressOrder(OFFER_RECOVERY))).toBe(true);
    const confirmed = shopCancelledExpressOrder(OFFER_RECOVERY, {
      payments: { initial: { status: "confirmed", amountMinor: 4350 } },
    } as never);
    expect(recoveryAwaitsPaymentCheck(confirmed)).toBe(false);
    expect(recoveryAwaitsPaymentCheck({ payments: undefined })).toBe(false);
  });

  it("asks the client for nothing on Home, and says GRIDGO is checking the payment", () => {
    for (const recovery of [OFFER_RECOVERY, NO_MATCH_RECOVERY]) {
      const order = shopCancelledExpressOrder(recovery);
      expect(shopRecoveryNextAction(order)).toBeNull();
      expect(shopRecoveryWaitingOn(order)).toMatch(/GRIDGO is checking your payment/);
    }
  });

  it("asks for the choice again once Operations has decided", () => {
    const order = shopCancelledExpressOrder(OFFER_RECOVERY, {
      payments: { initial: { status: "confirmed", amountMinor: 4350 } },
    } as never);
    expect(shopRecoveryNextAction(order)?.title).toBe("Choose the new shop or a refund");
    expect(shopRecoveryWaitingOn(order)).toBeNull();
  });
});

// C7: "confirms within an hour" sat beside a 60-second timer. The card on an
// Express order cannot know the new shop's window (GRIDGO starts it from live
// settings when the client accepts), so it gives no duration at all.
describe("the new shop's accept time (C7)", () => {
  it("says the window in plain words", () => {
    expect(acceptWindowWords(60)).toBe("1 minute");
    expect(acceptWindowWords(120)).toBe("2 minutes");
    expect(acceptWindowWords(90)).toBe("90 seconds");
    expect(acceptWindowWords(45)).toBe("45 seconds");
  });

  it("names no duration on an Express recovery", () => {
    const note = shopRecoveryAcceptNote(null, true);
    expect(note).toBe("Same item, same specs, same price. The new shop is asked to accept, then printing starts.");
    expect(note).not.toMatch(/hour|minute|second/);
    expect(recoveryIsExpress(shopCancelledExpressOrder(OFFER_RECOVERY))).toBe(true);
    expect(recoveryIsExpress({ expressOrder: null })).toBe(false);
  });

  it("keeps the shop's opening hour for a regular order", () => {
    expect(shopRecoveryAcceptNote(null, false)).toBe(SHOP_RECOVERY_ACCEPT_NOTE);
  });
});
