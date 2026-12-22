import { render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";

import { DangerButton } from "@/components/DangerButton";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";

const styleOf = (label: string) => StyleSheet.flatten(screen.getByRole("button", { name: label }).props.style);

describe("the shared buttons", () => {
  it("grow with a wrapped label in every tone, and stay 44pt for one line", async () => {
    await render(
      <>
        <PrimaryButton label="Place order" />
        <SecondaryButton label="Track order" />
        <DangerButton label="Delete account" />
      </>,
    );
    for (const label of ["Place order", "Track order", "Delete account"]) {
      expect(styleOf(label)).toMatchObject({ height: "auto", minHeight: 44 });
    }
  });

  it("keep a readable label on the inactive surface and refuse disabled actions", async () => {
    await render(
      <>
        <PrimaryButton label="Place order" disabled />
        <DangerButton label="Delete account" disabled />
      </>,
    );
    for (const label of ["Place order", "Delete account"]) {
      const button = screen.getByRole("button", { name: label });
      expect(button.props.accessibilityState).toEqual({ disabled: true });
      expect(button).toBeDisabled();
      expect(button.props.className).toBe("gg-disabled-button");
      expect(screen.getByText(label).props.className).toContain("text-text-muted");
    }
  });

  it("keep the caller's spoken name and place in the row", async () => {
    await render(<PrimaryButton label="Place order" accessibilityLabel="Place this order" className="min-w-0 flex-1" />);
    const button = screen.getByRole("button", { name: "Place this order" });
    expect(button.props.className).toBe("gg-btn-primary min-w-0 flex-1");
    expect(screen.getByText("Place order")).toBeTruthy();
  });

  it("say busy and swap the icon for a spinner while the press is carried out", async () => {
    await render(<SecondaryButton label="Checking" busy disabled icon={<Text>icon</Text>} />);
    expect(screen.getByRole("button", { name: "Checking" }).props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.queryByText("icon")).toBeNull();
  });

  it("clears a previous busy announcement when an async action completes", async () => {
    const { rerender } = await render(<SecondaryButton label="Uploading" busy disabled />);
    expect(screen.getByRole("button", { name: "Uploading" }).props.accessibilityLabel).toBe("Uploading");
    await rerender(<SecondaryButton label="Choose another photo" busy={false} />);
    expect(screen.getByRole("button", { name: "Choose another photo" }).props.accessibilityLabel).toBe("Choose another photo");
    expect(screen.getByRole("button", { name: "Choose another photo" }).props.accessibilityState)
      .toEqual({ disabled: false, busy: false });
  });

  it("sit level with a text field when asked", async () => {
    await render(<SecondaryButton label="Add" tall />);
    expect(styleOf("Add")).toMatchObject({ height: "auto", minHeight: 48 });
  });
});

it("gives Android the current label when a file button becomes a different action", async () => {
  const { rerender } = await render(<SecondaryButton label="Choose a different file" busy={false} />);
  await rerender(<SecondaryButton label="Add one by one" />);
  expect(screen.getByRole("button", { name: "Add one by one" }).props.accessibilityLabel).toBe("Add one by one");
});
