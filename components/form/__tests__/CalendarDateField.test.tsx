import { act, fireEvent, screen } from "@testing-library/react-native";
import { Platform } from "react-native";

import { CalendarDateField } from "@/components/form/CalendarDateField";
import { calendarDayFromPicker, localPickerDay } from "@/lib/calendarDay";
import { getDateTimePickerNative } from "@/lib/nativeModules";
import { renderScreen } from "@/test/renderScreen";

jest.mock("@/lib/nativeModules", () => ({
  ...jest.requireActual("@/lib/nativeModules"), getDateTimePickerNative: jest.fn(),
}));

it("keeps a day literal through the device-local picker", () => {
  const day = localPickerDay("2028-02-29");
  expect(day.getHours()).toBe(12);
  expect(calendarDayFromPicker(day)).toBe("2028-02-29");
  expect(calendarDayFromPicker(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
});

it("opens the native date control and commits only a confirmed day", async () => {
  const open = jest.fn();
  const change = jest.fn();
  let pick: ((event: unknown, value: Date) => void) | undefined;
  jest.mocked(getDateTimePickerNative).mockReturnValue({
    default: (props: { onValueChange: typeof pick }) => { pick = props.onValueChange; return null; },
    DateTimePickerAndroid: { open },
  } as unknown as NonNullable<ReturnType<typeof getDateTimePickerNative>>);
  await renderScreen(<CalendarDateField value="2026-12-01" onChange={change} accessibilityLabel="From" />);
  await fireEvent.press(screen.getByRole("button", { name: "Open calendar for From" }));
  const next = new Date(2026, 11, 15);
  if (Platform.OS === "ios") {
    await act(() => pick!({}, next));
    expect(change).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Use date"));
    expect(open).not.toHaveBeenCalled();
  } else {
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ mode: "date", value: localPickerDay("2026-12-01") }));
    open.mock.calls[0][0].onValueChange({}, next);
  }
  expect(change).toHaveBeenCalledWith("2026-12-15");
});
