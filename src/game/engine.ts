// Pure game rules and car physics: no React, no DOM.
// World: x = lateral (m), z = forward (m), y = up (m).
export const ROAD_HALF = 7.5;
export const LANES = [-5, 0, 5] as const;
export const CAR_W = 1.8;
export const CAR_L = 3.6;
// Feel constants
export const START_SPEED = 18;
export const MAX_SPEED = 42;
export const SPEED_GAIN = 0.25; // m/s per second
export const ENGINE = 14; // how fast forward speed reaches target
export const GRIP = 9; // lateral velocity decay, normal
export const DRIFT_GRIP = 1.2; // lateral velocity decay while drifting
export const TURN = 2.4; // yaw rate rad/s at full lock
export const DRIFT_TURN = 1.5; // yaw multiplier while drifting
export const STEER_RATE = 6; // how fast the wheel turns
export const MAX_YAW = 1.1;
export const GRAVITY = 24;
export const DRIFT_MIN_SLIP = 2.5;
export const COIN_SPACING = 14;
export const JUMP_VY = 10;
export const MAX_JUMPS = 2;
// Ramp: a real slope the car drives up, then leaves in the air.
export const RAMP_LEN = 5;
export const RAMP_H = 1.2;
export const RAMP_HALF_W = 1.6;
export const RAMP_ANGLE = Math.atan2(RAMP_H, RAMP_LEN);
// Red trucks drive toward the player, Subway Surfers style.
export const TRUCK_SPEED = -12;
export const TRUCK_LEN = 7;
export const TRUCK_H = 3.1;

export type Kind = "barrier" | "coin" | "ramp" | "van" | "cone" | "crate" | "truck";
export type Obj = { kind: Kind; x: number; z: number; hit: boolean; vz?: number };
export type Car = {
  x: number; z: number; y: number; vx: number; vz: number; vy: number; yaw: number; steer: number;
  air: boolean; ramp: Obj | null;
  /** nose-up positive (rad) */
  pitch: number; pitchV: number;
  /** body offset over the wheels (m, negative = compressed) */
  susp: number; suspV: number;
};
export type Ev = "coin" | "crash" | "jump" | "launch" | "land" | "driftStart" | "driftEnd";
export type CarStats = { maxSpeed: number; turn: number; drift: number };
export const DEFAULT_STATS: CarStats = { maxSpeed: MAX_SPEED, turn: 1, drift: 1 };
export type Rules = { jump: boolean; drift: boolean; /** 0 = espaçamento normal; >0 = fixo (partidas online iguais para todos) */ spacing: number };
export const DEFAULT_RULES: Rules = { jump: true, drift: true, spacing: 0 };
export type State = {
  car: Car; target: number; coins: number; driftPts: number; driftCombo: number;
  objs: Obj[]; nextRow: number; over: boolean; time: number; jumps: number; noCoin: boolean;
  stats: CarStats; events: Ev[]; drifting: boolean; rules: Rules;
};
export type Input = { steer: number; drift: boolean };

export function initial(noCoin = false, stats: CarStats = DEFAULT_STATS, rules: Rules = DEFAULT_RULES): State {
  return {
    car: {
      x: 0, z: 0, y: 0, vx: 0, vz: START_SPEED, vy: 0, yaw: 0, steer: 0,
      air: false, ramp: null, pitch: 0, pitchV: 0, susp: 0, suspV: 0,
    },
    target: START_SPEED, coins: 0, driftPts: 0, driftCombo: 0, objs: [], nextRow: 48, over: false, time: 0, jumps: 0, noCoin,
    stats, events: [], drifting: false, rules,
  };
}

export const score = (s: State) => Math.floor(s.car.z / 2) + s.coins * 10 + Math.floor(s.driftPts);
export const speedOf = (c: Car) => Math.hypot(c.vx, c.vz);
/** Sideways speed relative to where the nose points. */
export const slipOf = (c: Car) => c.vx * Math.cos(c.yaw) - c.vz * Math.sin(c.yaw);

/** Height of a ramp surface at forward position z. */
export const rampHeight = (o: Obj, z: number) =>
  Math.max(0, Math.min(1, (z - (o.z - RAMP_LEN / 2)) / RAMP_LEN)) * RAMP_H;

function rampUnder(s: State, c: Car): Obj | null {
  for (const o of s.objs) {
    if (o.kind !== "ramp") continue;
    if (Math.abs(o.x - c.x) < RAMP_HALF_W && c.z >= o.z - RAMP_LEN / 2 && c.z <= o.z + RAMP_LEN / 2) return o;
  }
  return null;
}

function crash(s: State) {
  if (!s.over) s.events.push("crash");
  s.over = true;
}

export function jump(s: State): boolean {
  if (s.over || !s.rules.jump || s.jumps >= MAX_JUMPS) return false;
  s.car.vy = JUMP_VY;
  s.car.y = Math.max(0.01, s.car.y);
  s.car.air = true;
  s.car.ramp = null;
  s.jumps++;
  s.events.push("jump");
  return true;
}

function spawnRow(s: State, rnd: () => number) {
  const z = s.nextRow;
  const free = Math.floor(rnd() * 3);
  LANES.forEach((x, i) => {
    if (i === free) {
      for (let k = 0; k < 2; k++) s.objs.push({ kind: "coin", x, z: z + k * COIN_SPACING, hit: false });
      return;
    }
    const r = rnd();
    if (r < 0.2) s.objs.push({ kind: "van", x, z, hit: false });
    else if (r < 0.4) s.objs.push({ kind: "crate", x, z, hit: false });
    else if (r < 0.56) s.objs.push({ kind: "cone", x, z, hit: false });
    else if (r < 0.72) {
      s.objs.push({ kind: "ramp", x, z: z - 7, hit: false });
      s.objs.push({ kind: "barrier", x, z, hit: false });
    } else if (r < 0.86) s.objs.push({ kind: "truck", x, z: z + 10, hit: false, vz: TRUCK_SPEED });
  });
  s.nextRow += s.rules.spacing > 0 ? s.rules.spacing : Math.max(48, 58 - s.target * 0.2);
}

export function step(s: State, dt: number, input: Input, rnd: () => number = Math.random): void {
  let remaining = Math.max(0, Math.min(dt, 0.1));
  while (remaining > 0.000001 && !s.over) {
    const tick = Math.min(remaining, 1 / 120);
    tickStep(s, tick, input, rnd);
    remaining -= tick;
  }
}

function tickStep(s: State, dt: number, input: Input, rnd: () => number): void {
  if (s.over) return;
  const c = s.car;
  s.time += dt;
  s.target = Math.min(s.stats.maxSpeed, s.target + SPEED_GAIN * dt);
  c.steer += (input.steer - c.steer) * (1 - Math.exp(-STEER_RATE * dt));

  const wantDrift = input.drift && s.rules.drift;
  const grounded = !c.air;
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); // forward
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw); // right
  let vF = c.vx * fx + c.vz * fz;
  let vR = c.vx * rx + c.vz * rz;
  if (grounded) {
    vF += (s.target - vF) * (1 - Math.exp(-ENGINE * dt / 4));
    vR *= Math.exp(-(wantDrift ? DRIFT_GRIP / s.stats.drift : GRIP) * dt);
    const turn = TURN * s.stats.turn * Math.min(1, vF / 8) * (wantDrift ? DRIFT_TURN : 1);
    c.yaw += c.steer * turn * dt;
    if (!wantDrift) c.yaw *= Math.exp(-0.6 * dt); // self-centering
    c.yaw = Math.max(-MAX_YAW, Math.min(MAX_YAW, c.yaw));
  }
  c.vx = fx * vF + rx * vR;
  c.vz = Math.max(4, fz * vF + rz * vR);

  // drift scoring + events
  const slip = Math.abs(vR);
  const nowDrifting = grounded && wantDrift && slip > DRIFT_MIN_SLIP;
  if (nowDrifting) {
    s.driftCombo += slip * dt;
    s.driftPts += slip * dt * 3;
  } else s.driftCombo = Math.max(0, s.driftCombo - dt * 4);
  if (nowDrifting !== s.drifting) {
    s.drifting = nowDrifting;
    s.events.push(nowDrifting ? "driftStart" : "driftEnd");
  }

  c.x += c.vx * dt;
  c.z += c.vz * dt;

  // vertical: ramp surface, flight and landing
  const under = rampUnder(s, c);
  const gh = under ? rampHeight(under, c.z) : 0;
  if (!c.air) {
    if (c.ramp && !under) {
      if (c.z >= c.ramp.z + RAMP_LEN / 2 - 0.05) {
        // drove off the end of the ramp: take off
        c.air = true;
        c.vy = 8 + speedOf(c) * 0.06;
        s.jumps = 1;
        s.events.push("launch");
      } else {
        c.air = true; // slid off the side
        c.vy = 0;
      }
      c.ramp = null;
    } else {
      c.ramp = under;
      c.y = gh;
      c.vy = 0;
    }
  } else {
    c.vy -= GRAVITY * dt;
    c.y += c.vy * dt;
    if (c.y <= gh && c.vy < 0) {
      const impact = -c.vy;
      c.y = gh;
      c.vy = 0;
      c.air = false;
      c.ramp = under;
      s.jumps = 0;
      c.suspV -= Math.min(impact, 16) * 0.12;
      if (impact > 3) s.events.push("land");
    }
  }

  // pitch: nose up on ramp, follows the flight arc in the air, springs back on the ground
  const pitchTarget = c.air ? Math.max(-0.7, Math.min(0.7, Math.atan2(c.vy, Math.max(6, c.vz)))) : c.ramp ? RAMP_ANGLE : 0;
  const k = c.air ? 22 : 70;
  const d = c.air ? 7 : 7;
  c.pitchV += ((pitchTarget - c.pitch) * k - c.pitchV * d) * dt;
  c.pitch += c.pitchV * dt;
  // body suspension spring
  c.suspV += (-c.susp * 150 - c.suspV * 5.5) * dt;
  c.susp = Math.max(-0.2, Math.min(0.2, c.susp + c.suspV * dt));

  // walls bounce and scrub speed
  const lim = ROAD_HALF - CAR_W / 2;
  if (Math.abs(c.x) > lim) {
    c.x = Math.sign(c.x) * lim;
    c.vx = -c.vx * 0.3;
    c.vz *= 0.92;
    c.yaw *= 0.5;
  }

  while (s.nextRow < c.z + 160) spawnRow(s, rnd);

  // trucks move and flatten whatever static obstacle is in their lane
  for (const o of s.objs) {
    if (o.vz === undefined) continue;
    o.z += o.vz * dt;
    for (const p of s.objs) {
      if (p === o || p.hit || p.vz !== undefined || p.kind === "coin") continue;
      if (Math.abs(p.x - o.x) < 1 && Math.abs(p.z - o.z) < TRUCK_LEN / 2 + 2) p.hit = true;
    }
  }

  for (const o of s.objs) {
    if (o.hit) continue;
    const dx = Math.abs(o.x - c.x), dz = Math.abs(o.z - c.z);
    if (o.kind === "coin") {
      if (dx < 1.05 && dz < 1.1 && Math.abs(c.y - 0.5) < 1.3) {
        o.hit = true; s.coins++; s.events.push("coin");
        if (s.noCoin) crash(s);
      }
    } else if (o.kind !== "ramp") {
      const width = o.kind === "cone" ? 1.1 : o.kind === "van" ? 1.9 : o.kind === "truck" ? 2.1 : 1.6;
      const length = o.kind === "truck" ? TRUCK_LEN / 2 + 1.1 : o.kind === "van" ? 3.5 : 2.1;
      const height = o.kind === "truck" ? TRUCK_H : o.kind === "van" ? 2.5 : o.kind === "crate" ? 1.6 : 1.1;
      if (dx < width && dz < length && c.y < height) crash(s);
    }
  }
  s.objs = s.objs.filter((o) => o.z > c.z - 10);
}
