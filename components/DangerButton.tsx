import { ButtonBase, type ButtonProps } from "@/components/ButtonBase";

/**
 * The button for an action that cannot be undone.
 *
 * Yellow is the attention budget for the step a client wants to take, so a
 * deletion never wears it. This carries the error token on its border and
 * label, which keeps the meaning legible in greyscale. Same component as the
 * supplier and rider apps' `DangerButton`.
 */
export function DangerButton(props: ButtonProps) {
  return <ButtonBase tone="danger" {...props} />;
}
