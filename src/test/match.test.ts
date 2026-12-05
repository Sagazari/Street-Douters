import { describe, expect, it } from "vitest";
import { initial, jump, step } from "../game/engine";
import { GhostTracker, RACE_DISTANCE, eloDelta, evaluate, mulberry32, newCode, normalizeCode, type Live } from "../game/match";

const live = (o: Partial<Live> = {}): Live => ({ x: 0, y: 0, z: 100, yaw: 0, pitch: 0, vx: 0, vz: 20, alive: true, score: 0, car: "skyline", name: "A", t: 1000, diedAt: null, ...o });

describe("room codes", () => {
  it("normalizes BP codes typed in different ways", () => {
    expect(normalizeCode("BP-565798")).toBe("BP-565798");
    expect(normalizeCode("bp 565798")).toBe("BP-565798");
    expect(normalizeCode("565798")).toBe("BP-565798");
    expect(normalizeCode("RK-123456")).toBe("RK-123456");
    expect(normalizeCode("BP-12")).toBe(null);
    expect(normalizeCode("XX-123456")).toBe(null);
  });
  it("generates BP-xxxxxx codes", () => {
    expect(/^BP-\d{6}$/.test(newCode())).toBe(true);
    expect(/^RK-\d{6}$/.test(newCode("RK"))).toBe(true);
  });
});

describe("shared seed", () => {
  it("two players with the same seed get the same obstacles", () => {
    const rules = { jump: true, drift: true, spacing: 52 };
    const a = initial(false, undefined, rules), b = initial(false, undefined, rules);
    const ra = mulberry32(777), rb = mulberry32(777);
    for (let i = 0; i < 200; i++) { step(a, 1 / 60, { steer: 0, drift: false }, ra); step(b, 1 / 60, { steer: 0, drift: false }, rb); a.over = false; b.over = false; a.objs = a.objs.filter((o) => o.kind === "coin"); b.objs = b.objs.filter((o) => o.kind === "coin"); }
    expect(a.nextRow).toBe(b.nextRow);
    expect(a.objs.length).toBe(b.objs.length);
  });
  it("room rules can disable jump and drift", () => {
    const s = initial(false, undefined, { jump: false, drift: false, spacing: 52 });
    expect(jump(s)).toBe(false);
    s.nextRow = 1e9;
    for (let i = 0; i < 60; i++) step(s, 1 / 60, { steer: 1, drift: true });
    expect(s.driftPts).toBe(0);
  });
});

describe("who wins", () => {
  const now = 5000;
  it("survivor: last one alive wins", () => {
    const r = evaluate("survivor", ["a", "b", "c"], { a: live(), b: live({ alive: false, diedAt: 1 }), c: live({ alive: false, diedAt: 2 }) }, now, 20000);
    expect(r).toEqual({ over: true, winner: "a" });
  });
  it("survivor: keeps going while two are alive", () => {
    expect(evaluate("survivor", ["a", "b", "c"], { a: live(), b: live(), c: live({ alive: false, diedAt: 2 }) }, now, 20000).over).toBe(false);
  });
  it("survivor: if everyone crashes the last to crash wins", () => {
    const r = evaluate("survivor", ["a", "b"], { a: live({ alive: false, diedAt: 10 }), b: live({ alive: false, diedAt: 20 }) }, now, 20000);
    expect(r).toEqual({ over: true, winner: "b" });
  });
  it("a player that stops sending updates counts as out", () => {
    const r = evaluate("survivor", ["a", "b"], { a: live({ t: 19900 }), b: live({ t: 100 }) }, 20000, 30000);
    expect(r).toEqual({ over: true, winner: "a" });
  });
  it("does not end before anyone has appeared", () => {
    expect(evaluate("survivor", ["a", "b"], {}, now, 2000).over).toBe(false);
  });
  it("race: first to the finish line wins", () => {
    const r = evaluate("race", ["a", "b"], { a: live({ z: RACE_DISTANCE + 5 }), b: live({ z: 900 }) }, now, 40000);
    expect(r).toEqual({ over: true, winner: "a" });
  });
});

describe("ranking and ghosts", () => {
  it("elo rewards upsets more and is zero-sum between equals", () => {
    expect(eloDelta(1000, 1000, true)).toBe(12);
    expect(eloDelta(1000, 1000, false)).toBe(-12);
    expect(eloDelta(900, 1100, true)).toBeGreaterThan(eloDelta(1100, 900, true));
  });
  it("ghosts glide toward the latest position and extrapolate", () => {
    const g = new GhostTracker();
    g.push("a", live({ z: 100, vz: 20, t: 1 }), 0);
    let out = g.frame(0, "me");
    expect(out[0]?.z).toBeCloseTo(100, 5);
    g.push("a", live({ z: 120, vz: 20, t: 2 }), 100);
    for (let i = 0; i < 30; i++) out = g.frame(100, "me");
    expect(out[0]?.z).toBeGreaterThan(119);
    expect(g.frame(0, "a").length).toBe(0);
  });
});
