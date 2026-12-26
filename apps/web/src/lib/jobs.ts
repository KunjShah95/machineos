/** The factory floor: what a job card is, and which step may be done now. Shared by the server and the screens. */
export const ownSteps = ["Cutting", "Welding", "Assembly", "Painting", "Testing"];
export type Step = { position: number; name: string; started: boolean; finished: boolean; bad: number };
/**
 * A batch can start the next step while the last pieces finish the one before. It can't finish it first.
 * So a step may start once the one before has started, and finish once the one before is finished.
 */
export const mayStart = (steps: Step[], i: number) => !!steps[i] && !steps[i].started && (i === 0 || steps[i - 1].started);
export const mayFinish = (steps: Step[], i: number) => !!steps[i] && steps[i].started && !steps[i].finished && (i === 0 || steps[i - 1].finished);
/** "SS-0998" gives SS-0998, SS-0999, SS-1000. Without a number at the end, one is added. */
export function serials(first: string, n: number) {
  const [, head, digits] = /^(.*?)(\d*)$/.exec(first.trim())!;
  if (!digits) return n === 1 ? [head] : Array.from({ length: n }, (_, i) => `${head}-${i + 1}`);
  return Array.from({ length: n }, (_, i) => `${head}${String(Number(digits.slice(-12)) + i).padStart(digits.length, "0")}`);
}
/** A camera reads a whole address; a person types a number. Both end up as what the server can look up. */
export const codeFrom = (text: string) => /[?&]t=([0-9a-f]{64})/.exec(text)?.[1] ?? text.trim();
