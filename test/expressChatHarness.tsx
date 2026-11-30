import type { Order } from "@/lib/api";
import { acceptFirstOrder, seedRequest } from "@/test/acceptFirstFixtures";

/**
 * An Express chat as `GET /orders/:id/client-shop-chat` answers it (report
 * 2F969819): invented shop, people and times only.
 */
export const PRINT = [
  { fileId: "f1", pages: { printed: 12 }, copies: 1, colour: "bw", paper: "a4", sides: "one", layout: "", note: "", acceptedWarnings: [] },
];

export function waitingChatOrder(): Order {
  return acceptFirstOrder({ artworkName: "Class-Report.pdf" } as Partial<Order>, { printSettings: PRINT as never });
}

export const OPEN_CHAT = {
  status: "open",
  unread: 0,
  quickReplies: [
    { code: "staple", text: "Can you staple it?" },
    { code: "colour_cover", text: "Colour cover only" },
    { code: "is_ready", text: "Is it ready?" },
  ],
  calling: { available: false, reason: "calling_service_not_configured" },
};

export const CHAT_MESSAGES = [
  { id: "m1", body: "Pwede i-staple by set? 3 sets.", mine: true, createdAt: "2026-11-30T06:41:00.000Z", attachments: [] },
  {
    id: "m2",
    body: "Yes po, ₱1 per set. Ready in 10 mins.",
    mine: false,
    senderLabel: "Mila · Sample Print Hub",
    senderFirstName: "Mila",
    senderShop: "Sample Print Hub",
    createdAt: "2026-11-30T06:41:30.000Z",
    attachments: [],
  },
  { id: "m3", body: "If may problema text me at [number hidden]", mine: true, createdAt: "2026-11-30T06:42:00.000Z", attachments: [] },
];

export const ACCEPTED_LINE = {
  id: "m4",
  body: "Mila accepted the order",
  mine: false,
  senderFirstName: "Mila",
  senderShop: "Sample Print Hub",
  systemEvent: "accepted",
  createdAt: "2026-11-30T06:42:30.000Z",
  attachments: [],
};

export { seedRequest };
