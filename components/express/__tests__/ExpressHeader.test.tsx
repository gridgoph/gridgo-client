import { ExpressHeaderPill, expressHeaderRightItemsIOS } from "@/components/express/ExpressChrome";
import { HeaderNotificationBell } from "@/components/HeaderNotificationBell";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("expo-router/react-navigation", () => ({ HeaderTitle: () => null }));

/**
 * On iPhone the Express pill and the bell are two bar items. As one custom
 * view they shared a single iOS 26 glass capsule, which is what looked odd.
 */
it("gives the iPhone header the pill on its own and the bell in its usual button", () => {
  const [pill, bell] = expressHeaderRightItemsIOS();
  expect(pill).toMatchObject({ type: "custom", hidesSharedBackground: true });
  // The pill that shrinks to its bolt at large text, as on the other platforms.
  expect(pill.element.type).toBe(ExpressHeaderPill);
  expect(bell.type).toBe("custom");
  expect(bell.element.type).toBe(HeaderNotificationBell);
  expect(bell).not.toHaveProperty("hidesSharedBackground");
});
