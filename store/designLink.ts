import { create } from "zustand";

import * as api from "@/lib/api";
import type { AcceptedFormat, CartLineRecord } from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { attachmentKey, lineAttachments } from "@/lib/artworkAttachments";
import { useArtworkAttachments } from "@/store/artworkAttachments";
import {
  checkKey,
  checkedLink,
  linkVerdict,
  parseDesignLink,
  type ArtworkProblem,
  type LinkCheckState,
} from "@/lib/designLink";

export { artworkSignature, checkKey, currentProblem, type ArtworkProblem } from "@/lib/designLink";
import { useCart } from "@/store/cart";

/**
 * The design-link field on the artwork step: what is typed, what the link
 * check said, and whether the item has taken it.
 *
 * The field adds links: a link that passes its check goes onto the item after
 * everything already there (`store/artworkAttachments.ts`) and the field
 * empties for the next one. A link that fails stays in the field with the
 * reason and the fix, and is never put on the item.
 *
 * In a store rather than `useState` for the reason `store/loginFlow.ts` gives:
 * on @testing-library/react-native 14 with React 19 a `useState` write from an
 * async continuation never re-renders, and every answer here arrives after an
 * `await`. Nothing is persisted — a check is advice about one moment.
 */

type DesignLinkState = {
  /** Per line: what is in the field now. */
  drafts: Record<string, string>;
  setDraft: (lineId: string, text: string) => void;
  /** Per line: the text last committed by paste, blur or submit. */
  committed: Record<string, string>;
  /** Per link (`formatCode url`): where its check stands. */
  checks: Record<string, LinkCheckState>;
  saving: Record<string, boolean>;
  saveError: Record<string, string | null>;
  /**
   * Check a link and, once it is proven public, add it to the item. The line,
   * its formats and the cart all come from `useCart`: the basket lives on
   * GRIDGO, and the response to the save is the basket.
   */
  commit: (text: string, lineId: string, options?: { recheck?: boolean }) => Promise<void>;
  /**
   * The same check for a field with no cart line behind it (an Express
   * order's links, `lib/expressDesignLinks.ts`). `keep` takes the proven
   * link and answers null, or why it could not be kept.
   */
  commitTo: (
    field: string,
    text: string,
    formats: AcceptedFormat[],
    keep: (link: api.ArtworkLink) => Promise<string | null> | string | null,
    options?: { recheck?: boolean },
  ) => Promise<void>;
  /**
   * Check a link already on a line, once per session — checkout's way of
   * holding a link saved on an earlier visit to the bar a new paste meets.
   */
  verify: (link: api.ArtworkLink, options?: { force?: boolean }) => Promise<void>;
  /**
   * What checkout was told about a line's artwork (gridgo-api#122), keyed by
   * line and stamped with the artwork it was about, so replacing the file or
   * the link clears it without anyone having to remember to.
   */
  problems: Record<string, ArtworkProblem>;
  setProblem: (lineId: string, problem: ArtworkProblem | null) => void;
  reset: () => void;
};

const initial = { drafts: {}, committed: {}, checks: {}, saving: {}, saveError: {}, problems: {} };

/** In-flight checks by link, so checkout and the field never spend the budget twice. */
const inflight = new Map<string, Promise<LinkCheckState>>();

async function runCheck(link: api.ArtworkLink): Promise<LinkCheckState> {
  try {
    const check = await api.checkArtworkLink(link);
    return check ? { phase: "checked", check } : { phase: "unavailable" };
  } catch (error) {
    const code =
      error instanceof api.ApiError &&
      typeof error.body === "object" &&
      error.body &&
      "error" in error.body
        ? String((error.body as { error: unknown }).error)
        : null;
    return {
      phase: "failed",
      // A link GRIDGO refuses to check is one it also refuses to keep.
      blocks: code === "invalid_artwork_link" || code === "unsafe_artwork_url",
      message:
        code === "artwork_link_rate_limited"
          ? "GRIDGO has checked a lot of links in the last minute."
          : userFacingError(error, "We couldn't check this link just now."),
    };
  }
}

function sharedCheck(link: api.ArtworkLink): Promise<LinkCheckState> {
  const key = checkKey(link);
  const held = inflight.get(key);
  if (held) return held;
  const pending = runCheck(link).finally(() => inflight.delete(key));
  inflight.set(key, pending);
  return pending;
}

/** Newest commit per line, so a slow check cannot overwrite a later paste. */
const generations = new Map<string, number>();

const NO_LINKS_ON_THIS_API =
  "GRIDGO could not keep a design link on this item yet. Upload the file instead.";

export const useDesignLink = create<DesignLinkState>((set, get) => {
  function patch<K extends "checks" | "saving" | "saveError" | "committed" | "drafts">(
    key: K,
    id: string,
    value: DesignLinkState[K][string],
  ) {
    set((state) => ({ [key]: { ...state[key], [id]: value } }) as unknown as Partial<DesignLinkState>);
  }

  async function add(line: CartLineRecord, link: api.ArtworkLink, generation: number) {
    patch("saving", line.id, true);
    patch("saveError", line.id, null);
    try {
      const entry = { kind: "link" as const, ...link };
      const result = await useArtworkAttachments.getState().addLink(line.id, entry);
      if (generations.get(line.id) !== generation) return;
      if (!result.ok) {
        patch("saveError", line.id, result.message);
        return;
      }
      // An API from before design links ignores the field and sends none back.
      const saved = useCart.getState().cart?.lines.find((held) => held.id === line.id);
      if (!lineAttachments(saved).some((held) => attachmentKey(held) === attachmentKey(entry))) {
        patch("saveError", line.id, NO_LINKS_ON_THIS_API);
        return;
      }
      // On the item, where its row carries the answer: the field is free again.
      patch("drafts", line.id, "");
      patch("committed", line.id, "");
    } finally {
      if (generations.get(line.id) === generation) patch("saving", line.id, false);
    }
  }

  /**
   * Check what was pasted into one field and hand the link GRIDGO should keep
   * to `keep`, once it is proven public. A failed check stays in the field
   * with its reason; nothing is kept.
   */
  async function commitField(
    field: string,
    text: string,
    formats: AcceptedFormat[],
    keep: (link: api.ArtworkLink, generation: number) => Promise<void>,
    options: { recheck?: boolean },
  ) {
    const trimmed = text.trim();
    // A paste commits, and the blur that follows it commits the same text:
    // the first one is already checking and saving it.
    if (!options.recheck && get().committed[field] === trimmed) return;
    const generation = (generations.get(field) ?? 0) + 1;
    generations.set(field, generation);
    patch("committed", field, trimmed);

    if (!trimmed) {
      patch("saveError", field, null);
      return;
    }

    const parsed = parseDesignLink(trimmed, formats);
    if (!parsed.ok) return;

    const key = checkKey(parsed.link);
    let state = get().checks[key];
    const stale = !state || state.phase === "failed" || options.recheck;
    if (stale) {
      patch("checks", key, { phase: "checking" });
      state = await sharedCheck(parsed.link);
      patch("checks", key, state);
    }
    if (generations.get(field) !== generation || !state || state.phase === "checking") return;

    const blocked = linkVerdict(state)?.blocks ?? false;
    if (blocked) return;
    // Keep what the checker resolved a short link to, not the short link,
    // and let its row read the same answer.
    const kept = checkedLink(parsed.link, state.phase === "checked" ? state.check : null, formats);
    if (checkKey(kept) !== key) patch("checks", checkKey(kept), state);
    await keep(kept, generation);
  }

  return {
    ...initial,
    setDraft: (lineId, text) => patch("drafts", lineId, text),
    commit: async (text, lineId, options = {}) => {
      const line = useCart.getState().cart?.lines.find((entry) => entry.id === lineId);
      if (!line) return;
      await commitField(lineId, text, line.listing?.acceptedFormats ?? [], (keep, generation) => add(line, keep, generation), options);
    },
    commitTo: async (field, text, formats, keep, options = {}) => {
      await commitField(field, text, formats, async (link, generation) => {
        patch("saving", field, true);
        patch("saveError", field, null);
        try {
          const message = await keep(link);
          if (generations.get(field) !== generation) return;
          if (message) {
            patch("saveError", field, message);
            return;
          }
          patch("drafts", field, "");
          patch("committed", field, "");
        } finally {
          if (generations.get(field) === generation) patch("saving", field, false);
        }
      }, options);
    },
    verify: async (link, options = {}) => {
      const key = checkKey(link);
      const held = get().checks[key];
      if (held?.phase === "checking" || (held && held.phase !== "failed" && !options.force)) return;
      patch("checks", key, { phase: "checking" });
      patch("checks", key, await sharedCheck(link));
    },
    setProblem: (lineId, problem) => {
      set((state) => {
        const problems = { ...state.problems };
        if (problem) problems[lineId] = problem;
        else delete problems[lineId];
        return { problems };
      });
    },
    reset: () => {
      generations.clear();
      inflight.clear();
      set(initial);
    },
  };
});
