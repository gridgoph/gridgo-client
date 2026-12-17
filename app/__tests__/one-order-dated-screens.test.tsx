import { act, screen } from "@testing-library/react-native";

import HowSoonScreen from "@/app/request/how-soon";
import WhenScreen from "@/app/request/when";
import { useCart } from "@/store/cart";
import { draftFor, useOrderResume } from "@/store/orderResume";
import { useReorderJob } from "@/store/reorderJob";
import { useSession } from "@/store/session";
import { setFlows } from "@/test/flowSwitches";
import { renderScreen } from "@/test/renderScreen";
import { file } from "@/test/serviceOrder";

const mockReplace = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: unknown }) => {
    const { Text } = jest.requireActual("react-native");
    return <Text testID="redirect">{JSON.stringify(href)}</Text>;
  },
  useFocusEffect: () => undefined,
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: mockReplace }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  deadlineDays: jest.fn(() => new Promise(() => {})),
  matchShop: jest.fn(() => new Promise(() => {})),
}));

const sentTo = () => JSON.parse(screen.getByTestId("redirect").props.children);
const documents = { pathname: "/services", params: { category: "document_publication", product: "ap_document_printing" } };
const plans = { pathname: "/services", params: { category: "specialized_prototyping", product: "ap_plans" } };

beforeEach(() => {
  mockParams = {};
  setFlows({});
  useCart.setState({ cartId: null, cart: null, hydrated: true, loading: false, busy: false, error: null });
});

// gridgo-client#661: "dated orders no longer open the old screens", whatever led here.
it.each([
  [{}, documents],
  [{ plan: "blue_paper", category: "specialized_prototyping", subcategory: "digital_blueprint_white_paper" }, plans],
])("leaves the old question for the one order flow: %j", async (params, href) => {
  mockParams = params;
  setFlows({ one: true });
  await renderScreen(<HowSoonScreen />);
  expect(sentTo()).toEqual(href);
  expect(screen.queryByText("How soon do you need it?")).toBeNull();
});

it.each([
  [{ category: "marketing_collateral", subcategory: "flyers" }, { pathname: "/services", params: { category: "marketing_collateral" } }],
  [{ category: "document_publication", subcategory: "document_printing" }, documents],
  [{}, "/request/category"],
])("leaves the old date step for the one order flow: %j", async (params, href) => {
  mockParams = params;
  setFlows({ one: true });
  await renderScreen(<WhenScreen />);
  expect(sentTo()).toEqual(href);
});

it("leaves the old question when the switch arrives after it opened", async () => {
  await renderScreen(<HowSoonScreen />);
  expect(screen.getByText("How soon do you need it?")).toBeTruthy();
  await act(async () => setFlows({ one: true }));
  expect(sentTo()).toEqual(documents);
});

it("still moves a basket group to another date", async () => {
  mockParams = { mode: "group", category: "marketing_collateral", subcategory: "flyers" };
  setFlows({ one: true });
  await renderScreen(<WhenScreen />);
  expect(screen.queryByTestId("redirect")).toBeNull();
});

it.each([[HowSoonScreen], [WhenScreen]])("keeps the old screens with both switches off", async (Screen) => {
  mockParams = { category: "marketing_collateral", subcategory: "flyers" };
  await renderScreen(<Screen />);
  expect(screen.queryByTestId("redirect")).toBeNull();
});

// "Order the regular way" pressed on Express just before the switch arrived: the file was dropped.
it("brings a file handed on from Express when the switch arrives late", async () => {
  mockReplace.mockClear();
  useOrderResume.getState().reset();
  useSession.setState({ user: { id: "client_1", role: "client" } as never });
  useReorderJob.getState().start({ subcategory: "document_printing", answers: {}, files: [{ fileId: file.fileId, name: file.originalFilename, contentType: "application/pdf" }], lineId: null } as never);
  mockParams = { category: "document_publication", subcategory: "document_printing" };
  await renderScreen(<WhenScreen />);
  await act(async () => setFlows({ one: true }));
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/services", params: { category: "document_publication", resume: "1" } });
  expect(draftFor("client_1")).toMatchObject({ product: "ap_document_printing", fileIds: [file.fileId] });
});
