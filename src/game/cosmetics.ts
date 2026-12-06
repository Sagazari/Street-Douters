// Itens cosméticos: peles (pintura), rodas e efeitos. Tudo vem de baús.
export type Rarity = "common" | "rare" | "epic" | "legendary" | "mythic";
export const RARITY: Record<Rarity, { name: string; color: string; glow: string }> = {
  common: { name: "COMUM", color: "#aeb6c2", glow: "#aeb6c280" },
  rare: { name: "RARO", color: "#4aa8ff", glow: "#4aa8ff90" },
  epic: { name: "ÉPICO", color: "#b45cff", glow: "#b45cffa0" },
  legendary: { name: "LENDÁRIO", color: "#ffb300", glow: "#ffb300b0" },
  mythic: { name: "MÍTICO", color: "#ff3d6e", glow: "#ff3d6ec0" },
};
export const RARITY_ORDER: Rarity[] = ["common", "rare", "epic", "legendary", "mythic"];

export type Skin = { id: string; kind: "skin"; name: string; rarity: Rarity; body: string; light: string; dark: string; accent?: string; stripe?: string };
export type WheelSet = { id: string; kind: "wheels"; name: string; rarity: Rarity; rim: string; hub?: string };
export type FxKind = "smoke" | "flames" | "neon" | "sparks" | "trail";
export type Effect = { id: string; kind: "effect"; name: string; rarity: Rarity; fx: FxKind; color: string; color2?: string };
export type Item = Skin | WheelSet | Effect;

export const SKINS: Skin[] = [
  { id: "skin-asfalto", kind: "skin", name: "Asfalto", rarity: "common", body: "#4a4f58", light: "#6b717c", dark: "#2c3037" },
  { id: "skin-vermelho", kind: "skin", name: "Vermelho Rua", rarity: "common", body: "#d12a2a", light: "#f45a5a", dark: "#8a1414" },
  { id: "skin-branco", kind: "skin", name: "Branco Pérola", rarity: "common", body: "#ececf0", light: "#ffffff", dark: "#a4a8b2" },
  { id: "skin-verde", kind: "skin", name: "Verde Touge", rarity: "rare", body: "#1fa35c", light: "#4fd88a", dark: "#0d6b38", stripe: "#f5f5f5" },
  { id: "skin-roxo", kind: "skin", name: "Roxo Midnight", rarity: "rare", body: "#6a33c9", light: "#9a66f5", dark: "#40198a" },
  { id: "skin-laranja", kind: "skin", name: "Laranja Sunset", rarity: "rare", body: "#ff7a1a", light: "#ffa660", dark: "#bf4d00", stripe: "#1c1c1f" },
  { id: "skin-rosa", kind: "skin", name: "Rosa Sakura", rarity: "epic", body: "#ff6fae", light: "#ff9fc9", dark: "#c43a78", stripe: "#ffffff" },
  { id: "skin-carbono", kind: "skin", name: "Fibra de Carbono", rarity: "epic", body: "#1b1c20", light: "#34363d", dark: "#0b0b0d", accent: "#0b0b0d", stripe: "#ff2d2d" },
  { id: "skin-ciano", kind: "skin", name: "Ciano Neon", rarity: "epic", body: "#12c8e6", light: "#6cecff", dark: "#0a7f93", stripe: "#101820" },
  { id: "skin-dourado", kind: "skin", name: "Ouro Líquido", rarity: "legendary", body: "#e8b400", light: "#ffe066", dark: "#9a7500", accent: "#2a1f00", stripe: "#fff3b0" },
  { id: "skin-chrome", kind: "skin", name: "Cromado Espelho", rarity: "legendary", body: "#c6ccd6", light: "#ffffff", dark: "#707987", accent: "#e8ecf2" },
  { id: "skin-galaxia", kind: "skin", name: "Galáxia", rarity: "mythic", body: "#2b1a6b", light: "#6b4bd8", dark: "#120a3a", accent: "#0a0620", stripe: "#ff7bf5" },
  { id: "skin-lava", kind: "skin", name: "Lava Viva", rarity: "mythic", body: "#ff4b12", light: "#ffb347", dark: "#8a1a00", accent: "#1a0600", stripe: "#ffe14a" },
];
export const WHEELS: WheelSet[] = [
  { id: "wheel-prata", kind: "wheels", name: "Aro Prata", rarity: "common", rim: "#d5d9e0" },
  { id: "wheel-preto", kind: "wheels", name: "Aro Preto Fosco", rarity: "common", rim: "#2a2b30" },
  { id: "wheel-vermelho", kind: "wheels", name: "Aro Vermelho", rarity: "rare", rim: "#e23030" },
  { id: "wheel-azul", kind: "wheels", name: "Aro Azul Racing", rarity: "rare", rim: "#2f7bff" },
  { id: "wheel-ouro", kind: "wheels", name: "Aro Dourado", rarity: "epic", rim: "#f2c200" },
  { id: "wheel-neon", kind: "wheels", name: "Aro Neon Verde", rarity: "epic", rim: "#37ff8b" },
  { id: "wheel-rosa", kind: "wheels", name: "Aro Rosa Choque", rarity: "legendary", rim: "#ff4fa3" },
  { id: "wheel-arcoiris", kind: "wheels", name: "Aro Arco-íris", rarity: "mythic", rim: "#ffffff", hub: "rainbow" },
];
export const EFFECTS: Effect[] = [
  { id: "fx-fumaca-azul", kind: "effect", name: "Fumaça Azul", rarity: "rare", fx: "smoke", color: "#5aa9ff" },
  { id: "fx-fumaca-rosa", kind: "effect", name: "Fumaça Rosa", rarity: "rare", fx: "smoke", color: "#ff7ac8" },
  { id: "fx-neon-ciano", kind: "effect", name: "Neon Ciano", rarity: "epic", fx: "neon", color: "#27e8ff" },
  { id: "fx-neon-roxo", kind: "effect", name: "Neon Roxo", rarity: "epic", fx: "neon", color: "#b45cff" },
  { id: "fx-faiscas", kind: "effect", name: "Faíscas", rarity: "epic", fx: "sparks", color: "#ffd24a", color2: "#ff7a1a" },
  { id: "fx-chamas", kind: "effect", name: "Chamas no Escapamento", rarity: "legendary", fx: "flames", color: "#ff7a1a", color2: "#ffe14a" },
  { id: "fx-chamas-azuis", kind: "effect", name: "Chamas Azuis", rarity: "legendary", fx: "flames", color: "#3a7bff", color2: "#9fe3ff" },
  { id: "fx-rastro-arco", kind: "effect", name: "Rastro Arco-íris", rarity: "mythic", fx: "trail", color: "#ff4fd8", color2: "#4fe3ff" },
];
export const ALL_ITEMS: Item[] = [...SKINS, ...WHEELS, ...EFFECTS];
export const itemById = (id: string | null | undefined): Item | null => (id ? ALL_ITEMS.find((i) => i.id === id) ?? null : null);
export const skinById = (id: string | null | undefined) => SKINS.find((s) => s.id === id) ?? null;
export const wheelsById = (id: string | null | undefined) => WHEELS.find((s) => s.id === id) ?? null;
export const effectById = (id: string | null | undefined) => EFFECTS.find((s) => s.id === id) ?? null;

/** O que o carro está usando (guardado no perfil e visto por outros jogadores). */
export type Equipped = { skin: string | null; wheels: string | null; effect: string | null };
export const NO_EQUIP: Equipped = { skin: null, wheels: null, effect: null };
export type Look = { car: string; skin: string | null; wheels: string | null; effect: string | null };
