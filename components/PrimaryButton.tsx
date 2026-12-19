import { ButtonBase, type ButtonProps } from "@/components/ButtonBase";

export { GROWS_WITH_LABEL } from "@/components/ButtonBase";

/**
 * The one primary action on a screen or bounded panel.
 *
 * Yellow is a finite attention budget. If a screen already has a
 * PrimaryButton, every other action on it is a SecondaryButton.
 */
export function PrimaryButton(props: ButtonProps) {
  return <ButtonBase tone="primary" {...props} />;
}
