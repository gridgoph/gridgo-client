import { cancelJobCopy, forgetJobLines, jobLinesNow, recordJobLine } from "@/lib/jobLines";
import { useReorderJob } from "@/store/reorderJob";

beforeEach(() => {
  forgetJobLines();
  useReorderJob.getState().clear();
});

describe("the lines a print job added", () => {
  it("holds every line the current job added, once each", () => {
    const generation = useReorderJob.getState().generation;
    recordJobLine(generation, "cline_a");
    recordJobLine(generation, "cline_b");
    recordJobLine(generation, "cline_a");
    expect(jobLinesNow()).toEqual(["cline_a", "cline_b"]);
  });

  it("gives a new job none of the last job's lines", () => {
    recordJobLine(useReorderJob.getState().generation, "cline_a");
    useReorderJob.getState().clear(); // `beginPrintJob`
    expect(jobLinesNow()).toEqual([]);
    recordJobLine(useReorderJob.getState().generation, "cline_b");
    expect(jobLinesNow()).toEqual(["cline_b"]);
  });

  it("forgets them once the job is cancelled", () => {
    recordJobLine(useReorderJob.getState().generation, "cline_a");
    forgetJobLines();
    expect(jobLinesNow()).toEqual([]);
  });

  it("names what comes out of the order, and says the rest stays", () => {
    expect(cancelJobCopy(["Booklets"])).toEqual({
      question: "Cancel this print?",
      body: "Booklets comes out of your order. Anything else in your order stays.",
    });
    expect(cancelJobCopy(["Booklets", "Booklets"]).body).toBe(
      "The 2 items you added come out of your order. Anything else in your order stays.",
    );
  });
});
