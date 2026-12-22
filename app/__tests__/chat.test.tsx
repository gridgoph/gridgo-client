import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import ChatListScreen from "@/app/chat/index";
import ChatThreadScreen from "@/app/chat/[thread]";
import type * as api from "@/lib/api";

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockStackScreen = jest.fn((_props: { options?: unknown }) => null);
let mockParams: { thread?: string; orderRef?: string } = {};
let mockCanGoBack = true;

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: jest.fn(),
    canGoBack: () => mockCanGoBack,
  }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void | (() => void)) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(effect, [effect]);
  },
  Stack: { Screen: (props: { options?: { headerRight?: () => ReactElement; headerTitle?: () => ReactElement } }) => {
    mockStackScreen(props);
    return props.options?.headerRight?.() ?? props.options?.headerTitle?.() ?? null;
  } },
}));

jest.mock("react-native-keyboard-controller", () => {
  const { View } = jest.requireActual("react-native");
  return { KeyboardAvoidingView: View };
});

type SupportChatMe = Awaited<ReturnType<typeof api.getSupportChatMe>>;
type SupportChatRead = Awaited<ReturnType<typeof api.markSupportChatRead>>;

const mockGetSupportChatMe = jest.fn<Promise<SupportChatMe>, unknown[]>(async () => ({
  thread: null,
  threads: [],
  messages: [],
  unreadCount: 0,
}));
const mockGetSupportChatThread = jest.fn();
const mockOpenSupportChatThread = jest.fn();
const mockSendSupportChatMessage = jest.fn();
const mockDeleteSupportChatThread = jest.fn();
const mockGetDocumentAsync = jest.fn();
const mockUploadFile = jest.fn();
const mockMarkSupportChatRead = jest.fn<Promise<SupportChatRead>, unknown[]>(async () => ({
  thread: null,
  unreadCount: 0,
}));

jest.mock("@/lib/api", () => ({
  uploadFile: (...args: unknown[]) => mockUploadFile(...args),
  ApiError: jest.requireActual("@/lib/api").ApiError,
  getSupportChatMe: (...args: unknown[]) => mockGetSupportChatMe(...args),
  getSupportChatThread: (...args: unknown[]) => mockGetSupportChatThread(...args),
  openSupportChatThread: (...args: unknown[]) => mockOpenSupportChatThread(...args),
  sendSupportChatMessage: (...args: unknown[]) => mockSendSupportChatMessage(...args),
  deleteSupportChatThread: (...args: unknown[]) => mockDeleteSupportChatThread(...args),
  markSupportChatRead: (...args: unknown[]) => mockMarkSupportChatRead(...args),
}));

jest.mock("@/lib/nativeModules", () => ({
  getDocumentPickerNative: () => ({
    getDocumentAsync: () => mockGetDocumentAsync(),
  }),
}));

jest.mock("@/lib/supportChatStream", () => ({
  openSupportChatStream: () => ({ close: jest.fn() }),
}));

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

const historyThread = {
  id: "2c1b0a9e-8d7c-4b3a-9f10-1234567890ab",
  partyUserId: "me",
  partyRole: "client" as const,
  lastMessageAt: "2026-09-21T03:00:00.000Z",
  lastMessagePreview: "The colours look off.",
  unreadCount: 1,
  createdAt: "2026-09-21T03:00:00.000Z",
  updatedAt: "2026-09-21T03:00:00.000Z",
};

beforeEach(() => {
  mockPush.mockClear();
  mockReplace.mockClear();
  mockStackScreen.mockClear();
  mockParams = {};
  mockCanGoBack = true;
  mockGetSupportChatMe.mockResolvedValue({ thread: null, threads: [], messages: [], unreadCount: 0 });
  mockOpenSupportChatThread.mockReset();
  mockSendSupportChatMessage.mockReset();
  mockGetSupportChatThread.mockReset();
  mockUploadFile.mockReset();
  mockGetDocumentAsync.mockReset().mockResolvedValue({
    canceled: false,
    assets: [{ name: "sample.png", uri: "file:///sample.png", mimeType: "image/png", size: 512 }],
  });
});

describe("chat history", () => {
  it("lists Operations conversations and a New chat control, not the retired peers", async () => {
    mockGetSupportChatMe.mockResolvedValue({
      thread: historyThread,
      threads: [historyThread],
      messages: [],
      unreadCount: 1,
    });
    await renderInSafeArea(<ChatListScreen />);

    expect(await screen.findByText("Operations")).toBeTruthy();
    expect(screen.getByText("The colours look off.")).toBeTruthy();
    expect(screen.getAllByLabelText("New chat").length).toBeGreaterThan(0);
    expect(screen.queryByText("Supplier")).toBeNull();
    expect(screen.queryByText("Rider")).toBeNull();
    expect(screen.queryByText("Gridbot")).toBeNull();
    expect(screen.queryByLabelText("Delete chat")).toBeNull();
    expect(screen.queryByLabelText("Message Operations")).toBeNull();
  });

  it("opens a history row", async () => {
    mockGetSupportChatMe.mockResolvedValue({
      thread: historyThread,
      threads: [historyThread],
      messages: [],
      unreadCount: 1,
    });
    await renderInSafeArea(<ChatListScreen />);
    await fireEvent.press(await screen.findByLabelText("Operations, The colours look off."));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/chat/[thread]",
      params: { thread: historyThread.id },
    });
  });

  it("recovers when the first conversation cannot be opened and passes the order reference to the draft", async () => {
    mockParams = { orderRef: "ABC1-2345" };
    mockOpenSupportChatThread.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ thread: historyThread });
    await renderInSafeArea(<ChatListScreen />);
    expect(await screen.findByText("Order #ABC1-2345")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("New chat"));
    expect(await screen.findByText("Could not start a chat")).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("New chat"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/chat/[thread]", params: { thread: historyThread.id, orderRef: "ABC1-2345" },
    });
    expect(mockSendSupportChatMessage).not.toHaveBeenCalled();
  });

  it("starts a new chat from the history screen", async () => {
    mockOpenSupportChatThread.mockResolvedValue({
      thread: { ...historyThread, id: "3d2c1b0a-9e8d-4c3b-8a21-234567890abc", lastMessageAt: null, lastMessagePreview: null, unreadCount: 0 },
    });
    await renderInSafeArea(<ChatListScreen />);
    await fireEvent.press(await screen.findByLabelText("New chat"));
    await waitFor(() => {
      expect(mockOpenSupportChatThread).toHaveBeenCalled();
    });
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/chat/[thread]",
      params: { thread: "3d2c1b0a-9e8d-4c3b-8a21-234567890abc" },
    });
  });
});

describe("a chat thread route", () => {
  it("renders Operations when the peer is a live thread", async () => {
    mockParams = { thread: historyThread.id };
    mockGetSupportChatThread.mockResolvedValue({
      thread: historyThread,
      messages: [
        {
          id: "m1",
          threadId: historyThread.id,
          senderUserId: "me",
          senderRole: "client",
          body: "Need a reprint.",
          createdAt: "2026-09-21T03:00:00.000Z",
          mine: true,
        },
      ],
    });
    await renderInSafeArea(<ChatThreadScreen />);
    expect(await screen.findByText("Need a reprint.")).toBeTruthy();
    expect(screen.getByLabelText("Message Operations")).toBeTruthy();
    expect(screen.getByLabelText("Operations, conversation details")).toBeTruthy();
    expect(screen.getAllByText("Operations")).toHaveLength(1);
    expect(screen.queryByText("Chat")).toBeNull();
  });

  it("helps with an order in an editable draft and clears it on thread change", async () => {
    mockParams = { thread: historyThread.id, orderRef: "ABC1-2345" };
    mockGetSupportChatThread.mockResolvedValue({ thread: historyThread, messages: [] });
    const { rerender } = await renderInSafeArea(<ChatThreadScreen />);
    expect((await screen.findByLabelText("Message Operations")).props.value).toBe("Order #ABC1-2345 ");
    await fireEvent.changeText(screen.getByLabelText("Message Operations"), "Draft only");
    mockParams = { thread: "3d2c1b0a-9e8d-4c3b-8a21-234567890abc", orderRef: "not an order" };
    await rerender(<ChatThreadScreen />);
    expect((await screen.findByLabelText("Message Operations")).props.value).toBe("");
    expect(mockSendSupportChatMessage).not.toHaveBeenCalled();
  });

  it("removes a pending photo without sending it or losing the draft", async () => {
    mockParams = { thread: historyThread.id };
    mockGetSupportChatThread.mockResolvedValue({ thread: historyThread, messages: [] });
    await renderInSafeArea(<ChatThreadScreen />);
    await fireEvent.changeText(await screen.findByLabelText("Message Operations"), "Keep this draft");
    await fireEvent.press(screen.getByLabelText("Add photos"));
    expect(await screen.findByText("sample.png")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Remove attached photos"));
    expect(screen.queryByText("sample.png")).toBeNull();
    expect(screen.getByDisplayValue("Keep this draft")).toBeTruthy();
    expect(mockSendSupportChatMessage).not.toHaveBeenCalled();
  });

  it("keeps the conversation visible after a picker failure and reuses a stored photo on retry", async () => {
    mockParams = { thread: historyThread.id };
    const message = { id: "m1", threadId: historyThread.id, mine: true, body: "Earlier", createdAt: historyThread.createdAt };
    mockGetSupportChatThread.mockResolvedValue({ thread: historyThread, messages: [message] });
    mockGetDocumentAsync.mockRejectedValueOnce(new Error("picker rejected"));
    mockUploadFile.mockReturnValue({ done: Promise.resolve({ fileId: "sample1" }), abort: jest.fn() });
    mockSendSupportChatMessage.mockRejectedValueOnce(new Error("failed")).mockResolvedValueOnce({
      thread: historyThread,
      message: { ...message, id: "m2", body: "Please check" },
    });
    await renderInSafeArea(<ChatThreadScreen />);
    await fireEvent.changeText(await screen.findByLabelText("Message Operations"), "Please check");
    await fireEvent.press(screen.getByLabelText("Add photos"));
    expect(await screen.findByText("Couldn’t open your files. Try again.")).toBeTruthy();
    expect(screen.getByText("Earlier")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Add photos"));
    await screen.findByText("sample.png");
    await fireEvent.press(screen.getByLabelText("Send"));
    expect(await screen.findByText("Couldn’t send. Try again.")).toBeTruthy();
    expect(screen.getByText("Earlier")).toBeTruthy();
    expect(screen.getByDisplayValue("Please check")).toBeTruthy();
    expect(screen.getByText("sample.png")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Send"));
    expect(await screen.findByText("Please check")).toBeTruthy();
    expect(screen.queryByText("sample.png")).toBeNull();
    expect(mockUploadFile).toHaveBeenCalledTimes(1);
    expect(mockSendSupportChatMessage).toHaveBeenCalledTimes(2);
    expect(mockSendSupportChatMessage).toHaveBeenLastCalledWith("Please check", historyThread.id, { attachmentFileIds: ["sample1"] });
  });

  it("sends into that conversation", async () => {
    mockParams = { thread: historyThread.id };
    mockGetSupportChatThread.mockResolvedValue({
      thread: historyThread,
      messages: [],
    });
    mockSendSupportChatMessage.mockResolvedValue({
      thread: historyThread,
      message: {
        id: "m2",
        threadId: historyThread.id,
        senderUserId: "me",
        senderRole: "client",
        body: "Need a reprint.",
        createdAt: "2026-09-21T03:01:00.000Z",
        mine: true,
      },
    });
    await renderInSafeArea(<ChatThreadScreen />);
    await screen.findByLabelText("Message Operations");
    await fireEvent.changeText(screen.getByPlaceholderText("Write to Operations"), "Need a reprint.");
    await screen.findByDisplayValue("Need a reprint.");
    await fireEvent.press(screen.getByLabelText("Send"));
    await waitFor(() => {
      expect(mockSendSupportChatMessage).toHaveBeenCalledWith("Need a reprint.", historyThread.id);
    });
  });

  it("grows its own way out when a deep link left no history behind it", async () => {
    mockCanGoBack = false;
    mockParams = { thread: "ops" };
    mockGetSupportChatMe.mockResolvedValue({ thread: null, threads: [], messages: [], unreadCount: 0 });
    await renderInSafeArea(<ChatThreadScreen />);
    expect(mockStackScreen).toHaveBeenCalled();
    const options = mockStackScreen.mock.calls[0]?.[0].options as
      | { headerLeft?: () => unknown }
      | undefined;
    expect(typeof options?.headerLeft).toBe("function");
  });

  it("answers a retired placeholder instead of rendering a blank one", async () => {
    mockParams = { thread: "supplier" };
    await renderInSafeArea(<ChatThreadScreen />);

    expect(screen.getByText("No such conversation")).toBeTruthy();
    await fireEvent.press(screen.getByText("Open chat history"));
    expect(mockReplace).toHaveBeenCalledWith("/chat");
  });
});
