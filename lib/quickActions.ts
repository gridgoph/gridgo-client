/**
 * What the yellow "+" opens (client#335): one sheet of the things a client
 * starts from anywhere in the app.
 *
 * Pure. The sheet draws this list as it comes; an action that cannot be used
 * right now stays on the list, disabled, with the reason in place of its
 * description — a row that comes and goes is a menu nobody can learn.
 *
 * Chat is GRIDGO's own support desk, never a shop: clients never talk to a
 * print shop (`lib/gridgoOffice.ts`).
 */

import type { HomeActiveOrder, HubSchedule } from "@/lib/api";
import { gridgoHoursNow } from "@/lib/gridgoHours";
import { activeOrderHeadline } from "@/lib/homeSummary";
import { clockLabel } from "@/lib/hubPickup";
import { QUOTES_ROUTE } from "@/lib/quoteRequests";

export type QuickActionKey = "scan" | "start" | "chat" | "track" | "reorder" | "quote" | "report" | "missions";

export type QuickAction = {
  key: QuickActionKey;
  title: string;
  /** The line under the title — or, when disabled, why. */
  detail: string;
  /** Where a tap goes. Reorder has none: it reads the past order first. */
  href: string | null;
  /** Null when the action can be used now. */
  disabledReason: string | null;
  /** A count beside the title ("2 new"). */
  badge: string | null;
  /** A reward tag ("+₱15 REWARD"). */
  tag: string | null;
};

export type QuickActionsInput = {
  scan?: boolean;
  startHref: string;
  chatUnread: number;
  /** GRIDGO's hours, read through `supportHoursLine`. */
  supportLine: string;
  activeOrder: HomeActiveOrder | null;
  reorderTitle: string | null;
  /** "₱15" while a confirmed bug report would still earn the tester's voucher. */
  bugReward: string | null;
  missions: { done: number; total: number } | null;
};

export const CHAT_ROUTE = "/chat";
export const REPORT_ROUTE = "/report-problem";
export const MISSIONS_ROUTE = "/founding-tester";

function action(fields: Omit<QuickAction, "badge" | "tag" | "disabledReason"> & Partial<QuickAction>): QuickAction {
  return { badge: null, tag: null, disabledReason: null, ...fields };
}

export function quickActions(input: QuickActionsInput): QuickAction[] {
  const order = input.activeOrder;
  const list: QuickAction[] = [
    action({ key: "start", title: "Start a new print", detail: "Pick a product. GRIDGO finds the printer.", href: input.startHref }),
    order
      ? action({
          key: "track",
          title: "Track order",
          detail: `${activeOrderHeadline(order)} · Step ${order.step} of ${order.stepCount}`,
          href: `/order/${encodeURIComponent(order.orderId)}`,
        })
      : action({ key: "track", title: "Track order", detail: "No order in progress", href: null, disabledReason: "No order in progress" }),
    input.reorderTitle
      ? action({ key: "reorder", title: "Reorder", detail: input.reorderTitle, href: null })
      : action({ key: "reorder", title: "Reorder", detail: "No past print yet", href: null, disabledReason: "No past print yet" }),
    action({ key: "quote", title: "Get a quote", detail: "Signage and 3D printing", href: QUOTES_ROUTE }),
    action({
      key: "chat",
      title: "Chat with GRIDGO",
      detail: input.supportLine,
      href: CHAT_ROUTE,
      badge: input.chatUnread > 0 ? `${input.chatUnread > 9 ? "9+" : input.chatUnread} new` : null,
    }),
    action({
      key: "report",
      title: "Report a problem",
      detail: "Tell GRIDGO what went wrong",
      href: REPORT_ROUTE,
      tag: input.bugReward ? `${input.bugReward} reward` : null,
    }),
  ];
  if (input.scan) list.splice(1, 0, action({
    key: "scan", title: "Scan shop QR", detail: "See prices and order from a shop.", href: "/scan",
  }));
  if (input.missions) {
    list.push(
      action({
        key: "missions",
        title: "Founding User mission",
        detail: `${input.missions.done} / ${input.missions.total}`,
        href: MISSIONS_ROUTE,
      }),
    );
  }
  return list;
}

/* --------------------------------------------------------------------------
   Support hours
   -------------------------------------------------------------------------- */

/**
 * "Support · open until 5:00 PM", or while GRIDGO is closed, when it will
 * answer: "Closed · replies from 8:00 AM Mon". Read from GRIDGO's own opening
 * hours (`settings.operatingHours`), in its own time zone. Without hours set,
 * just "Support" — never invented hours.
 */
export function supportHoursLine(schedule: HubSchedule | null | undefined, now: number = Date.now()): string {
  const hours = gridgoHoursNow(schedule, now);
  if (!hours) return "Support";
  if (hours.open) return `Support · open until ${clockLabel(hours.closesMinute)}`;
  return hours.opens ? `Closed · replies from ${clockLabel(hours.opens.minute)}${hours.opens.when}` : "Support";
}
