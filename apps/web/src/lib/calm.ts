import { useSyncExternalStore } from "react";
import { useReducedMotion } from "motion/react";

const never = () => () => {};
/** True for people who switched animations off. The server can't know, so the first render says no and matches the server's page. */
export function useCalm() {
  const ready = useSyncExternalStore(never, () => true, () => false);
  return !!useReducedMotion() && ready;
}
