import { fireEvent, screen } from "@testing-library/react-native";

import { HeaderThemeButton } from "@/components/HeaderThemeButton";
import { useThemeStore } from "@/store/theme";
import { renderScreen } from "@/test/renderScreen";

describe("Appearance", () => {
  it.each(["System", "Light", "Dark"])("applies the %s preference", async (label) => {
    useThemeStore.getState().setPreference(label === "Dark" ? "light" : "dark");
    await renderScreen(<HeaderThemeButton />);
    await fireEvent.press(screen.getByRole("button", { name: "Choose theme" }));
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    await fireEvent.press(screen.getByLabelText(label + " theme"));
    expect(useThemeStore.getState().preference).toBe(label.toLowerCase());
  });

  it("shows the saved System choice and keeps it on dismissal", async () => {
    useThemeStore.getState().setPreference("system");
    await renderScreen(<HeaderThemeButton />);
    await fireEvent.press(screen.getByLabelText("Choose theme"));
    expect(screen.getByLabelText("System theme")).toBeChecked();
    await fireEvent.press(screen.getByLabelText("Close"));
    expect(useThemeStore.getState().preference).toBe("system");
  });
});
