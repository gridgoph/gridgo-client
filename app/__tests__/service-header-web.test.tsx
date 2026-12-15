import { openCategory } from "@/test/serviceHeader";

// jest-expo resolves .native.js by default. Load Expo's actual web stack view.
jest.mock("expo-router/build/react-navigation/native-stack/views/NativeStackView", () =>
  jest.requireActual("expo-router/build/react-navigation/native-stack/views/NativeStackView.js"),
);

// Keep the native test host for layout measurements (no browser ResizeObserver).
it("opens a category in the web stack", () => openCategory("web"));
