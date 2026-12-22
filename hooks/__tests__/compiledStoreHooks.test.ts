import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { transformSync } from "@babel/core";
import { act, renderHook } from "@testing-library/react-native";

import { createPaymentDraft } from "@/store/checkoutPayment";

/**
 * The app is built with the React Compiler (`app.json`, `reactCompiler`) and
 * Jest is not. A store called as a hook under a name that does not start with
 * "use" is cached like any function, its hooks are skipped on the next render,
 * and the screen crashes on the phone alone (23 Dec 2026).
 */
const ROOT = join(__dirname, "../..");

function compiled<T>(file: string): T {
  const filename = join(ROOT, file);
  const { code } = transformSync(readFileSync(filename, "utf8"), {
    filename,
    configFile: false,
    babelrc: false,
    presets: [[require.resolve("@babel/preset-typescript"), {}]],
    plugins: [require.resolve("babel-plugin-react-compiler"), require.resolve("@babel/plugin-transform-modules-commonjs")],
  })!;
  expect(code).toContain("compiler-runtime");
  const mod = { exports: {} as T };
  new Function("require", "module", "exports", code!)((id: string) => jest.requireActual(id), mod, mod.exports);
  return mod.exports;
}

it("reads the receipt amount on every render once compiled", async () => {
  const { useReceiptAmount } = compiled<typeof import("@/hooks/useReceiptAmount")>("hooks/useReceiptAmount.ts");
  const store = createPaymentDraft();
  const { result, rerender } = await renderHook(
    ({ fileId, due }: { fileId: string | null; due: number }) => useReceiptAmount(store, fileId, due),
    { initialProps: { fileId: null as string | null, due: 100 } },
  );
  await rerender({ fileId: null, due: 100 });
  await rerender({ fileId: "f1", due: 100 });
  await rerender({ fileId: "f1", due: 200 });
  expect(result.current).toBe(100);
  await act(async () => store.getState().reset());
  expect(result.current).toBeNull();
});

it("never calls a store as a hook under another name", () => {
  const sources = (dir: string): string[] =>
    readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sources(path);
      return /\.tsx?$/.test(entry.name) ? [path] : [];
    });
  const found = ["app", "components", "hooks"].flatMap(sources).flatMap((path) =>
    readFileSync(join(ROOT, path), "utf8")
      .split("\n")
      .filter((line) => /^\s*const .*= (?!use[A-Z])[a-z]\w*\(\((state|s)\) =>/.test(line))
      .map((line) => `${relative(ROOT, join(ROOT, path))}: ${line.trim()}`),
  );
  expect(found).toEqual([]);
});
