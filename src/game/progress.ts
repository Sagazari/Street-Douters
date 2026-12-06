// Níveis (Bronze → Celeste), baús, missões diárias e recompensas. Lógica pura e testável.
import { ALL_ITEMS, RARITY_ORDER, type Item, type Rarity } from "./cosmetics";

export type Tier = { id: string; name: string; main: string; light: string; dark: string; glow: string };
export const TIERS: Tier[] = [
  { id: "bronze", name: "Bronze", main: "#c98a4b", light: "#f2bd85", dark: "#7a4a22", glow: "#e0a064" },
  { id: "prata", name: "Prata", main: "#c3cbd6", light: "#f3f6fa", dark: "#6e7886", glow: "#dfe6ee" },
  { id: "ouro", name: "Ouro", main: "#f2b800", light: "#ffe58a", dark: "#9a6d00", glow: "#ffd23a" },
  { id: "diamante", name: "Diamante", main: "#37c6ff", light: "#b8ecff", dark: "#0e6f9c", glow: "#6fdcff" },
  { id: "rubi", name: "Rubi", main: "#e0245e", light: "#ff8aa9", dark: "#7c0c31", glow: "#ff4d80" },
  { id: "esmeralda", name: "Esmeralda", main: "#1fcf74", light: "#9af5c3", dark: "#0a6a3a", glow: "#4ff09c" },
  { id: "celeste", name: "Celeste", main: "#8aa4ff", light: "#e0e8ff", dark: "#3d4fbf", glow: "#b8c8ff" },
];
export const DIVISIONS = 5;
export const MAX_LEVEL = TIERS.length * DIVISIONS - 1; // índice 34 = Celeste 5

/** XP que custa para sair do nível `i` para o `i+1`. */
export const stepXp = (i: number) => 120 + i * 35;
/** XP total necessário para ENTRAR no nível `i`. */
export function thresholdXp(i: number): number {
  let t = 0;
  for (let k = 0; k < Math.min(i, MAX_LEVEL + 1); k++) t += stepXp(k);
  return t;
}
export type Rank = { level: number; tierIdx: number; tier: Tier; division: number; label: string; into: number; need: number; progress: number; maxed: boolean };
export function rankOf(xp: number): Rank {
  const total = Math.max(0, Math.floor(xp));
  let level = 0;
  while (level < MAX_LEVEL && total >= thresholdXp(level + 1)) level++;
  const tierIdx = Math.floor(level / DIVISIONS);
  const tier = TIERS[tierIdx] as Tier;
  const division = (level % DIVISIONS) + 1;
  const maxed = level >= MAX_LEVEL;
  const need = maxed ? 1 : stepXp(level);
  const into = maxed ? 1 : total - thresholdXp(level);
  return { level, tierIdx, tier, division, label: `${tier.name} ${division}`, into, need, progress: Math.min(1, into / need), maxed };
}
/** Ranqueada: do Bronze ao Rubi cada classe joga só com ela mesma; Esmeralda e Celeste se misturam. */
export const matchGroup = (xp: number): number => Math.min(rankOf(xp).tierIdx, 5);
export const groupLabel = (g: number) => (g >= 5 ? "Esmeralda/Celeste" : (TIERS[g] as Tier).name);

/** Quando uma classe nova é alcançada (ex.: Bronze 5 → Prata 1). */
export function promotion(oldXp: number, newXp: number): { from: Rank; to: Rank } | null {
  const from = rankOf(oldXp), to = rankOf(newXp);
  return to.tierIdx > from.tierIdx ? { from, to } : null;
}

// ---------- recompensas ----------
export type Reward =
  | { type: "coins"; amount: number; rarity: Rarity }
  | { type: "xp"; amount: number; rarity: Rarity }
  | { type: "item"; item: Item; rarity: Rarity; duplicate: boolean; refund: number };

const RARITY_WEIGHTS: Rarity[][] = [
  ["common", "common", "common", "common", "rare"],
  ["common", "common", "common", "rare", "rare"],
  ["common", "common", "rare", "rare", "epic"],
  ["common", "rare", "rare", "epic", "epic"],
  ["rare", "rare", "epic", "epic", "legendary"],
  ["rare", "epic", "epic", "legendary", "legendary"],
  ["epic", "epic", "legendary", "legendary", "mythic"],
];
const REFUND: Record<Rarity, number> = { common: 40, rare: 90, epic: 200, legendary: 450, mythic: 900 };

/** Sorteia o conteúdo de um baú da classe `tierIdx` (0 = Bronze … 6 = Celeste). */
export function rollChest(tierIdx: number, owned: string[], rnd: () => number = Math.random): Reward[] {
  const t = Math.max(0, Math.min(TIERS.length - 1, tierIdx));
  const table = RARITY_WEIGHTS[t] as Rarity[];
  const count = 3 + (t >= 3 ? 1 : 0) + (t >= 6 ? 1 : 0);
  const out: Reward[] = [];
  const have = new Set(owned);
  for (let i = 0; i < count; i++) {
    const rarity = table[Math.floor(rnd() * table.length)] as Rarity;
    const r = rnd();
    if (i === 0 || r < 0.5) {
      // item cosmético (o 1º slot sempre é item)
      const pool = ALL_ITEMS.filter((it) => it.rarity === rarity);
      const fallback = ALL_ITEMS.filter((it) => RARITY_ORDER.indexOf(it.rarity) <= RARITY_ORDER.indexOf(rarity));
      const list = pool.length ? pool : fallback;
      const item = list[Math.floor(rnd() * list.length)] as Item;
      const duplicate = have.has(item.id);
      have.add(item.id);
      out.push({ type: "item", item, rarity: item.rarity, duplicate, refund: duplicate ? REFUND[item.rarity] : 0 });
    } else if (r < 0.78) {
      const base = 60 + RARITY_ORDER.indexOf(rarity) * 90 + t * 30;
      out.push({ type: "coins", amount: Math.round(base * (0.8 + rnd() * 0.5)), rarity });
    } else {
      const base = 30 + RARITY_ORDER.indexOf(rarity) * 45 + t * 15;
      out.push({ type: "xp", amount: Math.round(base * (0.8 + rnd() * 0.5)), rarity });
    }
  }
  return out;
}
/** Moedas totais e XP totais que um baú aberto rende (para aplicar no perfil). */
export function rewardTotals(rewards: Reward[]) {
  let coins = 0, xp = 0;
  const items: string[] = [];
  for (const r of rewards) {
    if (r.type === "coins") coins += r.amount;
    else if (r.type === "xp") xp += r.amount;
    else if (r.duplicate) coins += r.refund;
    else items.push(r.item.id);
  }
  return { coins, xp, items };
}

// ---------- XP das partidas ----------
export const runXp = (score: number) => Math.min(120, Math.floor(score / 40));
export function matchXp(won: boolean, ranked: boolean) {
  return ranked ? (won ? 90 : 30) : won ? 50 : 20;
}
export const RANKED_TROPHIES = { win: 1 } as const;

// ---------- missões diárias ----------
export type Metric = "runs" | "coins" | "drift" | "distance" | "ramps" | "wins" | "smash";
export type MissionDef = { id: string; metric: Metric; target: number; title: string; coins: number; xp: number };
export const MISSION_POOL: MissionDef[] = [
  { id: "runs3", metric: "runs", target: 3, title: "Complete 3 corridas", coins: 60, xp: 40 },
  { id: "runs6", metric: "runs", target: 6, title: "Complete 6 corridas", coins: 120, xp: 80 },
  { id: "coins40", metric: "coins", target: 40, title: "Colete 40 moedas na pista", coins: 70, xp: 40 },
  { id: "coins100", metric: "coins", target: 100, title: "Colete 100 moedas na pista", coins: 150, xp: 90 },
  { id: "drift300", metric: "drift", target: 300, title: "Faça 300 pontos de drift", coins: 80, xp: 50 },
  { id: "drift1000", metric: "drift", target: 1000, title: "Faça 1000 pontos de drift", coins: 180, xp: 100 },
  { id: "dist2000", metric: "distance", target: 2000, title: "Percorra 2000 m no total", coins: 70, xp: 45 },
  { id: "dist6000", metric: "distance", target: 6000, title: "Percorra 6000 m no total", coins: 160, xp: 100 },
  { id: "ramps4", metric: "ramps", target: 4, title: "Voe em 4 rampas", coins: 60, xp: 40 },
  { id: "win1", metric: "wins", target: 1, title: "Vença 1 partida online", coins: 120, xp: 90 },
  { id: "smash8", metric: "smash", target: 8, title: "Derrube 8 cones ou caixas", coins: 60, xp: 40 },
];
export type MissionState = { day: string; ids: string[]; progress: Record<string, number>; claimed: string[] };
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
}
/** 4 missões do dia, sempre de métricas diferentes. */
export function pickMissions(day: string): string[] {
  const r = seeded(day);
  const pool = [...MISSION_POOL];
  const ids: string[] = [];
  const used = new Set<Metric>();
  while (ids.length < 4 && pool.length) {
    const i = Math.floor(r() * pool.length);
    const m = pool.splice(i, 1)[0] as MissionDef;
    if (used.has(m.metric)) continue;
    used.add(m.metric);
    ids.push(m.id);
  }
  return ids;
}
export const freshMissions = (day = dayKey()): MissionState => ({ day, ids: pickMissions(day), progress: {}, claimed: [] });
export const missionById = (id: string) => MISSION_POOL.find((m) => m.id === id);
export function addProgress(m: MissionState, metric: Metric, amount: number): MissionState {
  if (amount <= 0) return m;
  const progress = { ...m.progress };
  for (const id of m.ids) {
    const def = missionById(id);
    if (def && def.metric === metric) progress[id] = Math.min(def.target, (progress[id] ?? 0) + amount);
  }
  return { ...m, progress };
}
export const missionDone = (m: MissionState, id: string) => (m.progress[id] ?? 0) >= (missionById(id)?.target ?? Infinity);
