import { ButtonBase, type ButtonProps } from "@/components/ButtonBase";

/**
 * Every action that is not the screen's primary one.
 *
 * Stays monochrome so the single yellow CTA keeps its meaning.
 */
export function SecondaryButton(props: ButtonProps) {
  return <ButtonBase tone="secondary" {...props} />;
}
