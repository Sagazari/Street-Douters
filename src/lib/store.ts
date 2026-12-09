// Estado do jogador: moedas, troféus, XP/rank, carros, itens, missões, amigos e conta.
// Funciona como convidado (localStorage) e, com login Google + Firebase, sincroniza com a nuvem.
import { CARS, DEFAULT_CAR, RENAME_COST, carById } from "../game/cars";
import { ALL_ITEMS, NO_EQUIP, itemById, type Equipped, type Item } from "../game/cosmetics";
import { MISSION_POOL, addProgress, dayKey, freshMissions, matchXp, missionById, missionDone, promotion, rankOf, rewardTotals, rollChest, runXp, type Metric, type MissionState, type Rank, type Reward, RANKED_TROPHIES } from "../game/progress";
import { addFriend, ensureProfile, findByPublicId, firebaseConfigured, getPublicProfile, removeFriend, saveProfile, setUsername, signInGoogle, signOutGoogle, watchAuth, watchFriendEdges, type AuthUser, type ProfileData, type PublicProfile } from "./firebase";

export type Promo = { from: Rank; to: Rank };
export type Friends = { friends: PublicProfile[]; incoming: PublicProfile[]; outgoing: PublicProfile[] };
export type AppState = ProfileData & {
  username: string | null; publicId: string | null; uid: string | null; email: string | null;
  loggedIn: boolean; authLoading: boolean; cloud: boolean; error: string | null;
  promo: Promo | null; friends: Friends; missions: MissionState;
};
export type RunStats = { coins: number; score: number; distance: number; driftPts: number; ramps: number; smash: number };

const KEY = "street-detours-profile-v2";
const initialState: AppState = {
  wallet: 0, owned: [DEFAULT_CAR], selected: DEFAULT_CAR, best: 0, topKm: 0, topDrift: 0, xp: 0, trophies: 0, inventory: [], equipped: NO_EQUIP, chests: [],
  missions: freshMissions("2000-01-01"), username: null, publicId: null, uid: null, email: null,
  loggedIn: false, authLoading: false, cloud: false, error: null, promo: null, friends: { friends: [], incoming: [], outgoing: [] },
};

let state: AppState = initialState;
const listeners = new Set<() => void>();
export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getState = () => state;
export const getServerState = () => initialState;

const profileOf = (s: AppState): ProfileData => ({ wallet: s.wallet, owned: s.owned, selected: s.selected, best: s.best, topKm: s.topKm ?? 0, topDrift: s.topDrift ?? 0, xp: s.xp, trophies: s.trophies, inventory: s.inventory, equipped: s.equipped, chests: s.chests, missions: s.missions });

function persistLocal() {
  try { localStorage.setItem(KEY, JSON.stringify(profileOf(state))); } catch { /* storage indisponível */ }
}
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncFails = 0;
const syncMessage = (e: unknown) => /permission|insufficient/i.test(String((e as { code?: string; message?: string })?.code ?? "") + String((e as Error)?.message ?? ""))
  ? "A nuvem recusou o salvamento (regras do Firestore desatualizadas). Publique o firestore.rules do projeto."
  : "Não consegui salvar na nuvem agora. Seu progresso fica salvo neste aparelho e tento de novo.";
async function flushCloud() {
  if (!state.uid || !state.cloud) return;
  try {
    await saveProfile(state.uid, profileOf(state));
    syncFails = 0;
    if (state.error && /nuvem/i.test(state.error)) set({ error: null }, false);
  } catch (e) {
    syncFails++;
    set({ error: syncMessage(e) }, false);
    if (syncFails < 6) { if (syncTimer) clearTimeout(syncTimer); syncTimer = setTimeout(() => void flushCloud(), Math.min(30000, 2000 * 2 ** syncFails)); } // nova tentativa com espera crescente
  }
}
function cloudSync() {
  if (!state.uid || !state.cloud) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => void flushCloud(), 700);
}
if (typeof window !== "undefined") {
  // compra ou prêmio logo antes de fechar/trocar de app: envia na hora, sem esperar o intervalo
  const now = () => { if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; void flushCloud(); } };
  window.addEventListener("pagehide", now);
  document.addEventListener("visibilitychange", () => { if (document.hidden) now(); });
}
function set(patch: Partial<AppState>, save = true) {
  state = { ...state, ...patch };
  if (save) { persistLocal(); cloudSync(); }
  listeners.forEach((l) => l());
}
const msg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Troca para o dia atual quando virou o dia. */
function todayMissions(m: MissionState): MissionState {
  const today = dayKey();
  return m.day === today ? m : freshMissions(today);
}

let started = false;
let unwatch: (() => void) | null = null;
let unwatchFriends: (() => void) | null = null;

/** Chamar uma vez no navegador (useEffect). */
export function initStore() {
  if (started) return;
  started = true;
  try {
    const raw = localStorage.getItem(KEY);
    const oldBest = Number(localStorage.getItem("street-detours-best") ?? 0) || 0;
    const legacy = localStorage.getItem("street-detours-profile");
    const p = (raw ? JSON.parse(raw) : legacy ? JSON.parse(legacy) : null) as Partial<ProfileData> | null;
    if (p) {
      const owned = (Array.isArray(p.owned) && p.owned.length ? p.owned : [DEFAULT_CAR]).filter((id) => CARS.some((c) => c.id === id));
      if (!owned.includes(DEFAULT_CAR)) owned.unshift(DEFAULT_CAR);
      const inventory = (p.inventory ?? []).filter((id) => ALL_ITEMS.some((i) => i.id === id));
      const eq = { ...NO_EQUIP, ...(p.equipped ?? {}) };
      const own = (id: string | null) => (id && inventory.includes(id) ? id : null);
      set({
        wallet: Math.max(0, Number(p.wallet) || 0), owned, selected: typeof p.selected === "string" && owned.includes(p.selected) ? p.selected : DEFAULT_CAR,
        best: Math.max(oldBest, Number(p.best) || 0), topKm: Math.max(0, Number(p.topKm) || 0), topDrift: Math.max(0, Number(p.topDrift) || 0), xp: Math.max(0, Number(p.xp) || 0), trophies: Math.max(0, Number(p.trophies) || 0), inventory,
        equipped: { skin: own(eq.skin), wheels: own(eq.wheels), effect: own(eq.effect) }, chests: (p.chests ?? []).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6),
        missions: todayMissions(p.missions ?? freshMissions()),
      }, false);
    } else set({ best: oldBest, missions: freshMissions() }, false);
  } catch { set({ missions: freshMissions() }, false); }
  if (!firebaseConfigured()) return;
  set({ authLoading: true }, false);
  void watchAuth((u) => void onUser(u)).then((off) => { unwatch = off; }).catch((e) => set({ authLoading: false, error: msg(e, "Falha ao iniciar o login.") }, false));
}
export function disposeStore() { unwatch?.(); unwatchFriends?.(); unwatch = null; unwatchFriends = null; started = false; }

async function onUser(u: AuthUser | null) {
  unwatchFriends?.(); unwatchFriends = null;
  if (!u) { set({ uid: null, email: null, loggedIn: false, cloud: false, publicId: null, username: null, authLoading: false, friends: { friends: [], incoming: [], outgoing: [] } }, false); return; }
  set({ authLoading: true, uid: u.uid, email: u.email, loggedIn: true }, false);
  try {
    const c = await ensureProfile(u.uid, profileOf(state));
    const owned = c.owned.filter((id) => CARS.some((x) => x.id === id));
    if (!owned.includes(DEFAULT_CAR)) owned.unshift(DEFAULT_CAR);
    set({
      wallet: c.wallet, topKm: c.topKm ?? 0, topDrift: c.topDrift ?? 0, owned, selected: owned.includes(c.selected) ? c.selected : DEFAULT_CAR, best: Math.max(c.best, state.best), xp: c.xp, trophies: c.trophies,
      inventory: c.inventory.filter((id) => ALL_ITEMS.some((i) => i.id === id)), equipped: c.equipped, chests: c.chests, missions: todayMissions(c.missions ?? freshMissions()),
      username: c.username, publicId: c.publicId, cloud: true, authLoading: false, error: null,
    });
    void watchFriendEdges(u.uid, (out, inc) => void resolveFriends(out, inc)).then((off) => { unwatchFriends = off; }).catch(() => undefined);
  } catch (e) {
    set({ authLoading: false, cloud: false, error: msg(e, "Não consegui carregar sua conta.") }, false);
  }
}

async function resolveFriends(out: string[], inc: string[]) {
  const load = async (ids: string[]) => (await Promise.all(ids.map((id) => getPublicProfile(id).catch(() => null)))).filter((p): p is PublicProfile => p !== null);
  const [outP, incP] = await Promise.all([load(out), load(inc)]);
  const mutual = outP.filter((p) => inc.includes(p.uid));
  set({ friends: { friends: mutual, outgoing: outP.filter((p) => !inc.includes(p.uid)), incoming: incP.filter((p) => !out.includes(p.uid)) } }, false);
}

export async function login() {
  set({ error: null }, false);
  try { await signInGoogle(); } catch (e) { set({ error: msg(e, "Não foi possível entrar com o Google.") }, false); }
}
export async function logout() {
  try { await signOutGoogle(); } catch (e) { set({ error: msg(e, "Não foi possível sair.") }, false); }
}

// ---------------- XP, rank e baús ----------------
/** Soma XP. Se mudar de classe (ex.: Bronze 5 → Prata 1), guarda a promoção e ganha um baú. */
export function addXp(n: number) {
  if (n <= 0) return;
  const old = state.xp, xp = old + Math.floor(n);
  const promo = promotion(old, xp);
  set({ xp, ...(promo ? { promo, chests: [...state.chests, promo.to.tierIdx] } : {}) });
}
export function dismissPromo() { set({ promo: null }, false); }

/** Abre o próximo baú guardado e aplica o que veio. Devolve o que saiu (para a animação). */
export function openNextChest(): { tierIdx: number; rewards: Reward[] } | null {
  const [tierIdx, ...rest] = state.chests;
  if (tierIdx === undefined) return null;
  const rewards = rollChest(tierIdx, state.inventory);
  const t = rewardTotals(rewards);
  set({ chests: rest, wallet: state.wallet + t.coins, inventory: [...state.inventory, ...t.items] });
  addXp(t.xp);
  return { tierIdx, rewards };
}
/** Dá um baú de uma classe (ex.: recompensa de missão). */
export function grantChest(tierIdx: number) { set({ chests: [...state.chests, tierIdx] }); }

/** Compra um baú cosmético específico; baús de ranqueada nunca são vendidos. */
export function buyCosmeticChest(kind: Item["kind"]): { item: Item; duplicate: boolean; refund: number } | null {
  const prices: Record<Item["kind"], number> = { skin: 320, wheels: 280, effect: 360 };
  const price = prices[kind];
  if (state.wallet < price) return null;
  const pool = ALL_ITEMS.filter((item) => item.kind === kind);
  if (!pool.length) return null;
  const item = pool[Math.floor(Math.random() * pool.length)]!;
  const duplicate = state.inventory.includes(item.id);
  const refund = duplicate ? Math.round(price * 0.35) : 0;
  set({ wallet: state.wallet - price + refund, inventory: duplicate ? state.inventory : [...state.inventory, item.id] });
  return { item, duplicate, refund };
}

export function equip(kind: Item["kind"], id: string | null) {
  if (id !== null) { const it = itemById(id); if (!it || it.kind !== kind || !state.inventory.includes(id)) return; }
  const key = kind === "skin" ? "skin" : kind === "wheels" ? "wheels" : "effect";
  set({ equipped: { ...state.equipped, [key]: id } as Equipped });
}

// ---------------- corridas e partidas ----------------
function progressMissions(stats: Partial<Record<Metric, number>>) {
  let m = todayMissions(state.missions);
  for (const [metric, v] of Object.entries(stats) as [Metric, number][]) m = addProgress(m, metric, v);
  return m;
}
/** Fim de uma corrida solo. */
export function finishRun(r: RunStats) {
  set({ wallet: state.wallet + r.coins, best: Math.max(state.best, r.score), topKm: Math.max(state.topKm ?? 0, r.distance), topDrift: Math.max(state.topDrift ?? 0, r.driftPts), missions: progressMissions({ runs: 1, coins: r.coins, drift: Math.floor(r.driftPts), distance: Math.floor(r.distance), ramps: r.ramps, smash: r.smash }) });
  addXp(runXp(r.score));
}
/** Fim de uma partida online (casual ou ranqueada). */
export function finishMatch(r: RunStats, won: boolean, ranked: boolean, bonusCoins: number) {
  set({
    wallet: state.wallet + r.coins + (won ? bonusCoins : 0), best: Math.max(state.best, r.score), topKm: Math.max(state.topKm ?? 0, r.distance), topDrift: Math.max(state.topDrift ?? 0, r.driftPts), trophies: state.trophies + (ranked && won ? RANKED_TROPHIES.win : 0),
    missions: progressMissions({ runs: 1, coins: r.coins, drift: Math.floor(r.driftPts), distance: Math.floor(r.distance), ramps: r.ramps, smash: r.smash, wins: won ? 1 : 0 }),
  });
  addXp(matchXp(won, ranked) + runXp(r.score));
}

// ---------------- missões ----------------
export function claimMission(id: string): boolean {
  const m = todayMissions(state.missions);
  const def = missionById(id);
  if (!def || m.claimed.includes(id) || !missionDone(m, id) || !m.ids.includes(id)) return false;
  const claimed = [...m.claimed, id];
  set({ wallet: state.wallet + def.coins, missions: { ...m, claimed } });
  addXp(def.xp);
  if (claimed.length === m.ids.length) grantChest(1); // todas as 4 do dia: baú de Prata
  return true;
}
export const missionsToday = () => todayMissions(state.missions);

// ---------------- carros ----------------
/** ADMIN: dá itens à própria conta (moedas, carros, Top Drift, Top Km, XP, troféus). Sincroniza com a nuvem; só administradores passam dos limites normais das regras. */
export function adminGrantSelf(g: { coins?: number; cars?: string[]; topDrift?: number; topKm?: number; xp?: number; trophies?: number }) {
  const n = (v: number | undefined) => Math.max(0, Math.floor(Number(v) || 0));
  set({
    wallet: state.wallet + n(g.coins),
    owned: Array.from(new Set([...state.owned, ...(g.cars ?? [])])),
    topDrift: g.topDrift === undefined ? state.topDrift : n(g.topDrift),
    topKm: g.topKm === undefined ? state.topKm : n(g.topKm),
    xp: state.xp + n(g.xp),
    trophies: state.trophies + n(g.trophies),
  });
}
export function selectCar(id: string): boolean {
  if (!state.owned.includes(id)) return false;
  set({ selected: id });
  return true;
}
export function buyCar(id: string): string | null {
  const car = carById(id);
  if (state.owned.includes(car.id)) return "Você já tem esse carro.";
  if (state.wallet < car.price) return `Faltam ${car.price - state.wallet} moedas.`;
  set({ wallet: state.wallet - car.price, owned: [...state.owned, car.id], selected: car.id });
  return null;
}

// ---------------- nome, busca e amigos ----------------
export async function changeName(name: string): Promise<string | null> {
  if (!state.uid || !state.cloud) return "Entre com o Google para ter um nome de usuário.";
  try {
    const r = await setUsername(state.uid, name.trim(), RENAME_COST);
    set({ username: r.username, wallet: r.wallet }, false);
    persistLocal();
    return null;
  } catch (e) { return msg(e, "Não foi possível trocar o nome."); }
}
export async function searchPlayer(id: string): Promise<{ profile: PublicProfile | null; error: string | null }> {
  if (!state.cloud) return { profile: null, error: "Entre com o Google para procurar jogadores." };
  try { return { profile: await findByPublicId(id), error: null }; } catch (e) { return { profile: null, error: msg(e, "Falha na busca.") }; }
}
export async function friendAdd(otherUid: string): Promise<string | null> {
  if (!state.uid || !state.cloud) return "Entre com o Google para adicionar amigos.";
  try { await addFriend(state.uid, otherUid); return null; } catch (e) { return msg(e, "Não foi possível adicionar."); }
}
export async function friendRemove(otherUid: string): Promise<string | null> {
  if (!state.uid) return "Entre com o Google.";
  try { await removeFriend(state.uid, otherUid); return null; } catch (e) { return msg(e, "Não foi possível remover."); }
}

export const rank = () => rankOf(state.xp);
export const accountAvailable = firebaseConfigured;
export { MISSION_POOL };
