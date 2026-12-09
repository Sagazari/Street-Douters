export type Held = { left: boolean; right: boolean; drift: boolean; accelerate?: boolean; brake?: boolean };
export const steeringOf = (held: Held) => Number(held.right) - Number(held.left);
export function controlFor(code: string): keyof Held | "jump" | null {
  if (code === "ArrowLeft" || code === "KeyA") return "left";
  if (code === "KeyW") return "accelerate";
  if (code === "ArrowDown" || code === "KeyS") return "brake";
  if (code === "ArrowRight" || code === "KeyD") return "right";
  if (code === "Space" || code === "ArrowUp") return "jump";
  if (code === "ShiftLeft" || code === "ShiftRight") return "drift";
  return null;
}