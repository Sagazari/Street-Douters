// Estado do jogador: moedas, carros, nome e conta. Funciona como convidado (localStorage)
// e, com login Google + Firebase configurado, sincroniza com a nuvem.
import { CARS, DEFAULT_CAR, RENAME_COST, carById } from "../game/cars";
import { ensureProfile, findByPublicId, firebaseConfigured, saveProgress, setUsername, signInGoogle, signOutGoogle, watchAuth, type AuthUser, type PublicProfile } from "./firebase";

export type AppState = {
  wallet: number;
  owned: string[];
  selected: string;
  best: number;
  rating: number;
  username: string | null;
  publicId: string | null;
  uid: string | null;
  email: string | null;
  loggedIn: boolean;
  authLoading: boolean;
  cloud: boolean;
  error: string | null;
};

const KEY = "street-detours-profile";
const initialState: AppState = {
  wallet: 0, owned: [DEFAULT_CAR], selected: DEFAULT_CAR, best: 0, rating: 1000, username: null, publicId: null, uid: null, email: null,
  loggedIn: false, authLoading: false, cloud: false, error: null,
};

let state: AppState = initialState;
const listeners = new Set<() => void>();
export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getState = () => state;
export const getServerState = () => initialState;

function persistLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ wallet: state.wallet, owned: state.owned, selected: state.selected, best: state.best, rating: state.rating }));
  } catch { /* storage indisponível */ }
}
function set(patch: Partial<AppState>, local = true) {
  state = { ...state, ...patch };
  if (local) persistLocal();
  listeners.forEach((l) => l());
}
function cloudSync() {
  if (!state.uid || !state.cloud) return;
  void saveProgress(state.uid, { wallet: state.wallet, owned: state.owned, selected: state.selected, best: state.best, rating: state.rating })
    .catch(() => set({ error: "Não consegui salvar na nuvem agora (seu progresso fica salvo neste aparelho)." }, false));
}
const msg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

let started = false;
let unwatch: (() => void) | null = null;

/** Chamar uma vez no navegador (useEffect). */
export function initStore() {
  if (started) return;
  started = true;
  try {
    const raw = localStorage.getItem(KEY);
    const old = Number(localStorage.getItem("street-detours-best") ?? localStorage.getItem("turbo-best") ?? 0) || 0;
    if (raw) {
      const p = JSON.parse(raw) as Partial<AppState>;
      const owned = Array.isArray(p.owned) && p.owned.length ? p.owned.filter((id) => CARS.some((c) => c.id === id)) : [DEFAULT_CAR];
      if (!owned.includes(DEFAULT_CAR)) owned.unshift(DEFAULT_CAR);
      const selected = typeof p.selected === "string" && owned.includes(p.selected) ? p.selected : DEFAULT_CAR;
      set({ wallet: Math.max(0, Number(p.wallet) || 0), owned, selected, best: Math.max(old, Number(p.best) || 0), rating: Number(p.rating) || 1000 }, false);
    } else if (old) set({ best: old }, false);
  } catch { /* começa do zero */ }
  if (!firebaseConfigured()) return;
  set({ authLoading: true }, false);
  void watchAuth((u) => void onUser(u)).then((off) => { unwatch = off; }).catch((e) => set({ authLoading: false, error: msg(e, "Falha ao iniciar o login.") }, false));
}
export function disposeStore() { unwatch?.(); unwatch = null; started = false; }

async function onUser(u: AuthUser | null) {
  if (!u) { set({ uid: null, email: null, loggedIn: false, cloud: false, publicId: null, username: null, authLoading: false }, false); return; }
  set({ authLoading: true, uid: u.uid, email: u.email, loggedIn: true }, false);
  try {
    const c = await ensureProfile(u.uid, { wallet: state.wallet, owned: state.owned, selected: state.selected, best: state.best, rating: state.rating });
    const owned = c.owned.filter((id) => CARS.some((x) => x.id === id));
    if (!owned.includes(DEFAULT_CAR)) owned.unshift(DEFAULT_CAR);
    set({
      wallet: c.wallet, owned, selected: owned.includes(c.selected) ? c.selected : DEFAULT_CAR, best: Math.max(c.best, state.best), rating: c.rating ?? 1000,
      username: c.username, publicId: c.publicId, cloud: true, authLoading: false, error: null,
    });
  } catch (e) {
    set({ authLoading: false, cloud: false, error: msg(e, "Não consegui carregar sua conta.") }, false);
  }
}

export async function login() {
  set({ error: null }, false);
  try { await signInGoogle(); } catch (e) { set({ error: msg(e, "Não foi possível entrar com o Google.") }, false); }
}
export async function logout() {
  try { await signOutGoogle(); } catch (e) { set({ error: msg(e, "Não foi possível sair.") }, false); }
}

/** Fim de corrida: soma as moedas coletadas e atualiza o recorde. */
export function finishRun(coins: number, score: number) {
  set({ wallet: state.wallet + coins, best: Math.max(state.best, score) });
  cloudSync();
}

/** Soma/subtrai pontos da ranqueada (nunca abaixo de 0). */
export function applyRating(delta: number, bonusCoins = 0) {
  set({ rating: Math.max(0, state.rating + delta), wallet: state.wallet + bonusCoins });
  cloudSync();
}

export function selectCar(id: string): boolean {
  if (!state.owned.includes(id)) return false;
  set({ selected: id });
  cloudSync();
  return true;
}

export function buyCar(id: string): string | null {
  const car = carById(id);
  if (state.owned.includes(car.id)) return "Você já tem esse carro.";
  if (state.wallet < car.price) return `Faltam ${car.price - state.wallet} moedas.`;
  set({ wallet: state.wallet - car.price, owned: [...state.owned, car.id], selected: car.id });
  cloudSync();
  return null;
}

/** Primeiro nome grátis; trocas custam RENAME_COST moedas (cobradas no servidor). */
export async function changeName(name: string): Promise<string | null> {
  if (!state.uid || !state.cloud) return "Entre com o Google para ter um nome de usuário.";
  try {
    const r = await setUsername(state.uid, name.trim(), RENAME_COST);
    set({ username: r.username, wallet: r.wallet });
    return null;
  } catch (e) { return msg(e, "Não foi possível trocar o nome."); }
}

export async function searchPlayer(id: string): Promise<{ profile: PublicProfile | null; error: string | null }> {
  if (!state.cloud) return { profile: null, error: "Entre com o Google para procurar jogadores." };
  try { return { profile: await findByPublicId(id), error: null }; } catch (e) { return { profile: null, error: msg(e, "Falha na busca.") }; }
}

export const accountAvailable = firebaseConfigured;
