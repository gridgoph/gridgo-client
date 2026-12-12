import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import HomeScreen from "@/app/(tabs)/home";
import { useInviteClaim } from "@/store/inviteClaim";
import { useSession } from "@/store/session";
import { resetReorder } from "@/test/reorderFixtures";
import { renderScreen } from "@/test/renderScreen";

/* The invite code sent at sign-up: said once on Home, to its own account (gridgo-api#596). */

jest.mock("expo-router", () => jest.requireActual("@/test/reorderFixtures").reorderRouter(jest.fn()));
jest.mock("@/lib/api", () => jest.requireActual("@/test/reorderFixtures").reorderApiMock());

const notice = (userId: string, title: string, body: string) => ({ userId, title, body });

beforeEach(() => {
  resetReorder();
  useInviteClaim.setState({ notice: null });
});

it("says a refused code plainly, without blocking anything", async () => {
  const id = useSession.getState().user!.id;
  useInviteClaim.setState({
    notice: notice(id, "Invite code not counted", "Invite codes count only for new accounts, so this one was not counted."),
  });
  await renderScreen(<HomeScreen />);

  expect(screen.getByText("Invite code not counted")).toBeTruthy();
  expect(screen.getByText("Invite codes count only for new accounts, so this one was not counted.")).toBeTruthy();
});

it("is never shown to another account on the phone", async () => {
  useInviteClaim.setState({ notice: notice("usr_someone_else", "You joined with a friend's link", "x") });
  await renderScreen(<HomeScreen />);

  expect(screen.queryByText("You joined with a friend's link")).toBeNull();
});

// One press per file (AGENTS.md): this test goes last.
it("closes for good when dismissed", async () => {
  const id = useSession.getState().user!.id;
  useInviteClaim.setState({
    notice: notice(id, "You joined with a friend's link", "When you pay for your first order, you each get a voucher."),
  });
  await renderScreen(<HomeScreen />);
  expect(screen.getByText("When you pay for your first order, you each get a voucher.")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("Dismiss the invite notice"));

  await waitFor(() => expect(useInviteClaim.getState().notice).toBeNull());
});
