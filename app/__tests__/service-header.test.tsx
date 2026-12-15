import { openCategory } from "@/test/serviceHeader";

it.each(["ios", "android"] as const)("opens a category in the %s stack", openCategory);
