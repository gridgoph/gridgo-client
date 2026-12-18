/**
 * Where a scrolling bottom panel stands while the keyboard takes height from
 * it. What has to show is the field being typed in *and* the action it leads
 * to (Send): keeping only the field in view left Send under Gboard at text
 * 1.0, clipped at 1.35 and gone after a refocus at 2.0
 * (dev-androidfixes-extras-20261218, item 3).
 */

/** Kept between what must show and the edge of the panel's scroll. */
export const FIELD_GAP = 12;

/** A vertical stretch of the panel's content, in content coordinates. */
export type Span = { top: number; bottom: number };

/**
 * The scroll offset that shows the field and, below it, its action; `null`
 * when both already show. When the two do not fit together the field wins:
 * its top goes to the top of the viewport and as much as fits below it shows.
 */
export function keepInViewOffset({
  offset,
  viewport,
  field,
  action,
  gap = FIELD_GAP,
}: {
  /** Where the panel is scrolled to now. */
  offset: number;
  /** The panel's visible height, after the keyboard. */
  viewport: number;
  field: Span;
  /** The panel's action nearest below the field, if any. */
  action?: Span | null;
  gap?: number;
}): number | null {
  if (!(viewport > 0)) return null;
  const top = Math.max(0, field.top - gap);
  const last = action && action.top >= field.bottom ? action.bottom : field.bottom;
  const bottom = Math.min(last + gap, top + viewport);
  if (top >= offset && bottom <= offset + viewport) return null;
  return bottom > offset + viewport ? Math.max(0, bottom - viewport) : top;
}

/** The action nearest below the field: the one the field leads to. */
export function actionBelow(field: Span, actions: (Span | null)[]): Span | null {
  let nearest: Span | null = null;
  for (const span of actions) {
    if (!span || span.top < field.bottom) continue;
    if (!nearest || span.top < nearest.top) nearest = span;
  }
  return nearest;
}
