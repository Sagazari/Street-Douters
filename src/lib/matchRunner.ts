// Controla uma partida online em andamento: envia sua posição, recebe a dos outros e decide o vencedor.
import { GhostTracker, evaluate, mulberry32, type Live, type Room } from "../game/match";
import type { Ghost } from "../game/render";
import type { State } from "../game/engine";
import { armDisconnect, clearLive, finishRoom, pushLive, watchLive, watchRoom } from "./rooms";

export type BoardRow = { id: string; name: string; z: number; alive: boolean; me: boolean };

export class MatchRunner {
  readonly rng: () => number;
  readonly startedAt = Date.now();
  private goAt = performance.now() + 3000;
  private tracker = new GhostTracker();
  private live: Record<string, Live> = {};
  private offs: (() => void)[] = [];
  private lastSend = 0;
  private lastEval = 0;
  private sentDead = false;
  private seenOil = new Set<string>();
  ended = false;

  constructor(readonly room: Room, readonly uid: string, private onEnd: (winner: string | null) => void) {
    this.rng = mulberry32(room.seed);
  }

  async connect() {
    this.offs.push(await watchLive(this.room.code, (id, l) => {
      if ((l.round ?? 0) !== (this.room.round ?? 0)) return; // sobra da rodada anterior
      this.live[id] = { ...l, t: Date.now() }; this.tracker.push(id, l, performance.now() / 1000);
    }));
    void clearLive(this.room.code, this.uid).catch(() => undefined);
    void armDisconnect(this.room.code, this.uid).catch(() => undefined);
    this.offs.push(await watchRoom(this.room.code, (r) => {
      if (this.ended) return;
      if (!r || r.status === "finished") this.end(r?.winner ?? null);
    }));
  }
  disconnect() { this.offs.forEach((o) => o()); this.offs = []; }

  private end(winner: string | null) {
    if (this.ended) return;
    this.ended = true;
    this.onEnd(winner);
  }

  /** Segundos restantes da contagem inicial (0 = largou). */
  countdown(now = performance.now()) { return Math.max(0, Math.ceil((this.goAt - now) / 1000)); }

  /** Chamar todo frame. */
  tick(s: State, name: string, car: string, now = performance.now()) {
    if (this.ended) return;
    const dead = s.over;
    // Poças de óleo são transmitidas junto aos snapshots para que os rivais atrás possam escorregar.
    for (const [id, live] of Object.entries(this.live)) {
      if (id === this.uid) continue;
      for (const spill of live.oilSpills ?? []) {
        if (this.seenOil.has(spill.id) || Date.now() - spill.createdAt > 12000) continue;
        this.seenOil.add(spill.id);
        // Todos os corredores compartilham a mesma origem de pista; o z do óleo é absoluto.
        s.objs.push({ kind: "oil", power: "oil", id: spill.id, x: spill.x, z: spill.z, hit: false });
      }
    }
    if (this.seenOil.size > 500) this.seenOil = new Set([...this.seenOil].slice(-250));
    if (now - this.lastSend > 100 || (dead && !this.sentDead)) {
      this.lastSend = now;
      if (dead) this.sentDead = true;
      const c = s.car;
      const prev = this.live[this.uid];
      const l: Live = {
        x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch, vx: c.vx, vz: c.vz, alive: !dead, score: Math.floor(c.z / 2) + s.coins * 10 + Math.floor(s.driftPts),
        car, name, t: Date.now(), diedAt: dead ? (prev?.diedAt ?? Date.now()) : null, round: this.room.round ?? 0,
        oilSpills: s.objs.filter((o) => o.kind === "oil" && !o.hit && o.id).map((o) => ({ id: o.id!, x: o.x, z: o.z, createdAt: Date.now() })),
      };
      this.live[this.uid] = l;
      void pushLive(this.room.code, this.uid, l).catch(() => { /* rede instável: tenta no próximo envio */ });
    }
    if (now - this.lastEval > 500) {
      this.lastEval = now;
      const elapsed = Date.now() - this.startedAt;
      const r = evaluate(this.room.settings.mode, Object.keys(this.room.players), this.live, Date.now(), elapsed);
      if (r.over) { void finishRoom(this.room.code, r.winner).catch(() => { /* outro jogador já encerrou */ }); this.end(r.winner); }
    }
  }

  ghosts(now = performance.now()): Ghost[] {
    return this.tracker.frame(now / 1000, this.uid).map((g) => {
      const pl = this.room.players[g.id];
      return { name: pl?.name ?? g.name, carId: pl?.car ?? g.carId, x: g.x, y: g.y, z: g.z, yaw: g.yaw, pitch: g.pitch, alive: g.alive, skin: pl?.skin ?? null, wheels: pl?.wheels ?? null, effect: pl?.effect ?? null };
    });
  }

  board(): BoardRow[] {
    return Object.entries(this.room.players)
      .map(([id, p]) => ({ id, name: p.name, z: Math.floor(this.live[id]?.z ?? 0), alive: this.live[id]?.alive ?? true, me: id === this.uid }))
      .sort((a, b) => Number(b.alive) - Number(a.alive) || b.z - a.z);
  }
}
