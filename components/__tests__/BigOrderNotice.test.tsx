import { act, render, screen } from "@testing-library/react-native";

import { GroupBigOrderNotice, ExpressBigOrderNotice } from "@/components/BigOrderNotice";
import { checkBigOrder, type BigOrderCheck, type StoredFile } from "@/lib/api";
import { defaultPrint } from "@/lib/express";
import { useExpress } from "@/store/express";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  checkBigOrder: jest.fn(),
}));

const big = { isBigOrder: true, triggers: [
  { serviceId: "ap_document_printing", subcategoryCode: "document_printing", express: "documents",
    serviceName: "Documents", orderedQuantity: 1000, limitQuantity: 1000, limitUnit: "pages" },
] };

it("ignores a late group check after the host's page count changes", async () => {
  let finish!: (check: BigOrderCheck) => void;
  jest.mocked(checkBigOrder).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValueOnce({ isBigOrder: false, triggers: [] });
  const { rerender } = await render(<GroupBigOrderNotice pages={1000} />);
  expect(checkBigOrder).toHaveBeenCalledWith([{ express: "documents", quantity: 1000 }]);
  await rerender(<GroupBigOrderNotice pages={999} />);
  await act(async () => finish(big));
  expect(screen.queryByText(/Big order/)).toBeNull();
});

it("uses the printer page count without disclosing files, and clears the notice on rollback", async () => {
  useExpress.setState({ prints: [defaultPrint({ fileId: "file" } as StoredFile)] });
  jest.mocked(checkBigOrder).mockResolvedValueOnce(big).mockRejectedValueOnce(new Error("not_found"));
  const { rerender } = await render(<ExpressBigOrderNotice pages={1000} />);
  expect(await screen.findByText("Big order · Documents · 1,000 pages")).toBeTruthy();
  expect(checkBigOrder).toHaveBeenCalledWith([{ express: "documents", quantity: 1000 }]);
  await rerender(<ExpressBigOrderNotice pages={1001} />);
  expect(screen.queryByText(/Big order/)).toBeNull();
});
