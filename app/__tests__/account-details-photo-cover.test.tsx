import { File as DeviceFile } from "expo-file-system";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import AccountDetailsScreen from "@/app/account-details";
import { useSession } from "@/store/session";

/**
 * iPhone cannot show the photo library over the "Saving your picture…" cover,
 * so the cover may only go up once a picture has been chosen.
 */

jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));

const mockLibrary = jest.fn();
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: () => mockLibrary() }));

const mockClerkUser = {
  fullName: "Sample Client",
  firstName: "Sample",
  lastName: "Client",
  imageUrl: "https://img.clerk.com/initials.png",
  hasImage: false,
  primaryEmailAddress: { emailAddress: "client@example.test" },
  setProfileImage: jest.fn(),
  update: jest.fn(),
  reload: jest.fn(async () => undefined),
};
jest.mock("@clerk/expo", () => ({ useUser: () => ({ user: mockClerkUser, isLoaded: true }) }));

const CLIENT = {
  id: "u1",
  email: "client@example.test",
  name: "Sample Client",
  role: "client" as const,
  phone: "+639171234567",
  accountType: "individual" as const,
  version: 3,
};
const mockClient = CLIENT;
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getAccount: jest.fn(async () => mockClient) }));

const PICKED = "file:///mock/cache/portrait-cover.jpg";
const COVER = "Saving your picture…";
const platform = Platform.OS;

/** Presses the row and leaves the library open; the returned call answers it. */
async function openLibrary() {
  let answer!: (result: unknown) => void;
  let refuse!: (error: Error) => void;
  mockLibrary.mockReset().mockReturnValue(new Promise((resolve, reject) => { answer = resolve; refuse = reject; }));
  await render(<AccountDetailsScreen />, {
    wrapper: ({ children }) => (
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 34 } }}>
        {children}
      </SafeAreaProvider>
    ),
  });
  await fireEvent.press(screen.getByText("Add a photo"));
  expect(mockLibrary).toHaveBeenCalledTimes(1);
  return { answer: (result: unknown) => act(async () => answer(result)), refuse: () => act(async () => refuse(new Error("refused"))) };
}

beforeEach(() => {
  new DeviceFile(PICKED).write(new Uint8Array([255, 216, 255, 217]));
  mockClerkUser.setProfileImage.mockReset();
  useSession.setState({ user: CLIENT, source: "clerk", loading: false, error: null, signingOut: false });
});
afterEach(() => { Platform.OS = platform; });

describe.each(["ios", "android"] as const)("on %s", (os) => {
  beforeEach(() => { Platform.OS = os; });

  it("opens the library with nothing over the page, then covers it while the picture is saved", async () => {
    let saved!: () => void;
    mockClerkUser.setProfileImage.mockReturnValue(new Promise<void>((resolve) => { saved = resolve; }));
    const library = await openLibrary();
    expect(screen.queryByText(COVER)).toBeNull();

    await library.answer({ canceled: false, assets: [{ uri: PICKED }] });
    expect(screen.getByText(COVER)).toBeTruthy();
    await act(async () => saved());
    expect(screen.queryByText(COVER)).toBeNull();
  });

  it("leaves the page usable after a cancel", async () => {
    const library = await openLibrary();
    await library.answer({ canceled: true, assets: null });
    expect(screen.queryByText(COVER)).toBeNull();
    expect(screen.getByText("Add a photo")).toBeTruthy();
    expect(mockClerkUser.setProfileImage).not.toHaveBeenCalled();
  });

  it("says so when the library is refused, with no cover left", async () => {
    const library = await openLibrary();
    await library.refuse();
    expect(screen.queryByText(COVER)).toBeNull();
    expect(screen.getByText("Photo not saved")).toBeTruthy();
  });

  it("clears the cover when the picture is not saved", async () => {
    mockClerkUser.setProfileImage.mockRejectedValue(new Error("network"));
    const library = await openLibrary();
    await library.answer({ canceled: false, assets: [{ uri: PICKED }] });
    expect(await screen.findByText("Photo not saved")).toBeTruthy();
    expect(screen.queryByText(COVER)).toBeNull();
  });
});
