import { keyboardDismissModeFor } from "@/lib/keyboardDismiss";

// gg-e2e-dev-run-e C8: on web, react-native-web's ScrollView dismisses the
// keyboard on every scroll end, not only a drag. A field the browser scrolled
// into view lost focus after its first letter: "Sample Santos" typed at 80 ms
// a key into the refund "Name on the account" kept "S". A browser has no soft
// keyboard to dismiss, so web dismisses nothing.
it("dismisses nothing on web, and keeps each phone's own gesture", () => {
  expect(keyboardDismissModeFor("web")).toBe("none");
  expect(keyboardDismissModeFor("ios")).toBe("interactive");
  expect(keyboardDismissModeFor("android")).toBe("on-drag");
});
