import * as api from "@/lib/api";
import { invalidate, setLiveOwner } from "@/lib/live";
import { recentOrders, refreshRecentOrders } from "@/lib/recentOrders";

it("shares the current read, rechecks live changes and isolates results between sign-ins", async () => {
  setLiveOwner("first");
  let finish!: (orders: api.Order[]) => void;
  const first = [{ id: "first-order" }] as api.Order[];
  const newer = [{ id: "current-order" }] as api.Order[];
  const read = jest.spyOn(api, "listOrders").mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  try {
    const old = refreshRecentOrders();
    expect(refreshRecentOrders()).toBe(old);
    invalidate("orders");
    read.mockResolvedValue(newer);
    await refreshRecentOrders();
    finish(first);
    await old;
    expect(recentOrders()).toEqual(newer);
    setLiveOwner("second");
    expect(recentOrders()).toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    setLiveOwner(null);
    read.mockRestore();
  }
});
