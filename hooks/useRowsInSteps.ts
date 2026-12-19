import { useCallback, useEffect, useState } from "react";
import { useWindowDimensions } from "react-native";

/** Rows drawn with the first paint: more than a screenful of cards on any phone. */
export const FIRST_ROWS = 8;
/** Rows added by each later step. */
export const MORE_ROWS = 12;
/**
 * No row of these lists is shorter than this. A screen's height in rows this
 * short is always more than the screen holds, so the list can always be
 * scrolled while rows are still waiting, whatever the window size.
 */
const SHORTEST_ROW = 56;

/** Rows drawn before anyone scrolls: several screens of cards, ready under the fold. */
export function unscrolledRows(windowHeight: number): number {
  return Math.max(20, Math.ceil(windowHeight / SHORTEST_ROW));
}

/**
 * How many rows of a long list to draw now.
 *
 * A list that maps every row inside a scroll view pays for all of them before
 * anything shows: 49 job cards mounted in one commit on the Orders tab. This
 * hands the first rows to the first paint, a few screens more straight after,
 * and the rest once the list is scrolled, in steps of one task each, ahead of
 * the finger. The rows, their order and the layout are the ones the list
 * always had; a person who never scrolls never pays for the bottom.
 *
 * `listKey` names the list on screen (its filter, sort and search). A different
 * list starts again from the first rows; the same list refreshed keeps what it
 * has drawn, so a live update never makes rows disappear and come back.
 *
 * Give `onScroll` to the scroll view that holds the rows. A list drawn inside
 * its parent's scroll view is told instead (`parentScrolled`, from
 * `useListScrolled` in the parent).
 */
export function useRowsInSteps(
  total: number,
  listKey: string,
  parentScrolled = false,
): { count: number; onScroll: () => void } {
  const [drawn, setDrawn] = useState({ listKey, count: FIRST_ROWS, scrolled: false });
  if (drawn.listKey !== listKey) setDrawn({ listKey, count: FIRST_ROWS, scrolled: false });
  const current = drawn.listKey === listKey;
  const count = current ? drawn.count : FIRST_ROWS;
  const scrolled = parentScrolled || (current && drawn.scrolled);

  const windowHeight = useWindowDimensions().height;
  const limit = scrolled ? total : Math.min(total, unscrolledRows(windowHeight));
  const more = count < limit;
  useEffect(() => {
    if (!more) return;
    const timer = setTimeout(() => {
      setDrawn((held) =>
        held.listKey === listKey ? { ...held, count: Math.min(held.count + MORE_ROWS, limit) } : held,
      );
    }, 0);
    return () => clearTimeout(timer);
  }, [more, count, limit, listKey]);

  const onScroll = useCallback(() => {
    setDrawn((held) => (held.scrolled ? held : { ...held, scrolled: true }));
  }, []);

  return { count: Math.min(count, total), onScroll };
}

/** For the screen that owns the scroll view of a list drawn by a child: has it been scrolled yet? */
export function useListScrolled(): { scrolled: boolean; onScroll: () => void } {
  const [scrolled, setScrolled] = useState(false);
  const onScroll = useCallback(() => setScrolled(true), []);
  return { scrolled, onScroll };
}
