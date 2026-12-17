import { Platform } from "react-native";
import { ExpressHeaderTitle } from "@/components/express/ExpressChrome";
import { serviceHeaderRight } from "@/components/orderFlow/ServiceHeaderActions";

// The steps share one screen, and options a step leaves out stay as the last
// step set them. Every step starts from this, so no pill or title carries over.
export const PLAIN_HEADER = {
  headerTitle: undefined, headerTitleContainerStyle: undefined, headerRightContainerStyle: undefined,
  headerRight: serviceHeaderRight,
};

/** A title too long for one line beside the bell: it takes the room left and wraps. */
export const QUESTION_HEADER = {
  ...PLAIN_HEADER,
  // The stack calls headerTitle inline. Mount the stateful title as a component.
  headerTitle: (props: Parameters<typeof ExpressHeaderTitle>[0]) => <ExpressHeaderTitle {...props} wrap />,
  ...(Platform.OS === "ios" ? {} : {
    headerTitleContainerStyle: { flexGrow: 1, flexShrink: 1 },
    headerRightContainerStyle: { flexGrow: 0, flexBasis: "auto" as const },
  }),
};
