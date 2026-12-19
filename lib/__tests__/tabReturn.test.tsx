import { act } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { router, Stack, Tabs, useNavigationContainerRef, useRootNavigationState, useSegments, type Href } from "expo-router";
import { useEffect } from "react";
import { Text } from "react-native";

import { leaveToTab, openFromNotification, openTab, pathInFront } from "@/lib/tabReturn";

type Route = { name: string; state?: { index?: number; routes: Route[] } };
const navigation: { ref: { getRootState: () => unknown } | null; inFront: string | null } = { ref: null, inFront: null };
const rootState = () => navigation.ref?.getRootState() as { routes: Route[] };

function Root() {
  const ref = useNavigationContainerRef();
  // What the push hook reads: the router's own segments and root state.
  const inFront = pathInFront(useSegments(), useRootNavigationState());
  useEffect(() => {
    navigation.ref = ref;
    navigation.inFront = inFront;
  }, [ref, inFront]);
  return <Stack />;
}
const Leaf = () => <Text>leaf</Text>;
const app = {
  _layout: Root,
  "(tabs)/_layout": () => <Tabs />,
  "(tabs)/home": Leaf,
  "(tabs)/orders": Leaf,
  "order/[id]": Leaf,
  checkout: Leaf,
};

/** The root stack, bottom first. */
function stack(): Route[] {
  const top = rootState().routes;
  return top[0]?.state?.routes ?? top;
}
const names = () => stack().map((route) => route.name);
/** The tab in front on the shell at the top of the stack. */
function openTabName() {
  const shell = stack().at(-1)?.state;
  return shell?.routes[shell.index ?? 0]?.name;
}

async function open(...hrefs: string[]) {
  await renderRouter(app, { initialUrl: hrefs[0] });
  for (const href of hrefs.slice(1)) await act(async () => router.push(href as Href));
}

describe("going back to a tab from a pushed screen", () => {
  it("is why this module exists: replace and navigate stack a second tab shell", async () => {
    await open("/(tabs)/home", "/order/1", "/checkout");
    await act(async () => router.replace("/(tabs)/home"));
    expect(names()).toEqual(["(tabs)", "order/[id]", "(tabs)"]);
    await act(async () => router.navigate("/(tabs)/orders"));
    expect(names()).toEqual(["(tabs)", "order/[id]", "(tabs)"]);
  });

  it("leaveToTab pops to the one shell and opens the tab on it", async () => {
    await open("/(tabs)/home", "/order/1", "/checkout");
    await act(async () => leaveToTab(router, "/(tabs)/orders"));
    expect(names()).toEqual(["(tabs)"]);
    expect(openTabName()).toBe("orders");
  });

  it("leaveToTab takes the place of a screen a link opened alone", async () => {
    await open("/checkout");
    await act(async () => leaveToTab(router, "/(tabs)/home"));
    expect(names()).toEqual(["(tabs)"]);
    expect(openTabName()).toBe("home");
  });

  it("openTab pops to the shell from a pushed screen", async () => {
    await open("/(tabs)/home", "/order/1");
    await act(async () => openTab(router, "/(tabs)/orders"));
    expect(names()).toEqual(["(tabs)"]);
    expect(openTabName()).toBe("orders");
  });

  it("openTab switches tab when it is already on the shell", async () => {
    await open("/(tabs)/home");
    await act(async () => openTab(router, "/(tabs)/orders"));
    expect(names()).toEqual(["(tabs)"]);
    expect(openTabName()).toBe("orders");
  });
});

describe("opening the screen a tapped notification names", () => {
  it("reads the address of the screen in front", async () => {
    await open("/(tabs)/home", "/order/1");
    expect(navigation.inFront).toBe("/order/1");
    await act(async () => router.push("/checkout"));
    expect(navigation.inFront).toBe("/checkout");
  });

  it("does not open a second copy of the order already in front", async () => {
    await open("/(tabs)/home", "/order/1");
    await act(async () => openFromNotification(router, "/order/1", navigation.inFront));
    expect(names()).toEqual(["(tabs)", "order/[id]"]);
  });

  it("opens another order above the one in front", async () => {
    await open("/(tabs)/home", "/order/1");
    await act(async () => openFromNotification(router, "/order/2", navigation.inFront));
    expect(names()).toEqual(["(tabs)", "order/[id]", "order/[id]"]);
  });

  it("always opens an address that carries a query", async () => {
    await open("/(tabs)/home", "/order/1");
    await act(async () => openFromNotification(router, "/order/1?print=1", navigation.inFront));
    expect(names()).toEqual(["(tabs)", "order/[id]", "order/[id]"]);
  });

  it("keeps every open screen under a notice that opens a tab", async () => {
    // Popping to the shell here threw away the order, checkout or form the person
    // was in, and a screen with a leave guard swallowed the tap (PR 697 review).
    await open("/(tabs)/home", "/order/1", "/checkout");
    await act(async () => openFromNotification(router, "/(tabs)/orders", navigation.inFront));
    expect(names()).toEqual(["(tabs)", "order/[id]", "checkout", "(tabs)"]);
    expect(openTabName()).toBe("orders");
  });

  it("never pops for a notice that opens a tab", () => {
    const above = { canDismiss: () => true, push: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), replace: jest.fn() };
    openFromNotification(above, "/(tabs)/notifications", "/checkout");
    expect(above.push).toHaveBeenCalledWith("/(tabs)/notifications");
    expect(above.dismissTo).not.toHaveBeenCalled();
    expect(above.replace).not.toHaveBeenCalled();
    expect(above.navigate).not.toHaveBeenCalled();
  });

  it("switches tab for a notice that opens a tab when nothing is above the shell", async () => {
    await open("/(tabs)/home");
    await act(async () => openFromNotification(router, "/(tabs)/orders", navigation.inFront));
    expect(names()).toEqual(["(tabs)"]);
    expect(openTabName()).toBe("orders");
  });
});
