// Ferramentas de teste do ADMIN (só valem para administradores e nunca em partidas online/ranqueadas).
import type { PowerType } from "./engine";

export type Cheats = {
  /** multiplicador da velocidade máxima do carro */
  speed: number;
  /** voar: o carro sobe e passa por cima de tudo, ainda pegando moedas */
  fly: boolean;
  /** modo deus: não bate, não toma dano */
  god: boolean;
  /** ímã de moedas sempre ligado */
  magnet: boolean;
  /** cada moeda vale N */
  coinMul: number;
  /** o poder escolhido volta sozinho assim que você usa */
  infinitePower: PowerType | null;
};

export const OFF: Cheats = { speed: 1, fly: false, god: false, magnet: false, coinMul: 1, infinitePower: null };
export const cheats: Cheats = { ...OFF };

const KEY = "street-detours-admin-cheats";
export function loadCheats() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Cheats>;
    Object.assign(cheats, OFF, raw);
    cheats.speed = Math.min(8, Math.max(1, Number(cheats.speed) || 1));
    cheats.coinMul = Math.min(100, Math.max(1, Math.floor(Number(cheats.coinMul) || 1)));
  } catch { /* storage indisponível */ }
}
export function setCheats(patch: Partial<Cheats>) {
  Object.assign(cheats, patch);
  try { localStorage.setItem(KEY, JSON.stringify(cheats)); } catch { /* storage indisponível */ }
}
export const anyCheat = (c: Cheats) => c.speed > 1 || c.fly || c.god || c.magnet || c.coinMul > 1 || c.infinitePower !== null;
