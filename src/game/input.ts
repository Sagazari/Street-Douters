export type Held = { left: boolean; right: boolean; drift: boolean };
export const steeringOf = (held: Held) => Number(held.right) - Number(held.left);
export function controlFor(code: string): keyof Held | "jump" | null {
  if (code === "ArrowLeft" || code === "KeyA") return "left";
  if (code === "ArrowRight" || code === "KeyD") return "right";
  if (code === "Space" || code === "ArrowUp" || code === "KeyW") return "jump";
  if (code === "ShiftLeft" || code === "ShiftRight") return "drift";
  return null;
}