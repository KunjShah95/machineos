import { motionValue } from "motion/react";

/** Shared between an auth form and the cloth beside it: each valid field sews the seam further. */
export const authSeam = motionValue(0.12);
export const setAuthProgress = (share: number) => authSeam.set(0.12 + share * 0.88);
