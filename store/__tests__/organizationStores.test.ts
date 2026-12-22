import { ApiError, type ClientOrganization, type OrganizationStatement } from "@/lib/api";
import { saveSignedInFile } from "@/lib/fileSave";
import { useOrganization } from "@/store/organization";
import { useSession } from "@/store/session";
import { requestedPeriod, useStatements } from "@/store/statements";

jest.mock("@/lib/fileSave", () => ({ ...jest.requireActual("@/lib/fileSave"), saveSignedInFile: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    getOrganization: jest.fn(),
    confirmOrganizationOfficer: jest.fn(),
    getOrganizationStatement: jest.fn(),
    statementExportRequest: jest.fn(),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const ORGANIZATION: ClientOrganization = {
  userId: "u1",
  name: "Grade 10 PTA",
  school: "DCNHS",
  email: "pta@school.edu.ph",
  currentOfficer: { id: "officer_1", fullName: "Ana Reyes", verifiedAt: "2026-07-01T00:00:00Z" },
  confirmedAt: null,
  nextConfirmationAt: "2026-10-01T00:00:00Z",
  confirmationRequestedAt: "2026-10-01T00:00:00Z",
  approvalCase: { id: "apc_1", status: "approved", version: 3 },
  actions: ["confirm_officer", "change_officer"],
};

const STATEMENT: OrganizationStatement = {
  notice: "Not a tax document. Official receipts are issued separately.",
  currency: "PHP",
  period: { from: "2026-10-01", to: "2026-10-31", timezone: "Asia/Manila" },
  orderCount: 0,
  totalSpendMinor: 0,
  discountEarnedMinor: 0,
  orders: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({
    user: { id: "u1", email: "pta@school.edu.ph", name: "Ana", role: "client", accountType: "organization" },
    source: "clerk",
    loading: false,
    error: null,
    signingOut: false,
  });
  useOrganization.getState().reset();
  useStatements.getState().reset();
});

describe("the organization record", () => {
  it("treats a missing route as no organization rather than a failure", async () => {
    api.getOrganization.mockRejectedValue(new ApiError(404, { error: "organization_not_found" }));
    await useOrganization.getState().load();
    expect(useOrganization.getState()).toMatchObject({ status: "ready", organization: null, error: null });
  });

  it("confirms the officer it is showing, by id", async () => {
    api.getOrganization.mockResolvedValue(ORGANIZATION);
    await useOrganization.getState().load();
    api.confirmOrganizationOfficer.mockResolvedValue({ ...ORGANIZATION, confirmationRequestedAt: null });

    expect(await useOrganization.getState().confirm()).toBe(true);
    expect(api.confirmOrganizationOfficer).toHaveBeenCalledWith("officer_1");
    expect(useOrganization.getState()).toMatchObject({ justConfirmed: true });
    expect(useOrganization.getState().organization?.confirmationRequestedAt).toBeNull();
  });

  it("does not confirm for a different account or after the officer has changed", async () => {
    useOrganization.getState().adopt(ORGANIZATION);
    let finish!: (org: ClientOrganization) => void;
    api.confirmOrganizationOfficer.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const confirming = useOrganization.getState().confirm();
    expect(await useOrganization.getState().confirm()).toBe(false);
    expect(api.confirmOrganizationOfficer).toHaveBeenCalledTimes(1);
    useSession.setState({ user: null });
    finish({ ...ORGANIZATION, confirmationRequestedAt: null });
    expect(await confirming).toBe(false);
    expect(useOrganization.getState()).toMatchObject({ confirming: false, justConfirmed: false, organization: null });
    useOrganization.getState().adopt(ORGANIZATION);
    expect(useOrganization.getState().organization).toBeNull();
  });

  it("keeps a newer officer record over earlier reads and writes", async () => {
    useOrganization.getState().adopt(ORGANIZATION);
    let read!: (org: ClientOrganization) => void;
    let write!: (org: ClientOrganization) => void;
    api.getOrganization.mockReturnValueOnce(new Promise((resolve) => { read = resolve; }));
    api.confirmOrganizationOfficer.mockReturnValueOnce(new Promise((resolve) => { write = resolve; }));
    const reload = useOrganization.getState().load();
    const confirming = useOrganization.getState().confirm();
    const next = { ...ORGANIZATION, currentOfficer: { ...ORGANIZATION.currentOfficer!, id: "next" } };
    useOrganization.getState().adopt(next);
    read(ORGANIZATION);
    write({ ...ORGANIZATION, confirmationRequestedAt: null });
    await reload;
    expect(await confirming).toBe(false);
    expect(useOrganization.getState()).toMatchObject({ organization: next, confirming: false, justConfirmed: false });
  });

  it("drops the cached officer when the API refuses access", async () => {
    useOrganization.getState().adopt(ORGANIZATION);
    api.getOrganization.mockRejectedValueOnce(new ApiError(403, { error: "membership_required" }));
    await useOrganization.getState().load();
    expect(useOrganization.getState()).toMatchObject({ status: "failed", organization: null });
  });

  it("honours a read-only record and drops unowned reads", async () => {
    useOrganization.getState().adopt({ ...ORGANIZATION, actions: [] });
    expect(await useOrganization.getState().confirm()).toBe(false);
    expect(api.confirmOrganizationOfficer).not.toHaveBeenCalled();
    api.getOrganization.mockResolvedValueOnce({ ...ORGANIZATION, userId: "another" });
    await useOrganization.getState().load();
    expect(useOrganization.getState()).toMatchObject({ organization: null, status: "failed" });
  });

  it("re-reads when the officer changed under the question", async () => {
    api.getOrganization.mockResolvedValue(ORGANIZATION);
    await useOrganization.getState().load();
    api.confirmOrganizationOfficer.mockRejectedValue(new ApiError(409, { error: "officer_changed" }));

    expect(await useOrganization.getState().confirm()).toBe(false);
    expect(useOrganization.getState().confirmError).toContain("officer changed");
    expect(api.getOrganization).toHaveBeenCalledTimes(2);
  });

  it("never shows one account's organization to the next", async () => {
    api.getOrganization.mockResolvedValue(ORGANIZATION);
    await useOrganization.getState().load();
    useSession.setState({ user: { id: "u2", email: "b@x.ph", name: "B", role: "client" } });
    api.getOrganization.mockReturnValue(new Promise(() => undefined));
    void useOrganization.getState().load();
    expect(useOrganization.getState().organization).toBeNull();
  });
});

describe("the statement", () => {
  it("asks for this month first, and the quarter when picked", async () => {
    api.getOrganizationStatement.mockResolvedValue(STATEMENT);
    await useStatements.getState().load();
    expect(api.getOrganizationStatement).toHaveBeenLastCalledWith({ kind: "this_month" });
    useStatements.getState().setKind("this_quarter");
    expect(api.getOrganizationStatement).toHaveBeenLastCalledWith({ kind: "this_quarter" });
  });

  it("exports the exact statement dates rather than rolling a preset at midnight", async () => {
    api.getOrganizationStatement.mockResolvedValue(STATEMENT);
    api.statementExportRequest.mockResolvedValue({ url: "https://api.example/statement", headers: {} });
    jest.mocked(saveSignedInFile).mockResolvedValueOnce({ kind: "saved", message: "Saved statement." });
    await useStatements.getState().load();
    await useStatements.getState().exportAs("pdf");
    expect(api.statementExportRequest).toHaveBeenCalledWith({ kind: "custom", from: "2026-10-01", to: "2026-10-31" }, "pdf");
    expect(saveSignedInFile).toHaveBeenCalledWith(
      expect.anything(), "organization-statement-2026-10-01-2026-10-31.pdf", "application/pdf", expect.any(Function),
    );
    expect(useStatements.getState().exportNotice?.message).toBe("Saved statement.");
  });

  it.each(["date", "account", "sign-out"] as const)("cancels a private export on %s change", async (change) => {
    api.getOrganizationStatement.mockResolvedValue(STATEMENT);
    api.statementExportRequest.mockResolvedValue({ url: "https://api.example/statement", headers: {} });
    await useStatements.getState().load();
    jest.mocked(saveSignedInFile).mockImplementationOnce(async (_request, _name, _mime, active) => {
      expect(active()).toBe(true);
      if (change === "date") useStatements.getState().setCustom({ from: "2026-10-02", to: "2026-10-15" });
      if (change === "account") useSession.setState({ user: null });
      if (change === "sign-out") useSession.setState({ signingOut: true });
      return { kind: "saved", message: "Old file" };
    });
    const first = useStatements.getState().exportAs("csv");
    await useStatements.getState().exportAs("pdf");
    await first;
    expect(api.statementExportRequest).toHaveBeenCalledTimes(1);
    expect(jest.mocked(saveSignedInFile).mock.calls[0][3]()).toBe(false);
    expect(useStatements.getState()).toMatchObject({ exporting: null, exportNotice: null, statement: null });
  });

  it("waits for a whole custom range before asking", () => {
    useStatements.setState({ kind: "custom", customFrom: "2026-10-01", customTo: "" });
    expect(requestedPeriod(useStatements.getState())).toBeNull();
    useStatements.setState({ customTo: "2026-10-15" });
    expect(requestedPeriod(useStatements.getState())).toEqual({ kind: "custom", from: "2026-10-01", to: "2026-10-15" });
  });

  it("says an unapproved account's refusal in words", async () => {
    api.getOrganizationStatement.mockRejectedValue(new ApiError(403, { error: "organization_approval_required" }));
    await useStatements.getState().load();
    expect(useStatements.getState()).toMatchObject({ status: "failed" });
    expect(useStatements.getState().error).toContain("approved");
  });
});

describe("a different account on the same phone", () => {
  it("drops the previous account's organization and statement the moment it signs in", async () => {
    api.getOrganization.mockResolvedValue(ORGANIZATION);
    api.getOrganizationStatement.mockResolvedValue({ ...STATEMENT, orderCount: 3, totalSpendMinor: 900000 });
    await useOrganization.getState().load();
    await useStatements.getState().load();
    expect(useOrganization.getState().organization).not.toBeNull();
    expect(useStatements.getState().statement).not.toBeNull();

    useSession.setState({ user: { id: "u2", email: "b@x.ph", name: "B", role: "client" } });

    expect(useOrganization.getState()).toMatchObject({ organization: null, ownerId: null });
    expect(useStatements.getState()).toMatchObject({ statement: null, ownerId: null });
  });

  it("never lands a read that started for the previous account", async () => {
    let answer: (value: OrganizationStatement) => void = () => undefined;
    api.getOrganizationStatement.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const pending = useStatements.getState().load();
    useSession.setState({ user: null });
    answer(STATEMENT);
    await pending;
    expect(useStatements.getState().statement).toBeNull();
  });
});
