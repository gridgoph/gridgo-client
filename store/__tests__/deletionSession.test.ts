import * as api from "@/lib/api";
import { useAddressDeletion } from "@/store/addressDeletion";
import { useArtworkDeletion } from "@/store/artworkDeletion";
import { useSession } from "@/store/session";

const first: api.User = {
  id: "client-A", email: "a@example.test", name: "Ana", role: "client", accountType: "individual",
};
const second = { ...first, id: "client-B", name: "Bea", email: "b@example.test" };
const address: api.ClientAddress = {
  id: "home", label: "Ana’s home", addressLine: "Street 12, Davao City", point: { lat: 7, lng: 125 },
  isDefault: false, version: 1, createdAt: "", updatedAt: "",
};

beforeEach(() => {
  useAddressDeletion.setState(useAddressDeletion.getInitialState(), true);
  useArtworkDeletion.setState(useArtworkDeletion.getInitialState(), true);
  useSession.setState({ user: first, signingOut: false });
});

afterEach(() => {
  useSession.setState({ user: null, signingOut: false });
  jest.restoreAllMocks();
});

it("dismisses private prompts as soon as sign-out starts", () => {
  useAddressDeletion.getState().ask("saved-places", address, [address]);
  useArtworkDeletion.getState().ask("job-A");
  useSession.setState({ signingOut: true });
  expect(useAddressDeletion.getState()).toMatchObject({ phase: "idle", target: null, owner: null });
  expect(useArtworkDeletion.getState().byOrder).toEqual({});
});

it.each(["success", "failure"])("ignores a late address %s after an account switch", async (outcome) => {
  const remove = jest.spyOn(api, "deleteAddress");
  if (outcome === "failure") remove.mockRejectedValueOnce(new Error("offline"));
  else remove.mockResolvedValueOnce({ defaultCleared: false });
  useAddressDeletion.getState().ask("saved-places", address, [address]);
  const deleting = useAddressDeletion.getState().confirm();
  useSession.setState({ user: second });
  await deleting;
  expect(useAddressDeletion.getState()).toMatchObject({
    phase: "idle", target: null, owner: null, error: null, removed: [], notice: null,
  });
});

it("ignores an old artwork confirmation callback after a session reset", async () => {
  const remove = jest.spyOn(api, "deleteFile").mockResolvedValue({ state: "deleted" } as api.StoredFile);
  useArtworkDeletion.getState().ask("job-A");
  useSession.setState({ signingOut: true });
  await useArtworkDeletion.getState().run("job-A", ["file-A"]);
  expect(remove).not.toHaveBeenCalled();
});

it("never issues the rest of the previous client’s file deletions under the next account", async () => {
  const remove = jest.spyOn(api, "deleteFile").mockResolvedValue({ state: "deleted" } as api.StoredFile);
  useArtworkDeletion.getState().ask("job-A");
  const deleting = useArtworkDeletion.getState().run("job-A", ["file-A", "file-B"]);
  useSession.setState({ user: second });
  await deleting;
  expect(remove).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledWith("file-A");
  expect(useArtworkDeletion.getState().byOrder).toEqual({});
});
