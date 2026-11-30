/*
  Readers for an Express order chat payload (gridgo-client#482). No run-time
  imports, so lib/api.ts can use them without a cycle; the wording and rules
  live in lib/expressChat.ts.
*/

export type ExpressChatStatus = "open" | "read_only" | "unavailable";

export type ExpressQuickReply = { code: string; text: string };

export type ExpressChatInfo = {
  status: ExpressChatStatus;
  quickReplies: ExpressQuickReply[];
  /** False until GRIDGO has a calling service. */
  callingAvailable: boolean;
  unread: number;
  /** The server's warning once this client keeps sharing contacts. */
  warning: string | null;
};

export type ExpressChatAttachment = { fileId: string; contentType: string | null };

export type ExpressChatMessage = {
  id: string;
  mine: boolean;
  /** Masked by the server; `[number hidden]` marks what it removed. */
  body: string;
  createdAt: string;
  /** A shop reply's staff first name. Null for the client, GRIDGO and older rows. */
  senderFirstName: string | null;
  senderShop: string | null;
  /** The shop's accept or ready step, written by GRIDGO as a line. */
  systemEvent: "accepted" | "ready" | null;
  /** Files the server withheld because they held a number or payment QR. */
  hiddenFiles: number;
  attachments: ExpressChatAttachment[];
};



function statusOf(value: unknown): ExpressChatStatus {
  return value === "open" || value === "unavailable" ? value : "read_only";
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The thread's `chat` block. An unknown status reads as closed, never as open. */
export function expressChatFrom(raw: unknown): ExpressChatInfo {
  const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const replies = Array.isArray(row.quickReplies) ? row.quickReplies : [];
  const calling = row.calling && typeof row.calling === "object" ? (row.calling as Record<string, unknown>) : null;
  return {
    status: statusOf(row.status),
    // A reply that needs a time picked is left to the tracker, which asks for one.
    quickReplies: replies.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const reply = entry as Record<string, unknown>;
      const code = text(reply.code);
      const words = text(reply.text);
      return code && words && reply.needsTime !== true ? [{ code, text: words }] : [];
    }),
    callingAvailable: calling?.available === true,
    unread: typeof row.unread === "number" && row.unread > 0 ? Math.floor(row.unread) : 0,
    warning: text(row.warning),
  };
}

export function expressMessageFrom(raw: unknown): ExpressChatMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.createdAt !== "string" || !Number.isFinite(Date.parse(row.createdAt))) {
    return null;
  }
  const files = Array.isArray(row.attachments) ? row.attachments : [];
  return {
    id: row.id,
    mine: row.mine === true,
    body: typeof row.body === "string" ? row.body : "",
    createdAt: row.createdAt,
    senderFirstName: text(row.senderFirstName),
    senderShop: text(row.senderShop),
    systemEvent: row.systemEvent === "accepted" || row.systemEvent === "ready" ? row.systemEvent : null,
    hiddenFiles: Array.isArray(row.hiddenAttachments) ? row.hiddenAttachments.length : 0,
    attachments: files.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const file = entry as Record<string, unknown>;
      return typeof file.fileId === "string"
        ? [{ fileId: file.fileId, contentType: typeof file.contentType === "string" ? file.contentType : null }]
        : [];
    }),
  };
}

