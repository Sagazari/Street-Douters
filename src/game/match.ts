// Lógica pura das partidas online (sem Firebase): modos, vencedor, ranking, códigos e interpolação.
export type Mode = "survivor" | "race";
export type Scenery = "day" | "sunset" | "night" | "snow";
export type RoomSettings = { mode: Mode; scenery: Scenery; jump: boolean; drift: boolean; noCoin: boolean; isPublic: boolean };
export type RoomPlayer = { name: string; car: string; xp: number; skin: string | null; wheels: string | null; effect: string | null };
export type RoomStatus = "lobby" | "playing" | "finished";
export type Room = {
  code: string; hostUid: string; status: RoomStatus; ranked: boolean; seed: number;
  settings: RoomSettings; players: Record<string, RoomPlayer>; winner: string | null; startedAt: number | null; round?: number;
};
export type Live = {
  x: number; y: number; z: number; yaw: number; pitch: number; vx: number; vz: number;
  alive: boolean; score: number; car: string; name: string; t: number; diedAt: number | null; round?: number;
  oilSpills?: { id: string; x: number; z: number; createdAt: number }[];
};

export const MAX_PLAYERS = 4;
export const RACE_DISTANCE = 1000;
export const ROW_SPACING = 52;
export const STALE_MS = 8000;
export const WIN_BONUS = 30;
export const START_RATING = 1000;
export const DEFAULT_SETTINGS: RoomSettings = { mode: "survivor", scenery: "day", jump: true, drift: true, noCoin: false, isPublic: true };
export const RANKED_SETTINGS: RoomSettings = { mode: "survivor", scenery: "day", jump: true, drift: true, noCoin: false, isPublic: false };
export const MODE_LABEL: Record<Mode, string> = { survivor: "Último a sobreviver", race: `Corrida de ${RACE_DISTANCE} m` };
export const SCENERY_LABEL: Record<Scenery, string> = { day: "Dia", sunset: "Pôr do sol", night: "Noite", snow: "Neve" };

/** "565798", "bp-565798" ou "BP 565798" -> "BP-565798". Códigos de ranqueada começam com RK. */
export function normalizeCode(input: string): string | null {
  const t = input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = /^(BP|RK)?(\d{6})$/.exec(t);
  return m ? `${m[1] ?? "BP"}-${m[2]}` : null;
}
export const newCode = (prefix: "BP" | "RK" = "BP", rnd: () => number = Math.random) => `${prefix}-${String(Math.floor(100000 + rnd() * 900000))}`;

/** Gerador determinístico: todos os jogadores veem os mesmos obstáculos. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Quem venceu e se a partida acabou. `elapsedMs` = tempo desde o início; quem nunca aparece depois de 10 s conta como fora. */
export function evaluate(mode: Mode, ids: string[], live: Record<string, Live>, now: number, elapsedMs: number): { over: boolean; winner: string | null } {
  const fresh = (l: Live | undefined) => (l ? l.alive && now - l.t < STALE_MS : elapsedMs < 10000);
  const alive = ids.filter((id) => fresh(live[id]));
  const zOf = (id: string) => live[id]?.z ?? 0;
  const bestByDistance = () => [...ids].sort((a, b) => zOf(b) - zOf(a))[0] ?? null;
  if (mode === "race") {
    const done = ids.filter((id) => zOf(id) >= RACE_DISTANCE).sort((a, b) => zOf(b) - zOf(a));
    if (done[0]) return { over: true, winner: done[0] };
    if (alive.length === 0 && elapsedMs > 3000) return { over: true, winner: bestByDistance() };
    return { over: false, winner: null };
  }
  if (alive.length === 1 && ids.length > 1) return { over: true, winner: alive[0] ?? null };
  if (alive.length === 0 && elapsedMs > 3000) {
    // todos caíram: vence quem caiu por último (empate: quem foi mais longe)
    const last = [...ids].sort((a, b) => (live[b]?.diedAt ?? 0) - (live[a]?.diedAt ?? 0) || zOf(b) - zOf(a))[0];
    return { over: true, winner: last ?? null };
  }
  return { over: false, winner: null };
}

/** Variação de pontos (Elo, K=24). */
export function eloDelta(mine: number, theirs: number, won: boolean): number {
  const expected = 1 / (1 + 10 ** ((theirs - mine) / 400));
  return Math.round(24 * ((won ? 1 : 0) - expected));
}

/** Interpolação por "snapshots": mostra os outros jogadores ~120 ms no passado, entre duas posições recebidas, o que elimina o efeito de lag. */
export const INTERP_DELAY = 0.12;
type Snap = { at: number; x: number; y: number; z: number; yaw: number; pitch: number; vx: number; vz: number; alive: boolean };
export class GhostTracker {
  private snaps = new Map<string, { snaps: Snap[]; live: Live }>();
  push(id: string, live: Live, at: number) {
    const e = this.snaps.get(id) ?? { snaps: [], live };
    const last = e.snaps[e.snaps.length - 1];
    if (last && last.x === live.x && last.z === live.z && last.alive === live.alive && at - last.at < 0.01) return;
    e.snaps.push({ at, x: live.x, y: live.y, z: live.z, yaw: live.yaw, pitch: live.pitch, vx: live.vx, vz: live.vz, alive: live.alive });
    if (e.snaps.length > 12) e.snaps.shift();
    e.live = live;
    this.snaps.set(id, e);
  }
  /** `now` em segundos. Chamar uma vez por frame. */
  frame(now: number, ignore: string): { id: string; name: string; carId: string; x: number; y: number; z: number; yaw: number; pitch: number; alive: boolean }[] {
    const out = [];
    const t = now - INTERP_DELAY;
    for (const [id, e] of this.snaps) {
      if (id === ignore || e.snaps.length === 0) continue;
      let a: Snap | undefined, b: Snap | undefined;
      for (let i = e.snaps.length - 1; i >= 0; i--) {
        const sn = e.snaps[i] as Snap;
        if (sn.at <= t) { a = sn; b = e.snaps[i + 1]; break; }
      }
      const first = e.snaps[0] as Snap, last = e.snaps[e.snaps.length - 1] as Snap;
      let x: number, y: number, z: number, yaw: number, pitch: number;
      if (!a) { x = first.x; y = first.y; z = first.z; yaw = first.yaw; pitch = first.pitch; }
      else if (b) {
        const k = Math.max(0, Math.min(1, (t - a.at) / Math.max(0.001, b.at - a.at)));
        x = a.x + (b.x - a.x) * k; y = a.y + (b.y - a.y) * k; z = a.z + (b.z - a.z) * k; yaw = a.yaw + (b.yaw - a.yaw) * k; pitch = a.pitch + (b.pitch - a.pitch) * k;
      } else {
        // sem posição mais nova: continua na mesma velocidade por no máximo meio segundo
        const dt = Math.min(0.5, t - a.at);
        x = a.x + (a.alive ? a.vx * dt : 0); y = a.y; z = a.z + (a.alive ? a.vz * dt : 0); yaw = a.yaw; pitch = a.pitch;
      }
      out.push({ id, name: e.live.name, carId: e.live.car, x, y, z, yaw, pitch, alive: last.alive });
    }
    return out;
  }
  reset() { this.snaps.clear(); }
}
