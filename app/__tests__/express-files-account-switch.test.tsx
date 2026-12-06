import { act, fireEvent, screen } from "@testing-library/react-native";

import { FilesStep } from "@/components/express/FilesStep";
import { setLiveOwner } from "@/lib/live";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";

const mockGetDocumentAsync = jest.fn();

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/nativeModules", () => ({
  FILE_PICKER_NEEDS_REBUILD: "rebuild",
  getDocumentPickerNative: () => ({ getDocumentAsync: mockGetDocumentAsync }),
}));

// gridgo-client#548 review: A opens the picker on Files, leaves, B signs in, and A's
// pick answers. It must not upload into B's draft. One press: this file holds one test.

it("drops a pick that answers after the screen closed and another account signed in", async () => {
  setLiveOwner("client_a");
  useExpress.getState().reset();
  const upload = jest.fn();
  useExpress.setState({ upload });
  let answer!: (result: unknown) => void;
  mockGetDocumentAsync.mockReturnValue(new Promise((resolve) => (answer = resolve)));

  const { unmount } = await renderScreen(<FilesStep />);
  fireEvent.press(screen.getByRole("button", { name: "This phone" }));
  expect(mockGetDocumentAsync).toHaveBeenCalledTimes(1);

  unmount();
  setLiveOwner(null);
  setLiveOwner("client_b");
  useExpress.getState().reset();
  useExpress.setState({ upload });

  await act(async () => {
    answer({ canceled: false, assets: [{ uri: "file:///cache/a-plan.pdf", name: "a-plan.pdf", mimeType: "application/pdf", size: 4096 }] });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(upload).not.toHaveBeenCalled();
});
