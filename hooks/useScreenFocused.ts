import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

/**
 * Whether this screen is the one on top. False until a focus arrives, so a
 * screen mounted underneath another (the Express order under its chat) does
 * not draw a sheet over the top screen or navigate from behind it.
 */
export function useScreenFocused(): boolean {
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  return focused;
}
