// Sistema de Ranking, EXP, Ligas (1 a 5), Recompensas e Baús
export type TierId = "bronze" | "prata" | "ouro" | "diamante" | "rubi" | "esmeralda" | "celeste";

export type TierDef = {
  id: TierId;
  name: string;
  primary: string;
  secondary: string;
  glow: string;
  expPerLevel: number;
  baseTrophies: number;
};

export const TIERS: TierDef[] = [
  { id: "bronze", name: "Bronze", primary: "#cd7f32", secondary: "#6e3b12", glow: "rgba(205, 127, 50, 0.45)", expPerLevel: 250, baseTrophies: 0 },
  { id: "prata", name: "Prata", primary: "#d8e0e8", secondary: "#697785", glow: "rgba(216, 224, 232, 0.45)", expPerLevel: 400, baseTrophies: 200 },
  { id: "ouro", name: "Ouro", primary: "#ffd43b", secondary: "#b87a00", glow: "rgba(255, 212, 59, 0.55)", expPerLevel: 600, baseTrophies: 500 },
  { id: "diamante", name: "Diamante", primary: "#4dabf7", secondary: "#1864ab", glow: "rgba(77, 171, 247, 0.6)", expPerLevel: 850, baseTrophies: 900 },
  { id: "rubi", name: "Rubi", primary: "#ff3b5c", secondary: "#8f0d24", glow: "rgba(255, 59, 92, 0.65)", expPerLevel: 1150, baseTrophies: 1400 },
  { id: "esmeralda", name: "Esmeralda", primary: "#20c997", secondary: "#087f5b", glow: "rgba(32, 201, 151, 0.65)", expPerLevel: 1500, baseTrophies: 2000 },
  { id: "celeste", name: "Celeste", primary: "#c084fc", secondary: "#5b21b6", glow: "rgba(192, 132, 252, 0.75)", expPerLevel: 2000, baseTrophies: 2700 },
];

export type RankInfo = {
  tier: TierDef;
  tierIndex: number;
  division: 1 | 2 | 3 | 4 | 5;
  globalLevel: number;
  label: string;
  currentExp: number;
  nextExp: number;
  progress: number;
};

export function getRankInfo(exp: number): RankInfo {
  let rem = Math.max(0, Math.floor(exp));
  for (let t = 0; t < TIERS.length; t++) {
    const tier = TIERS[t]!;
    for (let d = 1; d <= 5; d++) {
      const globalLevel = t * 5 + d;
      if (t === TIERS.length - 1 && d === 5) {
        return {
          tier, tierIndex: t, division: 5, globalLevel: 35,
          label: `${tier.name} 5`, currentExp: rem, nextExp: tier.expPerLevel,
          progress: Math.min(1, rem / tier.expPerLevel),
        };
      }
      if (rem < tier.expPerLevel) {
        return {
          tier, tierIndex: t, division: d as 1 | 2 | 3 | 4 | 5, globalLevel,
          label: `${tier.name} ${d}`, currentExp: rem, nextExp: tier.expPerLevel,
          progress: rem / tier.expPerLevel,
        };
      }
      rem -= tier.expPerLevel;
    }
  }
  const top = TIERS[TIERS.length - 1]!;
  return { tier: top, tierIndex: TIERS.length - 1, division: 5, globalLevel: 35, label: "Celeste 5", currentExp: 0, nextExp: top.expPerLevel, progress: 1 };
}

export function matchmakingBucket(exp: number): string {
  const info = getRankInfo(exp);
  if (info.tier.id === "esmeralda" || info.tier.id === "celeste") return "esmeralda_celeste";
  return info.tier.id;
}

export function canMatchRanked(expA: number, expB: number): boolean {
  return matchmakingBucket(expA) === matchmakingBucket(expB);
}

export type Rarity = "comum" | "raro" | "epico" | "lendario" | "mitico";

export const RARITY_META: Record<Rarity, { label: string; color: string; bg: string }> = {
  comum: { label: "COMUM", color: "#cbd5e1", bg: "rgba(148, 163, 184, 0.2)" },
  raro: { label: "RARO", color: "#38bdf8", bg: "rgba(56, 189, 248, 0.22)" },
  epico: { label: "ÉPICO", color: "#c084fc", bg: "rgba(192, 132, 252, 0.25)" },
  lendario: { label: "LENDÁRIO", color: "#facc15", bg: "rgba(250, 204, 21, 0.26)" },
  mitico: { label: "MÍTICO", color: "#fb7185", bg: "rgba(251, 113, 133, 0.28)" },
};

export type ChestTier = TierId;

export type ChestRewardItem =
  | { kind: "coins"; amount: number; label: string; rarity: Rarity }
  | { kind: "exp"; amount: number; label: string; rarity: Rarity }
  | { kind: "skin"; id: string; label: string; rarity: Rarity }
  | { kind: "wheel"; id: string; label: string; rarity: Rarity }
  | { kind: "effect"; id: string; label: string; rarity: Rarity };

export type PendingChest = {
  id: string;
  tier: ChestTier;
  title: string;
};

export const SKIN_CATALOG = [
  { id: "default", name: "Pintura Original", rarity: "comum" as Rarity, price: 0, body: null, light: null, dark: null, stripe: null, neon: null },
  { id: "midnight_purple", name: "Midnight Purple III", rarity: "epico" as Rarity, price: 850, body: "#4c1d95", light: "#7c3aed", dark: "#2e1065", stripe: "#c084fc", neon: "#a855f7" },
  { id: "bayside_cyber", name: "Cyber Bayside Neon", rarity: "raro" as Rarity, price: 600, body: "#0284c7", light: "#38bdf8", dark: "#075985", stripe: "#fde047", neon: "#38bdf8" },
  { id: "sakura_drift", name: "Tokyo Sakura", rarity: "epico" as Rarity, price: 950, body: "#db2777", light: "#f472b6", dark: "#831843", stripe: "#ffffff", neon: "#f472b6" },
  { id: "gold_chrome", name: "Ouro Imperial", rarity: "lendario" as Rarity, price: 1800, body: "#eab308", light: "#fef08a", dark: "#854d0e", stripe: "#18181b", neon: "#facc15" },
  { id: "emerald_venom", name: "Veneno Esmeralda", rarity: "lendario" as Rarity, price: 2100, body: "#059669", light: "#34d399", dark: "#064e3b", stripe: "#a7f3d0", neon: "#10b981" },
  { id: "celestial_prism", name: "Prisma Celeste", rarity: "mitico" as Rarity, price: 3200, body: "#6d28d9", light: "#e879f9", dark: "#1e1b4b", stripe: "#38bdf8", neon: "#e879f9" },
];

export const WHEEL_CATALOG = [
  { id: "stock", name: "Aro Original", rarity: "comum" as Rarity, price: 0, rim: null, spoke: null },
  { id: "te37_bronze", name: "Volk TE37 Bronze", rarity: "raro" as Rarity, price: 450, rim: "#b45309", spoke: "#d97706" },
  { id: "bbs_gold", name: "BBS Gold Forged", rarity: "epico" as Rarity, price: 800, rim: "#eab308", spoke: "#fef08a" },
  { id: "crimson_track", name: "Work Meister Red", rarity: "raro" as Rarity, price: 500, rim: "#dc2626", spoke: "#f87171" },
  { id: "neon_cyan", name: "Cyber Rim Cyan", rarity: "lendario" as Rarity, price: 1300, rim: "#06b6d4", spoke: "#67e8f9" },
  { id: "celeste_star", name: "Starlight Forged", rarity: "mitico" as Rarity, price: 2200, rim: "#e879f9", spoke: "#ffffff" },
];

export const EFFECT_CATALOG = [
  { id: "none", name: "Fumaça Padrão", rarity: "comum" as Rarity, price: 0, smoke: "rgba(226, 232, 240, 0.45)", flame: "#38bdf8", trail: null },
  { id: "blue_nitro", name: "Chama Azul Twin-Turbo", rarity: "raro" as Rarity, price: 500, smoke: "rgba(56, 189, 248, 0.55)", flame: "#0ea5e9", trail: "#38bdf8" },
  { id: "pink_sakura", name: "Rastro Sakura Rosa", rarity: "epico" as Rarity, price: 900, smoke: "rgba(244, 114, 182, 0.6)", flame: "#ec4899", trail: "#f472b6" },
  { id: "golden_sparks", name: "Faíscas Douradas", rarity: "lendario" as Rarity, price: 1500, smoke: "rgba(250, 204, 21, 0.6)", flame: "#facc15", trail: "#fde047" },
  { id: "emerald_plasma", name: "Plasma Esmeralda", rarity: "lendario" as Rarity, price: 1750, smoke: "rgba(52, 211, 153, 0.65)", flame: "#10b981", trail: "#34d399" },
  { id: "celestial_aura", name: "Aura Celeste Cósmica", rarity: "mitico" as Rarity, price: 2600, smoke: "rgba(216, 180, 254, 0.72)", flame: "#d946ef", trail: "#c084fc" },
];

export function rollChestRewards(
  tier: ChestTier,
  ownedSkins: string[],
  ownedWheels: string[],
  ownedEffects: string[]
): ChestRewardItem[] {
  const mult = Math.max(1, TIERS.findIndex((t) => t.id === tier) + 1);
  const items: ChestRewardItem[] = [];

  const coinAmt = Math.round((150 + Math.random() * 150) * (1 + mult * 0.35));
  items.push({ kind: "coins", amount: coinAmt, label: `+${coinAmt} Moedas`, rarity: mult >= 5 ? "epico" : mult >= 3 ? "raro" : "comum" });

  const expAmt = Math.round((80 + Math.random() * 70) * (1 + mult * 0.25));
  items.push({ kind: "exp", amount: expAmt, label: `+${expAmt} EXP`, rarity: mult >= 4 ? "raro" : "comum" });

  const poolType = Math.random();
  if (poolType < 0.38) {
    const locked = SKIN_CATALOG.filter((s) => s.id !== "default" && !ownedSkins.includes(s.id));
    const pick = locked[Math.floor(Math.random() * locked.length)];
    if (pick) items.push({ kind: "skin", id: pick.id, label: `Pele: ${pick.name}`, rarity: pick.rarity });
    else items.push({ kind: "coins", amount: 400 * mult, label: `+${400 * mult} Moedas`, rarity: "epico" });
  } else if (poolType < 0.72) {
    const locked = WHEEL_CATALOG.filter((w) => w.id !== "stock" && !ownedWheels.includes(w.id));
    const pick = locked[Math.floor(Math.random() * locked.length)];
    if (pick) items.push({ kind: "wheel", id: pick.id, label: `Rodas: ${pick.name}`, rarity: pick.rarity });
    else items.push({ kind: "coins", amount: 300 * mult, label: `+${300 * mult} Moedas`, rarity: "raro" });
  } else {
    const locked = EFFECT_CATALOG.filter((e) => e.id !== "none" && !ownedEffects.includes(e.id));
    const pick = locked[Math.floor(Math.random() * locked.length)];
    if (pick) items.push({ kind: "effect", id: pick.id, label: `Efeito: ${pick.name}`, rarity: pick.rarity });
    else items.push({ kind: "coins", amount: 350 * mult, label: `+${350 * mult} Moedas`, rarity: "epico" });
  }

  if (mult >= 4 && Math.random() < 0.65) {
    const extraCoins = 250 * mult;
    items.push({ kind: "coins", amount: extraCoins, label: `Bônus de Liga: +${extraCoins} Moedas`, rarity: "lendario" });
  }
  return items;
}
