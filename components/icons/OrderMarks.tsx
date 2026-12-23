import { View } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";

/** Circle centres on both axes, and the radius — the GRIDGO mark's own proportions. */
const CENTRES = [15, 50, 85] as const;
const RADIUS = 13;

/** Top-right: the cell the GRIDGO mark lights. */
const LIT_CELL = 2;
/** The right column below it is muted in the mark, never white. */
const MUTED_CELLS = [5, 8];

/**
 * The GRIDGO mark with its job home.
 *
 * `MatchingWait` walks one yellow token round nine quiet dots while a printer
 * is being found, and deliberately never lets the grid fill: a match has no
 * progress to report. A finished job is the other end of that story, so this
 * is the same geometry inked in — every cell solid, the token resting on the
 * top-right cell where the mark lights it. The two share their proportions
 * and nothing else, so neither becomes the logo.
 */
export function CompletedMark({ size }: { size: number }) {
  const colors = useThemeColors();
  const radius = (RADIUS / 100) * size;

  return (
    <View
      style={{ width: size, height: size }}
      aria-hidden
    >
      {Array.from({ length: 9 }, (_, cell) => {
        const x = (CENTRES[cell % 3] / 100) * size;
        const y = (CENTRES[Math.floor(cell / 3)] / 100) * size;
        const fill =
          cell === LIT_CELL
            ? colors.actionYellow
            : MUTED_CELLS.includes(cell)
              ? colors.textMuted
              : colors.textPrimary;
        return (
          <View
            key={cell}
            style={{
              position: "absolute",
              left: x - radius,
              top: y - radius,
              width: radius * 2,
              height: radius * 2,
              borderRadius: radius,
              backgroundColor: fill,
            }}
          />
        );
      })}
    </View>
  );
}

/**
 * The GRIDGO grid as a letterhead: nine small dots, the top-right one lit.
 * The mark's own geometry at slip scale, no wordmark — the same borrowing
 * `MatchingWait` makes, and the cell it lights is where that wait comes to rest.
 */
export function SlipMark() {
  const colors = useThemeColors();
  return (
    <View className="gap-1" aria-hidden>
      {[0, 1, 2].map((row) => (
        <View key={row} className="flex-row gap-1">
          {[0, 1, 2].map((column) => (
            <View
              key={column}
              className="h-2 w-2 rounded-pill"
              style={{
                backgroundColor: row === 0 && column === 2 ? colors.brandLogo : colors.textPrimary,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
