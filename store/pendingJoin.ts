import { createPendingToken } from "@/store/pendingToken";

/**
 * A member link that opened the app before anyone was signed in
 * (gridgo-client#475). A new student scans the QR first and signs up second,
 * so the token waits here until the signed-in shell can open it.
 */
export const usePendingJoin = createPendingToken("gridgo.client.pendingJoin.v1");
