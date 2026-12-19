/** The smallest a header title shrinks to before it is cut: 20pt becomes 14pt. */
export const HEADER_TITLE_MIN_SCALE = 0.7;
/** Below this a long title reads better on two lines than shrunk further: 20pt becomes 16pt. */
export const HEADER_TITLE_WRAP_SCALE = 0.8;
/** Space between a header title and what sits on its right (the Express pill). */
export const HEADER_TITLE_GAP = 8;

/**
 * How far a title shrinks to fit `room` (its box, gap included) when it needs
 * `natural` at full size. Leaves 2pt of slack, because a scaled face is not
 * exactly proportional and a fraction over draws an ellipsis.
 */
export function headerTitleScale(room: number, natural: number): number {
  const fits = room - HEADER_TITLE_GAP - 2;
  if (room <= 0 || natural <= fits) return 1;
  return Math.max(HEADER_TITLE_MIN_SCALE, fits / natural);
}

/** From this text size the header's Express pill is its bolt alone, leaving the title its room. */
export const EXPRESS_PILL_COMPACT_FONT_SCALE = 1.3;

export function expressPillCompact(fontScale: number): boolean {
  return fontScale >= EXPRESS_PILL_COMPACT_FONT_SCALE;
}
