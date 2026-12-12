/**
 * Back inside Express, for something drawn over a step (QA 12 Dec 2026, N6).
 *
 * The shop profile covers the map like a screen of its own, but it is not a
 * route: Back reaches the Express route, which steps back a whole step. On
 * Android a `BackHandler` listener closes it first; browser Back and the iOS
 * swipe arrive as the route's `usePreventRemove` instead, which asks here
 * before it steps. Only the newest hold answers.
 */
let holds: (() => void)[] = [];

/** While `close` is held, Back runs it instead of stepping. Returns the release. */
export function holdExpressBack(close: () => void): () => void {
  holds = [...holds, close];
  return () => {
    holds = holds.filter((hold) => hold !== close);
  };
}

/** Runs the newest hold; false when nothing is drawn over the step. */
export function takeExpressBack(): boolean {
  const close = holds[holds.length - 1];
  if (!close) return false;
  close();
  return true;
}
