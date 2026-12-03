import { makeInert } from "@/lib/inert";

// Re-check of #517: Tab reached links inside Home's unseen measuring card on web.
describe("makeInert", () => {
  it("closes a web element to focus and assistive technology", () => {
    const attributes: Record<string, string> = {};
    const element = { inert: false, setAttribute: (name: string, value: string) => (attributes[name] = value) };
    makeInert(element);
    expect(element.inert).toBe(true);
    expect(attributes).toEqual({ inert: "", "aria-hidden": "true" });
  });

  it("leaves a native view or nothing alone", () => {
    expect(() => makeInert(null)).not.toThrow();
    const native = { measure: jest.fn() };
    makeInert(native);
    expect(native).toEqual({ measure: native.measure });
  });
});
