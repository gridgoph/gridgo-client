import { productCategoriesNow } from "@/lib/api";
import { firstPrintChoices, printPlanAction, printPlanTitle } from "@/lib/firstPrint";

describe("the first print question", () => {
  const choices = firstPrintChoices(productCategoriesNow());

  it("offers the app's own categories, documents first, each with its own drawing", () => {
    expect(choices[0].kind).toBe("document");
    expect(new Set(choices.map((choice) => choice.kind)).size).toBe(choices.length);
    expect(choices.every((choice) => choice.examples)).toBe(true);
  });

  it("still offers a category added later", () => {
    const [known] = productCategoriesNow();
    const [added] = firstPrintChoices([{ ...known, code: "something_new", name: "Something new" }]);
    expect(added).toMatchObject({ code: "something_new", kind: "sticker", noun: "print", examples: null });
  });

  it("makes the last page from both answers, or from what there is", () => {
    expect(printPlanTitle({ noun: "merch" }, "quality")).toBe("Merch, quality first");
    expect(printPlanTitle(null, "speed")).toBe("Your first print, soonest first");
    expect(printPlanTitle(null, undefined)).toBe("Your first print");
    expect(printPlanAction({ name: "Merch" })).toBe("Start with Merch");
    expect(printPlanAction(null)).toBe("Start my first print");
  });
});
