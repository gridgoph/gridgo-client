import { useEffect } from "react";

let open = 0;

/** A sign-in or sign-up form is up. Returns the call that says it has closed. */
export function authFormOpened(): () => void {
  open += 1;
  return () => {
    open -= 1;
  };
}

/** Nothing the launch learns late may replace a form somebody is filling in. */
export function authFormIsOpen(): boolean {
  return open > 0;
}

export function useAuthFormOpen(): void {
  useEffect(authFormOpened, []);
}
