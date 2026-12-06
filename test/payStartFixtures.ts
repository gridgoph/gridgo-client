import * as api from "@/lib/api";
import type { Order } from "@/lib/api";

/** GRIDGO's answer to `pay/start` (gridgo-api#570): it holds `amountMinor` for this order. */
export function servePayStart(order: Order, amountMinor: number) {
  const held = { at: new Date().toISOString(), amountMinor, expiresAt: order.expressOrder?.payBy ?? null };
  jest.mocked(api.startExpressPayment).mockResolvedValue({
    orderId: order.id,
    state: order.state,
    paymentStart: held,
    expressOrder: { ...order.expressOrder!, payment: { ...order.expressOrder!.payment!, start: held } },
  });
}

/** The order once GRIDGO holds `amountMinor`: its Pay figure is the held one. */
export function heldOrder(order: Order, amountMinor: number): Order {
  const payment = order.expressOrder!.payment!;
  return {
    ...order,
    expressOrder: {
      ...order.expressOrder!,
      payment: { ...payment, start: { at: new Date().toISOString(), amountMinor, expiresAt: null }, options: payment.options && { ...payment.options, amountMinor } },
    },
  };
}

/** GRIDGO's `expressPriceLoweringEnabled` (gridgo-api#570), on the settings a test already has. */
export function setPriceLowering(on: boolean) {
  const { usePlatformSettings } = jest.requireActual("@/store/platformSettings") as typeof import("@/store/platformSettings");
  const current = usePlatformSettings.getState().settings ?? ({} as api.PlatformSettings);
  usePlatformSettings.setState({ settings: { ...current, expressPriceLoweringEnabled: on } as api.PlatformSettings });
}
