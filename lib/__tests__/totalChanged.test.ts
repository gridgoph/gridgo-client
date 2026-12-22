import { placeErrorLine } from "@/lib/totalChanged";

const at = (totalMinor: number) => ({ totalMinor, downpaymentMinor: totalMinor });

it("names the total on screen after another change, and goes once the total is back", () => {
  const from = at(59775);
  const moved = { from, to: at(62675), paidByQr: true };
  expect(placeErrorLine(moved, from)).toContain("from ₱597.75 to ₱626.75.");
  expect(placeErrorLine(moved, moved.to)).toContain("to ₱626.75.");
  const down = placeErrorLine(moved, at(56875));
  expect(down).toContain("from ₱597.75 to ₱568.75.");
  // Only a higher total asks a client who paid to message first.
  expect(down).not.toContain("Already paid?");
  expect(placeErrorLine(moved, at(59775))).toBeNull();
  expect(placeErrorLine("Try again.", from)).toBe("Try again.");
});
