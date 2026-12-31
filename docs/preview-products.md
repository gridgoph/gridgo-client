# Shopping from a shop

This is the client side of the API's `docs/PREVIEW_PRODUCTS_API.md`, for the design preview only. The app can read, price and send one approved product, but no screen uses it yet. Ordinary listings, Express, custom quote requests and placed orders keep their existing paths.

## Before a screen uses it

A shop product opens its own locked basket. A screen that starts one also needs:

- a basket store that keeps the regular draft apart from the shop basket
- artwork and checkout screens that lock the choice and check the product again before payment
- the product limit check, with somewhere to go when a quantity reaches it

A server without these routes answers 404, and so does one that no longer grants the preview. Treat 401, 403 and 404 as "not available" (`unavailable`) and clear what is on screen. Any other failure is a failed check, never permission to continue.

## Reading and pricing

- `shopProducts` and `readProduct` always read fresh. Both use one check: a product needs its category and type, a version and, when sold by the pack, a pack size from 2 to 10,000. The list drops a product that fails or belongs to another shop. Reading one product refuses it, or another id, with an error.
- `selectionFor` turns the form into the exact request: the approved version, thousandths for measurements, packs for pack prices. It returns a sentence when something is missing.
- `snapshotOf` words that request as GRIDGO saves it on the line, and `selectionOf` turns a saved line back into the same request. A size and material keep the `cellId` they were chosen by, because GRIDGO refuses the choice without it. Area measurements are always in feet.
- `priceProduct` takes the total from the server only. Never work a total out from the rates shown. A changed total needs another review and a newer version needs new choices.
- `productCart` sends the reviewed total. `askProduct` sends the same body with the same key when a reply is lost.
- `productCartAvailable` checks a saved line against the live product before its stored price is used. It throws when the check itself failed.

## Counts and choices

`productCount` in `lib/productionSpecs.ts` words a product's count from its saved choice alone: "2 packs of 50 (100 pieces)", "3 ream" in the shop's own words, "Whole job". It answers only when the choice settles the unit and matches the count beside it. Otherwise show the bare number. Never fall back to "pcs" or read today's listing.

- `productOrderCount` is for an order's one-line summary. An order of several lines says "2 items", and an order without a product gets no answer, so it keeps its own wording.
- `receiptProductCount` stands beside an issued description, which stays as issued. A name that already says "(pack of 50)" gets "2 packs (100 pieces)".
- `productChoiceRows` lists every choice as group and choice, with measurements, rush and the terms agreed on an Ask quote.
