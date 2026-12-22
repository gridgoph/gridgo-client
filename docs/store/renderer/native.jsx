// Use NativeWind's web adapters, including contentContainerClassName on lists.
// Only app code receives the selected platform. RN Web itself stays on web.
import { Platform as Web } from "react-native-web";
export * from "react-native-css/components";
const OS = window.storeDevice.platform;
export const Platform = { ...Web, OS, select: (choices) => choices[OS] ?? choices.default };
