import { fireEvent, screen } from "@testing-library/react-native";

import HowSoonScreen from "@/app/request/how-soon";
import { useHowSoon } from "@/store/howSoon";
import { useReorderJob } from "@/store/reorderJob";
import { setHowSoonParams } from "@/test/howSoonHarness";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/howSoonHarness").howSoonRouter((href: unknown) => mockPush(href)));
jest.mock("@/lib/api", () => jest.requireActual("@/test/howSoonHarness").howSoonApiMock());

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  setHowSoonParams({});
  useHowSoon.getState().open();
  useReorderJob.getState().start({ subcategory: "flyers", answers: {} as never, files: null, lineId: null, artworkNote: null });
});

it("starts a regular document order on the date step for plan it for later", async () => {
  await renderScreen(<HowSoonScreen />);

  await fireEvent.press(screen.getByTestId("how-soon-regular"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/request/when",
    params: { subcategory: "document_printing", category: "document_publication" },
  });
  expect(mockPush).not.toHaveBeenCalledWith(expect.objectContaining({ pathname: "/express" }));
  // A fresh job: nothing from an earlier one rides along.
  expect(useReorderJob.getState().job).toBeNull();
  expect(api.recordFunnel).toHaveBeenCalledWith({ kind: "product_viewed", productCode: "document_printing" });
  expect(useHowSoon.getState().answer).toBe("regular");
});
