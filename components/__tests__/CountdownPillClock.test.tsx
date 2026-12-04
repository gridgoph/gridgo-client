import { screen } from "@testing-library/react-native";

import { CountdownPill } from "@/components/express/AcceptFirstParts";
import { resetServerClock } from "@/lib/serverClock";
import { renderScreen } from "@/test/renderScreen";

// Review of #519: a deadline that has passed only on the phone's own clock asks GRIDGO nothing extra.
it("starts no expiry reads when GRIDGO's time is unknown", async () => {
  jest.useFakeTimers();
  resetServerClock(0, false);
  const onExpire = jest.fn();
  const now = Date.now();
  await renderScreen(<CountdownPill until={new Date(now - 60_000).toISOString()} now={now} purpose="left to agree a price" onExpire={onExpire} />);
  jest.advanceTimersByTime(30_000);
  expect(onExpire).not.toHaveBeenCalled();
  expect(screen.getByText("Checking…")).toBeTruthy();
  jest.useRealTimers();
});

it("reads GRIDGO again at zero once its time is known", async () => {
  resetServerClock(0, true);
  const onExpire = jest.fn();
  const now = Date.now();
  await renderScreen(<CountdownPill until={new Date(now - 1000).toISOString()} now={now} purpose="left to agree a price" onExpire={onExpire} />);
  expect(onExpire).toHaveBeenCalled();
  expect(screen.getByText("0:00")).toBeTruthy();
});
