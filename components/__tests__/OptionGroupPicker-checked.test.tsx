import { act, create, type ReactTestRenderer } from "react-test-renderer";

import { OptionGroupPicker } from "@/components/OptionGroupPicker";
import type { CatalogOptionGroup } from "@/lib/api";

const fold: CatalogOptionGroup = {
  id: "fold", name: "Fold", kind: "spec", required: true,
  selectionMode: "single", sortOrder: 0, version: 1, helpText: null,
  options: [
    { id: "bifold", label: "Bifold", priceModifierMinor: 0, specBinding: null, sortOrder: 0 },
    { id: "trifold", label: "Trifold", priceModifierMinor: 0, specBinding: null, sortOrder: 1 },
  ],
};

// Dev end-to-end run, 6 Dec (shots 139–140): on the web build the radios
// carried no aria-checked, so a screen reader — and the test driver — could
// not tell a chosen fold from an unchosen one. React Native Web drops
// accessibilityState.checked; aria-checked reaches the DOM.
it("says which option is chosen with aria-checked, which the web build keeps", async () => {
  let view!: ReactTestRenderer;
  await act(async () => {
    view = create(<OptionGroupPicker group={fold} step={1} selectedId="trifold" onSelect={() => undefined} />);
  });
  // Native folds aria-checked into accessibilityState on the host view, so
  // read what the Pressable is given: that is what React Native Web renders.
  const radios = view.root.findAll((node) => node.props.accessibilityRole === "radio", { deep: false });
  expect(radios.map((node) => [node.props.accessibilityLabel, node.props["aria-checked"]])).toEqual([
    ["Bifold, Fold", false],
    ["Trifold, Fold", true],
  ]);
});
