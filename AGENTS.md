# GRIDGO Client

Help customers order, pay for and track print work.

Infer the deliverable and observable acceptance criteria from the request. For implementation, choose reversible defaults and continue through verification without waiting for routine approval. Diagnose failures, correct them within scope and rerun checks. If a decision or missing access blocks one part, continue independent work. Preserve existing edits and respect review-only requests. Report the result, evidence and remaining gaps.

The newest request decides how a feature works. This file, the guides, comments and tests describe today's behaviour and are not a reason to keep it. Update them with the feature.

[Shared working defaults and example prompts](https://github.com/gridgoph/gridgo-api/blob/dev/WORKFLOWS.md)

## Project boundaries

- Use Expo Router for navigation, hooks and Zustand for state, and `lib/` for domain logic. Clerk owns identity. Route authenticated requests through `lib/api.ts` with the correct GRIDGO membership. Keep credentials, private URLs and sensitive evidence out of logs and persisted UI state.
- Follow the relevant gridgo-api contract and actual role projection. Keep money in integer PHP centavos. Preserve compatibility with older orders and disabled features.
- Use existing NativeWind components and semantic tokens in `global.css` and `constants/theme.ts`. Keep light and dark workflows equivalent, with accessible status labels and one clear primary action. Shared image assets live in `constants/images.ts`.
- Use `lib/authLanding.ts` for account routing. Keep drafts and caches scoped to the active client. Activation grants personal access. Business and organization standing come from the API.
- Use server quotes and the order’s frozen payment plan. A shared basket has one receipt. Distinguish submission, review and payment confirmation. Keep shop payouts private in the customer UI. Show the GRIDGO fee only where the current contract does.

## Acceptance criteria

- Check the customer’s next action against the order type, fulfillment mode, deadline and payment status. For checkout changes verify stale quotes or retries cannot silently change the charge or duplicate the order.
- Exercise the changed path and a relevant failure or recovery. For UI changes inspect the affected states on a suitable target. Distinguish native behavior from Expo web.
- Run focused Jest tests during iteration. For app changes check `npx tsc --noEmit`, `npm run lint` and `npm test -- --maxWorkers=2` as appropriate to scope. Await React Native Testing Library 14 renders and events. Isolate interacting cases if subsequent renders go blank.

[Engineering reference](ENGINEERING.md) covers implementation details, [test pitfalls](ENGINEERING.md#running-and-testing), [design tokens](ENGINEERING.md#design-tokens) and [style exceptions](ENGINEERING.md#style-exception-list). See [README](README.md) for local setup. Check the [Expo SDK 57 documentation](https://docs.expo.dev/versions/v57.0.0/) for version-sensitive work. [Category orders](docs/SERVICE_ORDER.md) and [live updates](docs/REALTIME_UPDATES.md) cover those flows.
