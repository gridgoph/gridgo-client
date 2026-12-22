import { act, fireEvent, screen } from "@testing-library/react-native";

import PrivacyScreen from "@/app/privacy";
import PrivacyRequestScreen from "@/app/privacy/request";
import * as api from "@/lib/api";
import { ARTWORK_RETENTION_NOTE } from "@/lib/artworkDeletion";
import { RETENTION_NOTE } from "@/lib/legal";
import { usePrivacyRequests } from "@/store/privacyRequests";
import { useSession } from "@/store/session";
import { renderScreen } from "@/test/renderScreen";

const mockParams = { kind: "correction" };
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => jest.requireActual("react").useEffect(cb, [cb]),
  router: { back: jest.fn(), push: jest.fn() },
}));

const user = { id: "a", name: "QA", email: "a@example.test", role: "client" as const };
const row: api.PrivacyRequest = {
  id: "a", kind: "correction", status: "completed",
  requestedAt: "2026-01-02", dueAt: "2026-01-09", resolution: "Address updated.",
};

beforeEach(() => {
  useSession.setState({ user });
  mockParams.kind = "correction";
  usePrivacyRequests.getState().reset();
});

afterEach(() => jest.restoreAllMocks());

it("announces the resolution and keeps full retention terms one tap away", async () => {
  jest.spyOn(api, "listPrivacyRequests").mockResolvedValue([row]);
  await renderScreen(<PrivacyScreen />);
  expect(await screen.findByLabelText(/Address updated/)).toBeTruthy();
  expect(screen.queryByText(RETENTION_NOTE)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: /What GRIDGO keeps/, expanded: false }));
  expect(screen.getByText(RETENTION_NOTE)).toBeTruthy();
  expect(screen.getByText(ARTWORK_RETENTION_NOTE)).toBeTruthy();
});

it("clears typed details across accounts and only submits a nonempty correction", async () => {
  const create = jest.spyOn(api, "createPrivacyRequest").mockResolvedValue({ ...row, status: "pending" });
  await renderScreen(<PrivacyRequestScreen />);
  const field = () => screen.getByLabelText("What should GRIDGO correct?");
  const button = () => screen.getByRole("button", { name: "Send request" });
  expect(button()).toBeDisabled();
  await fireEvent.changeText(field(), "First person");
  expect(button()).toBeEnabled();
  await act(async () => { useSession.setState({ user: { ...user, id: "b" } }); });
  expect(field().props.value).toBe("");
  expect(button()).toBeDisabled();
  await fireEvent.changeText(field(), "Second person");
  await fireEvent.press(button());
  expect(create).toHaveBeenCalledWith("correction", "Second person");
  expect(await screen.findByText("Request sent")).toBeTruthy();
});

it("keeps access optional, shows an actionable failure and permits a retry", async () => {
  mockParams.kind = "access";
  const create = jest.spyOn(api, "createPrivacyRequest")
    .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ...row, kind: "access", status: "pending" });
  await renderScreen(<PrivacyRequestScreen />);
  const button = () => screen.getByRole("button", { name: "Send request" });
  await fireEvent.press(button());
  expect(await screen.findByText("Not sent")).toBeTruthy();
  await fireEvent.press(button());
  expect(create).toHaveBeenLastCalledWith("access", "");
  expect(await screen.findByText("Request sent")).toBeTruthy();
});
