import * as api from "@/lib/api";

/** The API returns the oldest 100 first, including on /me. Never treat page one as the latest. */
export async function supportChatHistory(
  threadId: string,
  first: api.SupportChatMessage[],
  stillOpen: () => boolean,
): Promise<api.SupportChatMessage[]> {
  const messages = [...first];
  const seen = new Set(first.map((message) => message.id));
  let page = first;
  while (page.length >= 100 && stillOpen()) {
    const after = page[page.length - 1].id;
    const more = await api.getMoreSupportMessages(threadId, after);
    page = more.messages;
    if (!page.length) break;
    if (seen.has(page[page.length - 1].id)) throw new Error("chat_cursor_stalled");
    for (const message of page) {
      if (seen.has(message.id)) continue;
      messages.push(message);
      seen.add(message.id);
    }
  }
  return messages;
}
