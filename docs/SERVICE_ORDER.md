# Category orders and big order requests

## Release boundary

The [four-step flow](https://github.com/gridgoph/gridgo-client/issues/661) takes the
place of this one since 16 December 2026. Keep `newOrderFlow` off. What follows
describes the older flow and is not work to do.

One part is still used: with `oneOrderFlow` and `bigOrders` on, large orders sent
to Admin go through the request routes below. See
[Admin intake switches](https://github.com/gridgoph/gridgo-api/blob/dev/docs/ONE_ORDER_FLOW_API.md#admin-intake-switches).
Remove the older flow's code only once those orders no longer need it.

Only a live `GET /settings` with `newOrderFlow.enabled === true` opens the whole flow.
The client leaves this field out of its settings cache. Without it, Home keeps
its category destinations and a direct link to Services redirects to the same
destination. Search, featured prints, the Express tile and existing orders
keep their own routes. An unavailable Services read offers the old route.

Three independent settings still apply inside the flow.

- `shopProfile.enabled` enables the existing shop profile read in the sheet.
- `expressDesignLinks` enables supported links beside an Express file. A file
  is required and determines the page count. A link alone cannot be priced.
- `bigOrders.enabled` enables the limit calls described in
  [the API contract](https://github.com/gridgoph/gridgo-api/blob/dev/docs/BIG_ORDERS_API.md).
  The client uses `GET /me/big-order-limits` as a hint and
  `POST /me/big-order-limits/check` with `{ serviceId, quantity }` before
  choosing a destination and again on send. Equality triggers the notice.
  Quantities are pieces including whole packs, or printed pages or plan
  sheets multiplied by copies. A failed live check blocks sending until
  retry. With the setting off, the client makes neither call.

## Client API

The [server contract](https://github.com/gridgoph/gridgo-api/blob/dev/docs/ORDER_FLOW_API.md) defines these paths relative to
`/me/order-flow` and scoped to the authenticated client. See
[response types](../lib/serviceOrder.ts) and [request bodies](../lib/serviceOrderApi.ts).
Dates proposed by the client are Davao calendar dates in YYYY-MM-DD form.
The server supplies precise ready times as ISO timestamps. Amounts are
fee-inclusive client amounts in PHP minor units.

| Method and path | Request and response |
| --- | --- |
| `GET /services?categoryCode=…` | Return `{ services: PrintService[], requests?: PendingRequest[] }`. Include anonymous base rates with full units, service status, formats, quantities, available controls and summaries of this client's pending requests in the category. |
| `POST /shops` | Read quotes for `{ serviceId, fileIds, artworkLinks, specs, quantity, origin }`. Origin is a coordinate pair or null. Return `{ shops: Shop[] }` for eligible suppliers with safe public locations, distance, minimum in pieces or printed units, accepted format codes, full job price, earliest ready time and supported collection or delivery choices. Preserve home printer privacy. |
| `POST /requests` | Send the same job without origin. For a shop include `{ target: "shop", supplierId, date, addressId }`, where null address means pickup. For Admin include `{ target: "admin", need, date }`. Revisions add `{ replaces, expectedVersion }` and supersede the old request and offers atomically. Return `{ deal: Deal }`. |
| `GET /requests/:id` | Return `{ deal }`. With `?include=request`, also return `request: { job, selection }` to reopen from Services. Selection contains the shop and proposal for shop jobs and is null for Admin. |
| `POST /requests/:id/reply` | Send `expectedVersion` and one action. A message includes text, acceptance includes the offer ID, and a counter includes the offer ID, total and date. Return the updated deal. |
| `POST /requests/:id/checkout` | Send `{ expectedVersion, payment: { method } }` with the evidence below. The server returns `{ orderId, express }` for the existing order detail and payment flow. |

The server must enforce ownership of files, requests and addresses, validate
formats, current capabilities and limits, and authorize the destination.
Preserve existing routes and their privacy rules. Never expose shop settlement
amounts or internal queue notes. Only deliver files and links to the intended
recipient on send. Support `Idempotency-Key` on writes, monotonic deal
versions and HTTP 409 on stale edits, replies or checkout. A deal can create
at most one order. Closing the sheet leaves the request live.

When the shop read returns HTTP 202 with `previewPending: true`, repeat the
same read on the Express preview schedule. Stop after 80 reads and offer
a manual retry. An Admin offer must show its `deliveryAddress` or `pickup`
before acceptance. Respect `deal.expiresAt` even without a version change.

## Supplier and Admin handoff

The Supplier app needs Add products data for service options, units, rates,
minimums and accepted formats. It needs request revisions, file review,
messages, price and schedule responses, and fixed-price acceptance or
expiry for normal Express. The API owns the acceptance window.

The Dashboard needs limit management and an intake queue for requests
**before checkout**. The existing checkout flag alone cannot create these
requests. Admin quotes and negotiates directly with the customer, including
big Express jobs, and coordinates shops and delivery. The API should connect
the resulting order to its request without duplicating the queue entry.

## Agreement and payment

Only the server confirms both parties' agreement and file review. Return
the final ready time, agreed total, itemized adjustments, amount due,
printing subtotal, permitted methods and actual delivery or pickup point.
Use GRIDGO Office for regular collection and shop pickup only when supported.
The client checks that line items add to the agreed total and applies the
existing cash eligibility checks for regular deliveries. The server must revalidate pricing,
account restrictions, QR or cash eligibility and agreement on checkout.
Only a confirmed hold can produce held-payment copy. No new payment method,
release schedule, payout or refund rule is introduced.


Checkout records the per-request artwork statement with `legalConsentVersion`
and `artworkRights`. When `approvalProofRequired` is on, include `approval`
with a signature for custom merchandise or one-tap approval otherwise.
The server supplies the internal cart version. On Express, the client reviews
the current settings and explicitly sends `looksRight: true` with the quote’s
`expressConfirmation`. Only an offered Express shop pickup can use counter
cash. Include `fileReplacementAcknowledged` when required for that choice.
QR continues to Express Pay or the regular initial installment on order detail.
Checkout does not confirm receipt of a transfer.
