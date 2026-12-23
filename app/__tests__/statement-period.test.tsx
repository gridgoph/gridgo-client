import { fireEvent, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import StatementPeriod from "@/app/statement-period";
import * as api from "@/lib/api";
import { useSession } from "@/store/session";
import { useStatements } from "@/store/statements";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  router: { canDismiss: () => true, dismissTo: jest.fn(), replace: jest.fn() },
}));
jest.mock("@/lib/nativeModules", () => ({
  ...jest.requireActual("@/lib/nativeModules"), getDateTimePickerNative: () => null,
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"), getOrganizationStatement: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({ user: { id: "org1", accountType: "organization", approvalCase: { id: "case1", kind: "business_client", version: 1, status: "approved" } } as api.User });
  useStatements.getState().reset();
});

it("keeps an impossible date on the form and returns a corrected range to the statement tab", async () => {
  await renderScreen(<StatementPeriod />);
  await fireEvent.changeText(screen.getByLabelText("From"), "20260230");
  await fireEvent.changeText(screen.getByLabelText("To"), "20261222");
  await fireEvent.press(screen.getByText("Show statement"));
  expect(screen.getByRole("alert")).toHaveTextContent(/YYYY-MM-DD/);
  expect(router.dismissTo).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText("From"), "20260228");
  expect(screen.queryByRole("alert")).toBeNull();
  await fireEvent.press(screen.getByText("Show statement"));
  expect(router.dismissTo).toHaveBeenCalledWith("/(tabs)/organizations");
  expect(useStatements.getState()).toMatchObject({
    kind: "custom", customFrom: "2026-02-28", customTo: "2026-12-22", section: "statements", statement: null,
  });
  expect(api.getOrganizationStatement).not.toHaveBeenCalled();
});

it("does not offer exports to personal accounts opening a saved link", async () => {
  useSession.setState({ user: { id: "not_org", accountType: "individual" } as api.User });
  await renderScreen(<StatementPeriod />);
  expect(screen.queryByText("Show statement")).toBeNull();
  await fireEvent.press(screen.getByText("Go to Account"));
  expect(router.dismissTo).toHaveBeenCalledWith("/(tabs)/account");
});
