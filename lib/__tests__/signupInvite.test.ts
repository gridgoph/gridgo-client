import { waitFor } from "@testing-library/react-native";
import { getInstallReferrerAsync } from "expo-application";

import * as api from "@/lib/api";
import { completeClerkAuth } from "@/lib/clerkComplete";
import { installationId } from "@/lib/installationId";
import { defaultHandoverReaders } from "@/lib/inviteHandover";
import { useEnrollmentConsent } from "@/store/enrollmentConsent";
import { useInviteClaim } from "@/store/inviteClaim";
import { useSession } from "@/store/session";

jest.mock("expo-application", () => ({ getInstallReferrerAsync: jest.fn() }));

const CODE = "3F2A9C0B1D2E3F4A5B6C7D8E";
const client = { id: "new-client", role: "client", accountType: "individual" };
const response = (status: number, data: unknown) =>
  ({ ok: status === 200, status, text: async () => JSON.stringify(data) }) as Response;

beforeEach(() => {
  useSession.setState({ user: null, signingOut: false, justProvisioned: false });
  useInviteClaim.setState({ code: "", source: null, handoverChecked: false, retry: null, notice: null });
  useEnrollmentConsent.getState().hold({ kind: "legacy" });
});

afterEach(() => {
  jest.restoreAllMocks();
  api.setTokenProvider(null);
  useEnrollmentConsent.getState().clear();
});

async function finishSignup() {
  return completeClerkAuth({
    finalize: jest.fn(),
    getToken: async () => "test",
    setActive: jest.fn(),
    signOut: jest.fn(),
  });
}

it("sends Play's referrer at email activation, then claims that exact code with the installation", async () => {
  const play = new URL(`https://play.google.com/store/apps/details?referrer=code%3D${CODE}`);
  (getInstallReferrerAsync as jest.Mock).mockResolvedValueOnce(play.searchParams.get("referrer"));
  await useInviteClaim.getState().checkHandover({ ...defaultHandoverReaders, platform: "android" }, "open");
  expect(useInviteClaim.getState().code).toBe(CODE);
  const requests = jest.spyOn(global, "fetch")
    .mockResolvedValueOnce(response(401, {}))
    .mockImplementationOnce(async () => {
      // The field is no longer authoritative after submission.
      useInviteClaim.getState().setCode("OTHER123");
      return response(200, { user: client });
    })
    .mockResolvedValueOnce(response(200, { user: client }))
    .mockResolvedValue(response(200, { enabled: true }));

  expect((await finishSignup()).kind).toBe("adopt");
  expect(requests).toHaveBeenNthCalledWith(2, expect.stringMatching(/\/auth\/clerk\/activate$/),
    expect.objectContaining({ method: "POST", body: JSON.stringify({ inviteCode: CODE }) }));
  const body = JSON.stringify({ code: CODE, installationId: await installationId() });
  await waitFor(() => expect(requests).toHaveBeenCalledWith(
    expect.stringMatching(/\/me\/invite-friend\/claim$/),
    expect.objectContaining({ method: "POST", body }),
  ));
});

it("omits a cleared invite from activation and skips the claim", async () => {
  useInviteClaim.getState().setCode(CODE);
  useInviteClaim.getState().setCode("  ");
  const requests = jest.spyOn(global, "fetch")
    .mockResolvedValueOnce(response(401, {}))
    .mockResolvedValue(response(200, { user: client }));

  expect((await finishSignup()).kind).toBe("adopt");
  expect(requests).toHaveBeenNthCalledWith(2, expect.stringMatching(/\/auth\/clerk\/activate$/),
    expect.objectContaining({ body: "{}" }));
  expect(requests).not.toHaveBeenCalledWith(expect.stringMatching(/invite-friend/), expect.anything());
  expect(useInviteClaim.getState().retry).toBeNull();
});
