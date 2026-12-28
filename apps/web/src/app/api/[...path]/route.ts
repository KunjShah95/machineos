import { letGo } from "@/server/awake";
import { handle } from "@/server/routes";

function answer(request: Request) {
  letGo();
  return handle(request);
}
export { answer as DELETE, answer as GET, answer as PATCH, answer as POST, answer as PUT };
