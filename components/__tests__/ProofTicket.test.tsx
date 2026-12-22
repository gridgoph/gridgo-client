import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { ProofTearLine, ProofTicket } from "@/components/ProofTicket";
import { colors, proofTicket } from "@/constants/theme";
import { contrastRatio } from "@/test/contrast";

let mockTheme: "light" | "dark" = "light";

jest.mock("@/hooks/useTheme", () => ({
  useThemeName: () => mockTheme,
  useThemeColors: () => jest.requireActual("@/constants/theme").colors[mockTheme],
}));

describe("ProofTicket", () => {
  afterEach(() => {
    mockTheme = "light";
  });

  it.each(["light", "dark"] as const)("meets WCAG AA contrast in %s mode", (theme) => {
    const palette = proofTicket[theme];
    const canvas = colors[theme].canvas;

    // Text on ticket surface: >= 4.5:1
    expect(contrastRatio(palette.ink, palette.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.inkMuted, palette.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.success, palette.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.error, palette.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.warning, palette.surface)).toBeGreaterThanOrEqual(4.5);

    // Non-text controls, tear dots, status spot and crop marks: >= 3:1
    expect(contrastRatio(palette.controlBorder, palette.surface)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(palette.tearDot, palette.surface)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(palette.spot, palette.surface)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(palette.cropMark, canvas)).toBeGreaterThanOrEqual(3);
  });

  it("draws the plate-black ticket with crop marks and a dotted tear line in light mode", async () => {
    mockTheme = "light";
    await render(
      <ProofTicket testID="demo-ticket">
        <Text>Total</Text>
        <ProofTearLine />
        <Text>Place order</Text>
      </ProofTicket>,
    );

    expect(screen.getByText("Total")).toBeTruthy();
    expect(screen.getByText("Place order")).toBeTruthy();
    // Crop marks and tear line are decorative and hidden from screen readers.
    expect(screen.getByTestId("proof-crop-tl", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("proof-crop-br", { includeHiddenElements: true })).toBeTruthy();
    const tear = screen.getByTestId("proof-tear-line", { includeHiddenElements: true });
    expect(tear).toBeTruthy();
    expect(tear.props.style?.borderStyle).not.toBe("dashed");
    expect(screen.getByTestId("demo-ticket-surface").props.style.backgroundColor).toBe(
      proofTicket.light.surface,
    );
  });

  it("inverts to a white paper ticket in dark mode", async () => {
    mockTheme = "dark";
    await render(
      <ProofTicket testID="demo-ticket">
        <Text>Total</Text>
      </ProofTicket>,
    );

    expect(screen.getByTestId("demo-ticket-surface").props.style.backgroundColor).toBe(
      proofTicket.dark.surface,
    );
  });
});
