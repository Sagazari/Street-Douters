// Lógica pura das partidas online (sem Firebase): modos, vencedor, ranking, códigos e interpolação.
export type Mode = "survivor" | "race";
export type Scenery = "day" | "sunset" | "night" | "snow";
export type RoomSettings = { mode: Mode; scenery: Scenery; jump: boolean; drift: boolean; noCoin: boolean; isPublic: boolean };
export type RoomPlayer = { name: string; car: string; rating: number };
export type RoomStatus = "lobby" | "playing" | "finished";
export type Room = {
  code: string; hostUid: string; status: RoomStatus; ranked: boolean; seed: number;
  settings: RoomSettings; players: Record<string, RoomPlayer>; winner: string | null; startedAt: number | null;
};
export type Live = {
  x: number; y: number; z: number; yaw: number; pitch: number; vx: number; vz: number;
  alive: boolean; score: number; car: string; name: string; t: number; diedAt: number | null;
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

/** Suaviza e extrapola as posições recebidas (poucas atualizações por segundo). */
export class GhostTracker {
  private last = new Map<string, { live: Live; at: number }>();
  private shown = new Map<string, { x: number; y: number; z: number; yaw: number; pitch: number }>();
  push(id: string, live: Live, at: number) {
    const prev = this.last.get(id);
    if (!prev || prev.live.t !== live.t) this.last.set(id, { live, at });
  }
  /** Chamar uma vez por frame. */
  frame(now: number, ignore: string): { id: string; name: string; carId: string; x: number; y: number; z: number; yaw: number; pitch: number; alive: boolean }[] {
    const out = [];
    for (const [id, { live, at }] of this.last) {
      if (id === ignore) continue;
      const dt = Math.min(0.6, Math.max(0, (now - at) / 1000));
      const tx = live.alive ? live.x + live.vx * dt : live.x, tz = live.alive ? live.z + live.vz * dt : live.z;
      const cur = this.shown.get(id) ?? { x: tx, y: live.y, z: tz, yaw: live.yaw, pitch: live.pitch };
      const k = 0.25;
      cur.x += (tx - cur.x) * k; cur.y += (live.y - cur.y) * k; cur.z += (tz - cur.z) * k;
      cur.yaw += (live.yaw - cur.yaw) * k; cur.pitch += (live.pitch - cur.pitch) * k;
      this.shown.set(id, cur);
      out.push({ id, name: live.name, carId: live.car, x: cur.x, y: cur.y, z: cur.z, yaw: cur.yaw, pitch: cur.pitch, alive: live.alive });
    }
    return out;
  }
  reset() { this.last.clear(); this.shown.clear(); }
}
