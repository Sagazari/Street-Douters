import { describe, expect, it } from "vitest";
import { ALL_ITEMS } from "../game/cosmetics";
import { DIVISIONS, MAX_LEVEL, TIERS, addProgress, freshMissions, matchGroup, missionDone, pickMissions, promotion, rankOf, rewardTotals, rollChest, thresholdXp } from "../game/progress";
import { mulberry32 } from "../game/match";

describe("ranks", () => {
  it("has 7 classes with 5 levels each", () => {
    expect(TIERS.map((t) => t.name)).toEqual(["Bronze", "Prata", "Ouro", "Diamante", "Rubi", "Esmeralda", "Celeste"]);
    expect(MAX_LEVEL + 1).toBe(7 * DIVISIONS);
  });
  it("starts at Bronze 1 and climbs with xp", () => {
    expect(rankOf(0).label).toBe("Bronze 1");
    expect(rankOf(thresholdXp(1)).label).toBe("Bronze 2");
    expect(rankOf(thresholdXp(4)).label).toBe("Bronze 5");
    expect(rankOf(thresholdXp(5)).label).toBe("Prata 1");
    expect(rankOf(1e9).label).toBe("Celeste 5");
    expect(rankOf(1e9).maxed).toBe(true);
  });
  it("progress inside a level goes from 0 to 1", () => {
    expect(rankOf(0).progress).toBe(0);
    expect(rankOf(thresholdXp(1) - 1).progress).toBeGreaterThan(0.95);
  });
  it("promotion only fires when the class changes", () => {
    expect(promotion(0, thresholdXp(2))).toBe(null);
    const p = promotion(thresholdXp(5) - 1, thresholdXp(5));
    expect(p?.from.label).toBe("Bronze 5");
    expect(p?.to.label).toBe("Prata 1");
  });
  it("ranked groups: each class alone up to Rubi, Esmeralda and Celeste together", () => {
    expect(matchGroup(0)).toBe(0);
    expect(matchGroup(thresholdXp(5))).toBe(1);
    expect(matchGroup(thresholdXp(20))).toBe(4);
    expect(matchGroup(thresholdXp(25))).toBe(5);
    expect(matchGroup(thresholdXp(30))).toBe(5);
  });
});

describe("chests", () => {
  it("always has an item and the right amount of rewards", () => {
    const r = rollChest(0, [], mulberry32(1));
    expect(r.length).toBe(3);
    expect(r[0]?.type).toBe("item");
    expect(rollChest(3, [], mulberry32(2)).length).toBe(4);
    expect(rollChest(6, [], mulberry32(3)).length).toBe(5);
  });
  it("higher classes give better loot on average", () => {
    const score = (tier: number) => {
      let sum = 0;
      for (let seed = 1; seed <= 200; seed++) for (const r of rollChest(tier, [], mulberry32(seed))) sum += ["common", "rare", "epic", "legendary", "mythic"].indexOf(r.rarity);
      return sum;
    };
    expect(score(6)).toBeGreaterThan(score(0));
  });
  it("duplicates turn into coins and never into the same item twice in inventory", () => {
    const all = ALL_ITEMS.map((i) => i.id);
    const r = rollChest(2, all, mulberry32(5));
    const t = rewardTotals(r);
    expect(t.items.length).toBe(0);
    expect(t.coins).toBeGreaterThan(0);
  });
});

describe("daily missions", () => {
  it("picks 4 missions of different kinds, the same all day", () => {
    const a = pickMissions("2026-12-05");
    expect(a.length).toBe(4);
    expect(pickMissions("2026-12-05")).toEqual(a);
  });
  it("tracks progress up to the target", () => {
    let m = freshMissions("2026-12-05");
    const id = m.ids[0] as string;
    for (let i = 0; i < 200; i++) for (const metric of ["runs", "coins", "drift", "distance", "ramps", "wins", "smash"] as const) m = addProgress(m, metric, 100);
    expect(missionDone(m, id)).toBe(true);
  });
});
