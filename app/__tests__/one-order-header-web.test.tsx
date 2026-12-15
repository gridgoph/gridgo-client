import { walkOrderHeaders } from "@/test/oneOrderHeader";

jest.mock("expo-router/build/react-navigation/native-stack/views/NativeStackView", () =>
  jest.requireActual("expo-router/build/react-navigation/native-stack/views/NativeStackView.js"),
);

it.each(["now", "dated"] as const)("keeps the web stack through checkout (%s)", mode => walkOrderHeaders("web", mode));
