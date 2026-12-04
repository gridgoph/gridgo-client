import * as api from "@/lib/api";
import { invalidate, setLiveOwner } from "@/lib/live";
import { readCurrentOrders, recentOrders, refreshRecentOrders } from "@/lib/recentOrders";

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

it("retires visible orders immediately and lets an old consumer see only the replacement", async () => {
  const oldRows = [{ id: "old" }] as api.Order[];
  const currentRows = [{ id: "current" }] as api.Order[];
  const read = jest.spyOn(api, "listOrders").mockResolvedValueOnce(oldRows);
  try {
    await refreshRecentOrders();
    expect(recentOrders()).toEqual(oldRows);
    let finishOld!: (rows: api.Order[]) => void;
    let finishNew!: (rows: api.Order[]) => void;
    read.mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { finishNew = resolve; }));
    const publish = jest.fn();
    const old = refreshRecentOrders().then(publish);
    invalidate("orders");
    expect(recentOrders()).toBeNull();
    const fresh = refreshRecentOrders();
    finishOld(oldRows);
    await Promise.resolve();
    expect(recentOrders()).toBeNull();
    expect(publish).not.toHaveBeenCalled();
    finishNew(currentRows);
    await Promise.all([fresh, old]);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(currentRows);
    expect(recentOrders()).toEqual(currentRows);

    read.mockRejectedValueOnce(new Error("offline"));
    await expect(refreshRecentOrders()).rejects.toThrow("offline");
    expect(recentOrders()).toBeNull();
  } finally {
    invalidate("orders");
    read.mockRestore();
  }
});

it("does not start a replacement under the next account", async () => {
  setLiveOwner("leaving-client");
  let finish!: (orders: api.Order[]) => void;
  const read = jest.spyOn(api, "listOrders").mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  try {
    const pending = readCurrentOrders();
    invalidate();
    setLiveOwner("arriving-client");
    finish([]);
    await expect(pending).rejects.toThrow("The account changed");
    expect(read).toHaveBeenCalledTimes(1);
    expect(recentOrders()).toBeNull();
  } finally {
    setLiveOwner(null);
    read.mockRestore();
  }
});

it("lets Home finish its invalidated batch while the call sweep fetches the current orders", async () => {
  let finishOld!: (rows: api.Order[]) => void;
  let finishFresh!: (rows: api.Order[]) => void;
  const read = jest.spyOn(api, "listOrders")
    .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }))
    .mockImplementationOnce(() => new Promise((resolve) => { finishFresh = resolve; }));
  try {
    const home = refreshRecentOrders();
    const calls = readCurrentOrders();
    expect(read).toHaveBeenCalledTimes(1);
    invalidate("orders");
    finishOld([{ id: "superseded" }] as api.Order[]);
    await expect(home).resolves.toBeNull();
    expect(recentOrders()).toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
    const homeFollowUp = refreshRecentOrders();
    const rows = [{ id: "current" }] as api.Order[];
    finishFresh(rows);
    await expect(calls).resolves.toEqual(rows);
    await expect(homeFollowUp).resolves.toEqual(rows);
    expect(recentOrders()).toEqual(rows);
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    invalidate("orders");
    read.mockRestore();
  }
});
