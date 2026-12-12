import { act, render, screen, waitFor } from "@testing-library/react-native";

import { FoundingUserHeaderActions } from "@/components/FoundingUserHeaderActions";
import { EARNED, STEPS_TWO_DONE } from "@/test/foundingTesterScreen";
import { useSession } from "@/store/session";

jest.mock("@/components/HeaderNotificationBell", () => {
  const { Text } = jest.requireActual("react-native");
  return { HeaderNotificationBell: () => <Text>bell</Text> };
});
jest.mock("@/components/PushedHeaderActions", () => {
  const { Text } = jest.requireActual("react-native");
  return { PushedHeaderActions: () => <Text>bell</Text> };
});

/** Screen G's header drops the bell and theme switch, as the report draws it (client#571). */
it("keeps the bell while the quest runs and drops it on Quest complete", async () => {
  useSession.setState({ user: { id: "u1", role: "client", foundingTester: STEPS_TWO_DONE } } as never);
  await render(<FoundingUserHeaderActions />);
  expect(screen.getByText("bell")).toBeTruthy();

  // The award landing while the header is up swaps nothing the stack calls inline.
  await act(async () => {
    useSession.setState({ user: { id: "u1", role: "client", foundingTester: EARNED } } as never);
  });
  await waitFor(() => expect(screen.queryByText("bell")).toBeNull());
});
