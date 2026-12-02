import { fireEvent, render, screen } from "@testing-library/react-native";

import { PushEnableCard } from "@/components/PushEnableCard";
import { usePush } from "@/store/push";
import { useSession } from "@/store/session";

/**
 * Permission is on but registration failed: the card says so only after a
 * real failure, and Try again re-runs the registration (never the dialog).
 * Its own file: one press per test file.
 */

beforeEach(() => {
  useSession.setState({ user: { id: "u1", email: "client@gridgo.local", name: "Client", role: "client" } });
});

it("says nothing while permission is on and nothing has failed", async () => {
  usePush.setState({ supported: true, permission: "granted", busy: true, error: null, channelSilent: false });
  await render(<PushEnableCard />);
  expect(screen.toJSON()).toBeNull();
});

it("keeps the card while Try again runs, and says it is trying", async () => {
  usePush.setState({ supported: true, permission: "granted", busy: true, error: "failed", channelSilent: false });
  await render(<PushEnableCard />);
  expect(screen.getByText("Finish setting up notifications")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Trying again…" })).toBeTruthy();
  expect(screen.queryByText(/not registered/i)).toBeNull();
});

it("offers Try again after a failure, which registers again instead of asking", async () => {
  const registerIfGranted = jest.fn(async () => undefined);
  const enable = jest.fn(async () => true);
  usePush.setState({
    supported: true,
    permission: "granted",
    busy: false,
    error: "failed",
    channelSilent: false,
    registerIfGranted,
    enable,
  });
  await render(<PushEnableCard />);
  fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(registerIfGranted).toHaveBeenCalledTimes(1);
  expect(enable).not.toHaveBeenCalled();
});
