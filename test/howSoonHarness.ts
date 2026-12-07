/**
 * Shared mocks for the "How soon do you need it?" screen tests
 * (`app/request/how-soon.tsx`). Each test file holds one press (AGENTS.md), so
 * the router and API mocks live here.
 */

let params: Record<string, string> = {};

export function setHowSoonParams(next: Record<string, string>) {
  params = next;
}

export function howSoonRouter(push: (href: unknown) => void) {
  return {
    useRouter: () => ({ push, replace: jest.fn(), back: jest.fn() }),
    useLocalSearchParams: () => params,
  };
}

export function howSoonApiMock() {
  return {
    ...jest.requireActual("@/lib/api"),
    deadlineDays: jest.fn(async () => ({ days: [] })),
    listAddresses: jest.fn(async () => []),
    recordFunnel: jest.fn(async () => undefined),
  };
}
