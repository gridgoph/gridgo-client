import { act, renderHook } from "@testing-library/react-native";
import * as picker from "expo-document-picker";

import { useMemberListFile } from "@/hooks/useMemberListFile";
import { readTextFile } from "@/lib/readTextFile";
import { useMemberListDraft } from "@/store/memberListDraft";
import { useSession } from "@/store/session";
import { ORG_USER } from "@/test/organizationMembers";

jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("@/lib/readTextFile", () => ({ readTextFile: jest.fn() }));

const picked = {
  canceled: false as const,
  assets: [{ name: "qa.csv", uri: "file:///qa.csv", size: 90, mimeType: "text/csv", lastModified: 0 }],
};
const csv = "Name,Email or mobile,Member since\nSample,sample@example.com,2026-04";
const state = () => useMemberListDraft.getState();

beforeEach(() => {
  useSession.setState({ user: ORG_USER, signingOut: false });
  state().reset();
  jest.mocked(picker.getDocumentAsync).mockReset().mockResolvedValue(picked);
  jest.mocked(readTextFile).mockReset().mockResolvedValue(csv);
});

it("reads a CSV into this officer's draft and opens one picker on two quick taps", async () => {
  const { result } = await renderHook(useMemberListFile);
  await act(async () => { await Promise.all([result.current.choose(), result.current.choose()]); });
  expect(picker.getDocumentAsync).toHaveBeenCalledTimes(1);
  expect(state().rows).toMatchObject([{ name: "Sample", contact: "sample@example.com" }]);
  expect(state().consent).toBe(false);
  expect(result.current.reading).toBe(false);
});

it("never reads a file selected after an account switch", async () => {
  jest.mocked(picker.getDocumentAsync).mockImplementationOnce(async () => {
    useSession.setState({ user: { ...ORG_USER, id: "other" } });
    return picked;
  });
  const { result } = await renderHook(useMemberListFile);
  await act(() => result.current.choose());
  expect(readTextFile).not.toHaveBeenCalled();
  expect(state().rows).toEqual([]);
});

it("ignores a late file read after sign-out and re-entry, even as the same officer", async () => {
  jest.mocked(readTextFile).mockImplementationOnce(async () => {
    useSession.setState({ signingOut: true });
    useSession.setState({ signingOut: false });
    return csv;
  });
  const { result } = await renderHook(useMemberListFile);
  await act(() => result.current.choose());
  expect(state()).toMatchObject({ fileName: null, rows: [], fileError: null });
});

it("keeps typed names when a picker is cancelled", async () => {
  state().add({ name: "Example", contact: "example@example.com", memberSince: "2025-01" });
  jest.mocked(picker.getDocumentAsync).mockResolvedValueOnce({ canceled: true, assets: null });
  const { result } = await renderHook(useMemberListFile);
  await act(() => result.current.choose());
  expect(state().rows[0]?.name).toBe("Example");
  expect(readTextFile).not.toHaveBeenCalled();
  expect(result.current.reading).toBe(false);
});
