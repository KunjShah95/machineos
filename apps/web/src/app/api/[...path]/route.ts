import { releaseWhenIdle } from "@/server/release";
import { handle } from "@/server/routes";

const serve: typeof handle = (...request) => {
  releaseWhenIdle();
  return handle(...request);
};

export { serve as DELETE, serve as GET, serve as PATCH, serve as POST, serve as PUT };
