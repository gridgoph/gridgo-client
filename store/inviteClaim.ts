import { create } from "zustand";
import { persist } from "zustand/middleware";

import * as api from "@/lib/api";
import { claimNoticeCopy, claimOutcome, inviteCodeFromClipboard, inviteCodeFromInput } from "@/lib/inviteFriend";
import { defaultHandoverReaders, readHandoverCode, type HandoverReaders } from "@/lib/inviteHandover";
import { installationId } from "@/lib/installationId";
import { createPersistStorage } from "@/lib/persistStorage";

const STORAGE_KEY = "gridgo.client.inviteClaim.v1";

/** A claim that met network trouble is retried at a later launch, for this long (GRIDGO's own window is 24 hours). */
const RETRY_FOR_MS = 24 * 60 * 60 * 1000;

export type InviteNotice = { userId: string; title: string; body: string };

type InviteClaimState = {
  hydrated: boolean;
  /** The Invite code field, as it stands. Filled from the link hand-over, editable. */
  code: string;
  /** Where the field's code came from: the link, or the person's own typing. */
  source: "link" | "typed" | null;
  /** The first-open hand-over has been read on this installation. */
  handoverChecked: boolean;
  /** A claim that met network trouble, kept for the same account to try again. */
  retry: { userId: string; code: string; until: number } | null;
  /** The outcome, said once on Home to the account it belongs to. */
  notice: InviteNotice | null;
  setCode: (code: string) => void;
  /**
   * Reads the link's code once per installation (Android referrer, iPhone
   * copied link). `"open"` is the field appearing: on an iPhone that reads
   * nothing, because reading the clipboard shows iOS's paste prompt to every
   * new person, invited or not. The iPhone reads on the field's first focus.
   */
  checkHandover: (readers?: HandoverReaders, when?: "open" | "focus") => Promise<void>;
  /**
   * A client account arrived. Only a new one (`provisioned`) sends the code,
   * once; any other account drops it. The retry is the same account's own.
   */
  accountArrived: (user: { id: string } | null, provisioned: boolean) => Promise<void>;
  dismissNotice: () => void;
};

let claiming: Promise<void> | null = null;

async function whenHydrated() {
  if (useInviteClaim.persist?.hasHydrated?.() !== false) return;
  await new Promise<void>((resolve) => {
    const off = useInviteClaim.persist.onFinishHydration(() => {
      off();
      resolve();
    });
  });
}

/**
 * The friend's half of Invite a friend (gridgo-api#596): the code that came
 * with the link, or was typed at sign-up, sent once with the new account.
 *
 * Nothing here ever blocks signing up: the claim runs after the account
 * exists, and every answer — counted, refused, switched off — ends in a line
 * on Home or nothing at all. Persisted, because the referrer is read on first
 * open and sign-up may come launches later.
 */
export const useInviteClaim = create<InviteClaimState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      code: "",
      source: null,
      handoverChecked: false,
      retry: null,
      notice: null,
      // A pasted invite link becomes its code, so the field shows what is sent.
      setCode: (code) => set({ code: inviteCodeFromClipboard(code) ?? code, source: "typed" }),
      checkHandover: async (readers = defaultHandoverReaders, when = "focus") => {
        if (when === "open" && readers.platform === "ios") return;
        await whenHydrated();
        if (get().handoverChecked) return;
        set({ handoverChecked: true });
        const code = await readHandoverCode(readers);
        if (code && !get().code.trim()) set({ code, source: "link" });
      },
      accountArrived: async (user, provisioned) => {
        if (!user) return;
        await whenHydrated();
        while (claiming) await claiming;
        const state = get();
        const retry = state.retry && state.retry.userId === user.id && state.retry.until > Date.now() ? state.retry : null;
        const typed = provisioned ? inviteCodeFromInput(state.code) : null;
        const code = typed ?? retry?.code ?? null;
        // Sent once: the field empties whatever happens next. A phone with an
        // account on it is past its first open, so the hand-over is never read.
        set({ code: "", source: null, retry: null, handoverChecked: true });
        // A new account has no code of its own yet; GRIDGO refuses one anyway (`referral_own_code`).
        if (!code) return;
        claiming = (async () => {
          const installation = await installationId();
          let outcome;
          if (!installation) {
            outcome = claimOutcome({ ok: false, error: new api.ApiError(400, { error: "invalid_tester_installation_id" }) });
          } else {
            try {
              await api.claimInviteFriend(code, installation);
              outcome = claimOutcome({ ok: true });
            } catch (error) {
              outcome = claimOutcome({ ok: false, error });
            }
          }
          if (outcome.kind === "retry") {
            set({ retry: { userId: user.id, code, until: retry?.until ?? Date.now() + RETRY_FOR_MS } });
          } else if (outcome.kind !== "silent") {
            set({ notice: { userId: user.id, ...claimNoticeCopy(outcome) } });
          }
        })().finally(() => {
          claiming = null;
        });
        await claiming;
      },
      dismissNotice: () => set({ notice: null }),
    }),
    {
      name: STORAGE_KEY,
      storage: createPersistStorage(),
      partialize: (state) => ({
        code: state.code,
        source: state.source,
        handoverChecked: state.handoverChecked,
        retry: state.retry,
        notice: state.notice,
      }),
      onRehydrateStorage: () => () => {
        useInviteClaim.setState({ hydrated: true });
      },
    },
  ),
);
