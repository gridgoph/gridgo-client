import { fireEvent, screen } from "@testing-library/react-native";

import HowSoonScreen from "@/app/request/how-soon";
import { useHowSoon } from "@/store/howSoon";
import { useReorderJob } from "@/store/reorderJob";
import { setHowSoonParams } from "@/test/howSoonHarness";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/howSoonHarness").howSoonRouter((href: unknown) => mockPush(href)));
jest.mock("@/lib/api", () => jest.requireActual("@/test/howSoonHarness").howSoonApiMock());

// A Reorder set its job up before asking: "Plan it for later" continues it,
// past answers and files included.
it("continues a prepared reorder job without starting a new one", async () => {
  setHowSoonParams({});
  useHowSoon.getState().open({ category: "document_publication", subcategory: "document_printing" });
  const jobId = useReorderJob.getState().start({
    subcategory: "document_printing",
    answers: { quantity: 2, pricingUnit: "per_page", packageQty: null, options: [], measurement: null, measureUnit: null },
    files: [{ fileId: "f1", name: "thesis.pdf", contentType: "application/pdf" }],
    lineId: null,
    artworkNote: null,
  });
  await renderScreen(<HowSoonScreen />);

  await fireEvent.press(screen.getByTestId("how-soon-regular"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/request/when",
    params: { subcategory: "document_printing", category: "document_publication" },
  });
  expect(useReorderJob.getState().job?.id).toBe(jobId);
  expect(useReorderJob.getState().job?.files).toHaveLength(1);
});
