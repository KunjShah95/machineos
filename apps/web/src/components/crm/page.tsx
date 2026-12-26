import { Suspense, ViewTransition, type ReactNode } from "react";
import { Loading } from "./parts";

const direction = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" };

/** Every CRM page sits in one of these, so moving deeper slides left and moving back slides right. */
export function Page({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={direction} exit={direction} default="none">
      <div className="h-full"><Suspense fallback={<Loading />}>{children}</Suspense></div>
    </ViewTransition>
  );
}
