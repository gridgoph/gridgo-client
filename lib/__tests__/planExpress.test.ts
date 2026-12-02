import {
  expressPlanHref,
  planExpressFor,
  planFilesLine,
  planTypeForName,
  planTypeParam,
  showsOperationsQuotes,
  SHOW_SPECIALIZED_QUOTES,
} from "@/lib/planExpress";

describe("planTypeForName (35BF569B)", () => {
  it("reads the three plan cards the way the report names them", () => {
    expect(planTypeForName("Whiteprint")).toBe("whiteprint");
    expect(planTypeForName("Digital Blueprint (White paper)")).toBe("blue_ink");
    expect(planTypeForName("Digital Blueprint (Blue Paper)")).toBe("blue_paper");
    expect(planTypeForName("digital blueprint, blue paper")).toBe("blue_paper");
  });

  it("leaves every other specialty product to the scheduling flow", () => {
    expect(planTypeForName("Blueprint & CAD plotting")).toBeNull();
    expect(planTypeForName("3D Printing & Scale Models")).toBeNull();
    expect(planTypeForName("Packaging & Box Production")).toBeNull();
    expect(planTypeForName("Ammonia blueprint")).toBeNull();
  });
});

describe("planExpressFor", () => {
  it("only turns a plan card into Express on Specialized & Prototyping", () => {
    expect(planExpressFor("specialized_prototyping", { name: "Digital Blueprint (White paper)" })).toEqual({
      planType: "blue_ink",
      line: "Blue ink on white paper",
    });
    expect(planExpressFor("marketing_collateral", { name: "Whiteprint" })).toBeNull();
    expect(planExpressFor(undefined, { name: "Whiteprint" })).toBeNull();
  });
});

describe("the quotes switch", () => {
  it("hides Operations' quotes on Specialized & Prototyping only, while the switch is off", () => {
    expect(SHOW_SPECIALIZED_QUOTES).toBe(false);
    expect(showsOperationsQuotes("specialized_prototyping")).toBe(false);
    expect(showsOperationsQuotes("recognition_awards_signage")).toBe(true);
    expect(showsOperationsQuotes("marketing_collateral")).toBe(true);
  });
});

describe("the Express route", () => {
  it("opens Express with the plan type, and reads it back", () => {
    expect(expressPlanHref("blue_paper")).toEqual({ pathname: "/express", params: { plan: "blue_paper" } });
    expect(planTypeParam("whiteprint")).toBe("whiteprint");
    expect(planTypeParam(["blue_ink"])).toBe("blue_ink");
    expect(planTypeParam("colour")).toBeNull();
    expect(planTypeParam(undefined)).toBeNull();
  });

  it("tells the Files step which plan it prints", () => {
    expect(planFilesLine("whiteprint")).toBe("Prints as a whiteprint. PDF or photos; we read the size from your file.");
    expect(planFilesLine("blue_paper")).toBe("Prints in blue ink on blue paper. PDF or photos; we read the size from your file.");
  });
});
