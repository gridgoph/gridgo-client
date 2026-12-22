import { colors } from "@/constants/theme";
import { contrastRatio } from "@/test/contrast";

describe.each(["light", "dark"] as const)("%s form colors", (mode) => {
  const theme = colors[mode];

  it.each(["surface", "canvas", "surfaceVariant", "surfaceHigh"] as const)(
    "keeps hints, inactive actions and warning text readable on %s",
    (surface) => {
      for (const ink of [theme.textMuted, theme.warning]) {
        expect(contrastRatio(ink, theme[surface])).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});
