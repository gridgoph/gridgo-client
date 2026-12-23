import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { BottomPanel, PrimaryButton, useRevealAction } from "@/components/express/AcceptFirstParts";
import { renderScreen } from "@/test/renderScreen";

// dev-paymentlabels-20261218, item 5: at 1.35 text the reference and "Send new
// receipt" were under a 1600px screen and nothing scrolled.

const panel = (
  <HeaderHeightContext.Provider value={80}>
    <BottomPanel>
      <Text>Send new receipt</Text>
      <TextInput accessibilityLabel="Reference number" />
    </BottomPanel>
  </HeaderHeightContext.Provider>
);

it("gives way to the screen and scrolls what does not fit", async () => {
  await renderScreen(panel);
  const scroll = screen.getByTestId("express-bottom-panel-scroll");
  expect(StyleSheet.flatten(scroll.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 1 });
  expect(scroll.props.keyboardShouldPersistTaps).toBe("handled");
});

it("clears the keyboard by the header's height too", async () => {
  await renderScreen(panel);
  const avoiding = screen.getByTestId("express-bottom-panel").parent;
  expect(avoiding?.props.keyboardVerticalOffset).toBe(80);
  expect(StyleSheet.flatten(avoiding?.props.style)).toMatchObject({ flexShrink: 1 });
});

function Receipt({ added }: { added: boolean }) {
  useRevealAction(added);
  return <PrimaryButton label="Send receipt" onPress={() => undefined} />;
}

// Redmi check, 23 Dec 2026: a delivery order's extra row left Send under the edge once a receipt was added.
it("shows Send once a receipt is added, and moves for nothing else", async () => {
  const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
  jest.spyOn(View.prototype as unknown as { measureLayout: View["measureLayout"] }, "measureLayout").mockImplementation(function (
    this: { props: { accessibilityRole?: string } },
    _root: unknown,
    done: (x: number, y: number, width: number, height: number) => void,
  ) {
    if (this.props.accessibilityRole === "button") done(16, 520, 328, 48);
  } as View["measureLayout"]);
  scrollTo.mockClear();
  try {
    const view = await renderScreen(<BottomPanel><Receipt added={false} /></BottomPanel>);
    const scroll = screen.getByTestId("express-bottom-panel-scroll");
    await fireEvent(scroll, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 540 } } });
    await fireEvent(scroll, "contentSizeChange", 360, 500);
    expect(scrollTo).not.toHaveBeenCalled();
    await view.rerender(<BottomPanel><Receipt added /></BottomPanel>);
    await fireEvent(scroll, "contentSizeChange", 360, 580);
    // 568 + the 12pt gap, less the 540 showing.
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ y: 40, animated: false }));
    await fireEvent(scroll, "contentSizeChange", 360, 600);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  } finally {
    jest.restoreAllMocks();
  }
});

describe("when the keyboard takes height from the panel", () => {
  const layout = async (height: number) =>
    fireEvent(screen.getByTestId("express-bottom-panel-scroll"), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 360, height } } });
  const focusFieldAt = (top: number) =>
    jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
      measureLayout: (_content: unknown, done: (x: number, y: number, width: number, height: number) => void) => done(16, top, 328, 48),
    } as unknown as ReturnType<typeof TextInput.State.currentlyFocusedInput>);
  let scrollTo: jest.SpyInstance;
  beforeEach(() => {
    scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
    scrollTo.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it("scrolls the field being typed in back into what is left", async () => {
    await renderScreen(panel);
    focusFieldAt(400);
    await layout(200);
    // 400 + 48 + the 12pt gap, less the 200 still showing.
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 260, animated: false });
  });

  it("leaves the panel alone when the field still shows, or nothing is focused", async () => {
    await renderScreen(panel);
    await layout(200);
    focusFieldAt(100);
    await layout(200);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  // dev-androidfixes-extras-20261218, item 3: the field showed, Send stayed under Gboard.
  it("keeps Send in view with the field, not only the field", async () => {
    await renderScreen(
      <HeaderHeightContext.Provider value={80}>
        <BottomPanel>
          <TextInput accessibilityLabel="Reference number" />
          <PrimaryButton label="Send receipt" onPress={() => undefined} />
        </BottomPanel>
      </HeaderHeightContext.Provider>,
    );
    // Send's host view sits at 520–568 in the panel's content.
    jest.spyOn(View.prototype as unknown as { measureLayout: View["measureLayout"] }, "measureLayout").mockImplementation(function (
      this: { props: { accessibilityRole?: string } },
      _root: unknown,
      done: (x: number, y: number, width: number, height: number) => void,
    ) {
      if (this.props.accessibilityRole === "button") done(16, 520, 328, 48);
    } as View["measureLayout"]);
    focusFieldAt(400);
    await layout(200);
    // 568 + the 12pt gap, less the 200 still showing; the field (400–448) shows too.
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 380, animated: false });
  });

  // Review of #678: after the keyboard went away the scroll view pulled back to the top
  // without an onScroll, the panel kept the old offset, and a refocus left Send under it.
  it("scrolls again on refocus after the keyboard was put away", async () => {
    await renderScreen(
      <HeaderHeightContext.Provider value={80}>
        <BottomPanel>
          <TextInput accessibilityLabel="Reference number" />
          <PrimaryButton label="Send receipt" onPress={() => undefined} />
        </BottomPanel>
      </HeaderHeightContext.Provider>,
    );
    jest.spyOn(View.prototype as unknown as { measureLayout: View["measureLayout"] }, "measureLayout").mockImplementation(function (
      this: { props: { accessibilityRole?: string } },
      _root: unknown,
      done: (x: number, y: number, width: number, height: number) => void,
    ) {
      if (this.props.accessibilityRole === "button") done(16, 520, 328, 48);
    } as View["measureLayout"]);
    await fireEvent(screen.getByTestId("express-bottom-panel-scroll"), "contentSizeChange", 360, 580);
    focusFieldAt(400);
    await layout(200); // keyboard up
    await layout(580); // keyboard put away: the whole panel shows
    await layout(200); // focused again
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 380, animated: false });
  });
});
