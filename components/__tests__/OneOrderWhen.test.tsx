import { fireEvent, render, screen } from "@testing-library/react-native";
import { When } from "@/components/oneOrder/When";
import type { Calendar } from "@/lib/oneOrder";

const calendar: Calendar = {
  today: "2026-12-15", earliestDay: "2026-12-15", earliestSecuredDay: "2026-12-18", expressAvailable: false,
  days: [
    { day: "2026-12-15", status: "rush", priceMinor: 90123, readyBy: "2026-12-15T04:00:00Z" },
    { day: "2026-12-18", status: "secured", priceMinor: 80123, readyBy: "2026-12-18T04:00:00Z" },
    { day: "2026-12-20", status: "closed", priceMinor: null, readyBy: null },
  ],
};
const timing = { mode: "dated" as const, date: calendar.today };

it("keeps dates visible but unavailable while offline or checking an edit", async () => {
  await render(<When calendar={calendar} timing={timing} fresh={false} choose={jest.fn()} />);
  expect(screen.getByLabelText(/15 Dec, rush/)).toBeDisabled();
  expect(screen.queryByText(/Ready by/)).toBeNull();
});

it("reads the rush quote and warning and only lets the client pick an eligible date", async () => {
  const choose = jest.fn();
  await render(<When calendar={calendar} timing={timing} fresh choose={choose} />);
  expect(screen.getByLabelText(/14 Dec, past/)).toBeDisabled();
  expect(screen.getByLabelText(/20 Dec, closed/)).toBeDisabled();
  expect(screen.getByText(/RUSH · ₱901.23/)).toBeTruthy();
  expect(screen.getByText(/may decline/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/18 Dec, secured/));
  expect(choose).toHaveBeenCalledWith({ mode: "dated", date: "2026-12-18" });
});

it("opens on this week, so rush days before the earliest secured day are in sight", async () => {
  const days = [...calendar.days, { day: "2026-12-22", status: "secured" as const, priceMinor: 80123, readyBy: "2026-12-22T04:00:00Z" }];
  await render(<When calendar={{ ...calendar, days, earliestSecuredDay: "2026-12-22" }} timing={{ mode: "dated", date: "2026-12-22" }} fresh choose={jest.fn()} />);
  expect(screen.getByLabelText(/15 Dec, rush/)).toBeEnabled();
  expect(screen.getByLabelText(/22 Dec, secured/)).toBeSelected();
});
