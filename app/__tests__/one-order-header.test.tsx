import { walkOrderHeaders } from "@/test/oneOrderHeader";

describe.each(["android", "ios"] as const)("%s order headers", os => {
  it.each(["now", "dated"] as const)("keeps the same stack through checkout (%s)", mode => walkOrderHeaders(os, mode));
});
