import { useEffect, useState } from "react";
import { AppState } from "react-native";

/** Whether the app is in the foreground: a loop on screen stops while it is not. */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => setActive(next === "active"));
    return () => subscription.remove();
  }, []);
  return active;
}
