import {
  PRIORITIES,
  displayOrder,
  movePriority,
  priorityDrag,
  isCompleteRanking,
  rankOf,
  rankingSentence,
  sameRanking,
  togglePlacement,
  type Priority,
} from "@/lib/priorities";

describe("isCompleteRanking", () => {
  it("accepts all four, each once", () => {
    expect(isCompleteRanking(["speed", "quality", "cost", "distance"])).toBe(true);
  });

  it("refuses a half-made ranking", () => {
    // Two priorities cannot decide between three shops, and a matcher handed
    // one would silently ignore whatever was left out.
    expect(isCompleteRanking(["speed", "quality"])).toBe(false);
    expect(isCompleteRanking([])).toBe(false);
  });

  it("refuses a repeat, a stranger, and anything that is not a list", () => {
    expect(isCompleteRanking(["speed", "speed", "quality"])).toBe(false);
    expect(isCompleteRanking(["speed", "quality", "price"])).toBe(false);
    expect(isCompleteRanking("speed")).toBe(false);
    expect(isCompleteRanking(null)).toBe(false);
  });
});

describe("togglePlacement", () => {
  it("puts an unplaced priority next in line", () => {
    expect(togglePlacement([], "speed")).toEqual(["speed"]);
    expect(togglePlacement(["speed"], "quality")).toEqual(["speed", "quality"]);
  });

  it("takes a placed priority out along with everything after it", () => {
    // Someone correcting second place has not yet decided third. Leaving third
    // where it was would quietly promote it to second.
    expect(togglePlacement(["speed", "quality", "cost", "distance"], "quality")).toEqual(["speed"]);
  });

  it("clears the lot when the first is tapped again", () => {
    expect(togglePlacement(["speed", "quality", "cost", "distance"], "speed")).toEqual([]);
  });
});

describe("rankOf", () => {
  it("counts from one, and answers null for anything unplaced", () => {
    const order: Priority[] = ["distance", "quality"];
    expect(rankOf(order, "distance")).toBe(1);
    expect(rankOf(order, "quality")).toBe(2);
    expect(rankOf(order, "speed")).toBeNull();
  });
});

describe("rankingSentence", () => {
  it("reads the finished order back in the order it matches on", () => {
    expect(rankingSentence(["speed", "distance", "cost", "quality"])).toBe(
      "GRIDGO matches on speed, then distance, then cost, and last quality.",
    );
  });

  it("says how far a half-made one has got, without claiming it is settled", () => {
    expect(rankingSentence(["speed"])).toBe("So far: speed.");
    expect(rankingSentence([])).toBe("Nothing ranked yet.");
  });

  it("covers every priority it is given", () => {
    const sentence = rankingSentence([...PRIORITIES]);
    for (const priority of PRIORITIES) {
      expect(sentence).toContain(priority);
    }
  });
});

describe("displayOrder", () => {
  it("draws ranked cards first, so the numbers count down the screen", () => {
    // gridgo-client#127: drawn in a fixed order, this ranking read 1, 2, 4, 3.
    const order: Priority[] = ["quality", "speed", "distance", "cost"];
    const drawn = displayOrder(order);

    expect(drawn).toEqual(["quality", "speed", "distance", "cost"]);
    expect(drawn.map((priority) => rankOf(order, priority))).toEqual([1, 2, 3, 4]);
  });

  it("puts what is not ranked yet underneath, in the usual order", () => {
    expect(displayOrder(["distance"])).toEqual(["distance", "quality", "speed", "cost"]);
    expect(displayOrder([])).toEqual([...PRIORITIES]);
  });
});

describe("sameRanking", () => {
  it("matches only the same factors in the same order", () => {
    expect(sameRanking(["quality", "speed", "cost", "distance"], ["quality", "speed", "cost", "distance"])).toBe(true);
    expect(sameRanking(["quality", "speed", "distance", "cost"], ["quality", "speed", "cost", "distance"])).toBe(false);
    expect(sameRanking(["quality", "speed"], ["quality", "speed", "cost", "distance"])).toBe(false);
    expect(sameRanking(null, ["quality", "speed", "cost", "distance"])).toBe(false);
  });
});

it("moves a factor without dropping other ranks or changing the saved order", () => {
  const saved = ["quality", "speed", "cost", "distance"] as const;
  for (let from = 0; from < 4; from++) {
    for (let to = 0; to < 4; to++) {
      const order = movePriority(saved, from, to);
      expect(order[to]).toBe(saved[from]);
      expect(order.filter((value) => value !== saved[from])).toEqual(saved.filter((value) => value !== saved[from]));
      expect(isCompleteRanking(order)).toBe(true);
    }
  }
  expect(saved).toEqual(["quality", "speed", "cost", "distance"]);
});

describe("priorityDrag", () => {
  const rows = [0, 72, 144, 216].map((y) => ({ y, height: 64 }));

  it("can reach both ends including a drop beyond the list", () => {
    expect(priorityDrag(rows, 0, 216)).toEqual({ from: 0, to: 3, offset: 216 });
    expect(priorityDrag(rows, 0, 300)).toEqual({ from: 0, to: 3, offset: 216 });
    expect(priorityDrag(rows, 3, -300)).toEqual({ from: 3, to: 0, offset: -216 });
  });

  it("only changes rank after the dragging edge reaches the next row's midpoint", () => {
    expect(priorityDrag(rows, 0, 39).to).toBe(0);
    expect(priorityDrag(rows, 0, 40).to).toBe(1);
    expect(priorityDrag(rows, 3, -39).to).toBe(3);
    expect(priorityDrag(rows, 3, -40).to).toBe(2);
    expect(priorityDrag(rows, 2, 0).to).toBe(2);
  });

  it("handles wrapping, and waits for every measured row", () => {
    const wrapped = [{ y: 0, height: 60 }, { y: 68, height: 104 }, { y: 180, height: 62 }];
    expect(priorityDrag(wrapped, 1, 90).to).toBe(2);
    expect(priorityDrag(wrapped, 1, -90).to).toBe(0);
    expect(priorityDrag([wrapped[0], undefined, wrapped[2]], 0, 330).to).toBe(0);
  });
});
