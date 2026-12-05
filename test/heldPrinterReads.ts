import type { ExpressPrintersRead, readExpressPrinters } from "@/lib/api";

type Read = typeof readExpressPrinters;

/** One `POST /express/shops` held open until the test answers it. */
export type HeldRead = {
  body: Parameters<Read>[0];
  aborted: boolean;
  resolve: (read: ExpressPrintersRead) => void;
  reject: (error: unknown) => void;
};

/**
 * Holds every printer read the mock receives, and honours its abort signal
 * the way `fetch` does, so a test can answer, fail or overtake each read.
 */
export function holdPrinterReads(mock: jest.MockedFunction<Read>): HeldRead[] {
  const reads: HeldRead[] = [];
  mock.mockImplementation(
    (body, signal) =>
      new Promise((resolve, reject) => {
        const held: HeldRead = { body, aborted: false, resolve, reject };
        signal?.addEventListener("abort", () => {
          held.aborted = true;
          reject(new Error("Request cancelled"));
        });
        reads.push(held);
      }),
  );
  return reads;
}
