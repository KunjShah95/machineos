"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Cloth } from "../cloth";
import { authSeam, setAuthProgress } from "./seam-progress";

export function AuthCloth() {
  const path = usePathname();
  useEffect(() => setAuthProgress(0), [path]);
  return <Cloth sewn={authSeam} calm={-0.9} seam={[-0.02, 0.15, 3.4]} className="absolute inset-0 -z-10 size-full" />;
}
