// Pure game rules and car physics: no React, no DOM.
export const ROAD_HALF = 7.5;
export const LANES = [-5, 0, 5] as const;
export const CAR_W = 1.8;
export const CAR_L = 3.6;

export const START_SPEED = 18;
export const MAX_SPEED = 42;
export const SPEED_GAIN = 0.25;
export const ENGINE = 14;
export const GRIP = 10.5;
export const DRIFT_GRIP = 1.65;
export const TURN = 2.35;
export const DRIFT_TURN = 1.65;
export const STEER_RATE = 7.5;
export const MAX_YAW = 0.92;
export const GRAVITY = 24;
export const DRIFT_MIN_SLIP = 2.0;
export const COIN_SPACING = 14;
export const JUMP_VY = 10.2;
export const MAX_JUMPS = 2;

export const RAMP_LEN = 5;
export const RAMP_H = 1.2;
export const RAMP_HALF_W = 1.6;
export const RAMP_ANGLE = Math.atan2(RAMP_H, RAMP_LEN);

export const TRUCK_SPEED = -12;
export const TRUCK_LEN = 7;
export const TRUCK_H = 3.1;

export type Kind = "barrier" | "coin" | "ramp" | "van" | "cone" | "crate" | "truck";
export type Obj = {
  kind: Kind;
  x: number;
  z: number;
  hit: boolean;
  vz?: number;
  knocked?: boolean;
  kx?: number;
  ky?: number;
  kz?: number;
  kvx?: number;
  kvy?: number;
  kvz?: number;
  krot?: number;
};

export type SkidMark = {
  lx: number;
  lz: number;
  rx: number;
  rz: number;
  alpha: number;
};

export type Car = {
  x: number; z: number; y: number;
  vx: number; vz: number; vy: number;
  yaw: number; steer: number;
  roll: number; rollV: number;
  slipAngle: number;
  air: boolean; ramp: Obj | null;
  pitch: number; pitchV: number;
  susp: number; suspV: number;
};

export type Ev = "coin" | "crash" | "jump" | "launch" | "land" | "driftStart" | "driftEnd" | "bump";
export type CarStats = { maxSpeed: number; turn: number; drift: number };
export const DEFAULT_STATS: CarStats = { maxSpeed: MAX_SPEED, turn: 1, drift: 1 };
export type Rules = { jump: boolean; drift: boolean; spacing: number };
export const DEFAULT_RULES: Rules = { jump: true, drift: true, spacing: 0 };

export type State = {
  car: Car;
  target: number;
  coins: number;
  driftPts: number;
  driftCombo: number;
  objs: Obj[];
  skids: SkidMark[];
  nextRow: number;
  over: boolean;
  time: number;
  jumps: number;
  noCoin: boolean;
  stats: CarStats;
  events: Ev[];
  drifting: boolean;
  rules: Rules;
  shake: number;
};
export type Input = { steer: number; drift: boolean };

export function initial(noCoin = false, stats: CarStats = DEFAULT_STATS, rules: Rules = DEFAULT_RULES): State {
  return {
    car: {
      x: 0, z: 0, y: 0, vx: 0, vz: START_SPEED, vy: 0, yaw: 0, steer: 0,
      roll: 0, rollV: 0, slipAngle: 0,
      air: false, ramp: null, pitch: 0, pitchV: 0, susp: 0, suspV: 0,
    },
    target: START_SPEED, coins: 0, driftPts: 0, driftCombo: 0, objs: [], skids: [], nextRow: 48, over: false, time: 0, jumps: 0, noCoin,
    stats, events: [], drifting: false, rules, shake: 0,
  };
}

export const score = (s: State) => Math.floor(s.car.z / 2) + s.coins * 10 + Math.floor(s.driftPts);
export const speedOf = (c: Car) => Math.hypot(c.vx, c.vz);
export const slipOf = (c: Car) => c.vx * Math.cos(c.yaw) - c.vz * Math.sin(c.yaw);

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
  if (!s.over) {
    s.events.push("crash");
    s.shake = 1.0;
  }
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

export function applyCarBump(s: State, otherX: number, otherZ: number, otherVx: number) {
  if (s.over) return;
  const dx = s.car.x - otherX;
  const dz = s.car.z - otherZ;
  if (Math.abs(dx) < CAR_W * 0.95 && Math.abs(dz) < CAR_L * 0.92 && s.car.y < 1.1) {
    const pushDir = dx === 0 ? (Math.random() > 0.5 ? 1 : -1) : Math.sign(dx);
    s.car.vx += pushDir * 6.5 + otherVx * 0.25;
    s.car.x += pushDir * 0.18;
    s.car.rollV += pushDir * 3.5;
    s.shake = Math.max(s.shake, 0.45);
    s.events.push("bump");
  }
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
  s.shake = Math.max(0, s.shake - dt * 3.2);
  s.target = Math.min(s.stats.maxSpeed, s.target + SPEED_GAIN * dt);
  c.steer += (input.steer - c.steer) * (1 - Math.exp(-STEER_RATE * dt));

  const wantDrift = input.drift && s.rules.drift;
  const grounded = !c.air;

  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  let vF = c.vx * fx + c.vz * fz;
  let vR = c.vx * rx + c.vz * rz;

  if (grounded) {
    const targetSpeed = wantDrift ? s.target * 0.94 : s.target;
    vF += (targetSpeed - vF) * (1 - Math.exp(-ENGINE * dt / 4));

    const gripFactor = wantDrift ? (DRIFT_GRIP / Math.max(0.75, s.stats.drift)) : GRIP;
    vR *= Math.exp(-gripFactor * dt);

    const speedFactor = Math.min(1, vF / 9);
    const turnRate = TURN * s.stats.turn * speedFactor * (wantDrift ? DRIFT_TURN : 1);
    c.yaw += c.steer * turnRate * dt;

    if (!wantDrift) {
      const velYaw = Math.atan2(c.vx, Math.max(6, c.vz)) * 0.45;
      c.yaw += (velYaw - c.yaw) * (1 - Math.exp(-4.2 * dt));
    } else if (Math.abs(c.steer) < 0.05) {
      c.yaw *= Math.exp(-0.9 * dt);
    }
    c.yaw = Math.max(-MAX_YAW, Math.min(MAX_YAW, c.yaw));
  }

  c.vx = fx * vF + rx * vR;
  c.vz = Math.max(5, fz * vF + rz * vR);

  const moveAngle = Math.atan2(c.vx, Math.max(1, c.vz));
  c.slipAngle = c.yaw - moveAngle;

  const slip = Math.abs(vR);
  const nowDrifting = grounded && wantDrift && slip > DRIFT_MIN_SLIP;
  if (nowDrifting) {
    s.driftCombo += slip * dt;
    s.driftPts += slip * dt * 3.5;

    const rearOffset = -CAR_L * 0.34;
    const trackHalf = CAR_W * 0.44;
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    const lx = c.x - trackHalf * cy + rearOffset * sy;
    const lz = c.z + trackHalf * sy + rearOffset * cy;
    const rxW = c.x + trackHalf * cy + rearOffset * sy;
    const rzW = c.z - trackHalf * sy + rearOffset * cy;

    s.skids.push({ lx, lz, rx: rxW, rz: rzW, alpha: Math.min(0.65, 0.25 + slip * 0.05) });
    if (s.skids.length > 90) s.skids.shift();
  } else {
    s.driftCombo = Math.max(0, s.driftCombo - dt * 4);
  }

  if (nowDrifting !== s.drifting) {
    s.drifting = nowDrifting;
    s.events.push(nowDrifting ? "driftStart" : "driftEnd");
  }

  c.x += c.vx * dt;
  c.z += c.vz * dt;

  const rollTarget = grounded ? Math.max(-0.18, Math.min(0.18, -vR * 0.022 - c.steer * 0.05)) : 0;
  c.rollV += ((rollTarget - c.roll) * 65 - c.rollV * 8) * dt;
  c.roll += c.rollV * dt;

  const under = rampUnder(s, c);
  const gh = under ? rampHeight(under, c.z) : 0;
  if (!c.air) {
    if (c.ramp && !under) {
      if (c.z >= c.ramp.z + RAMP_LEN / 2 - 0.05) {
        c.air = true;
        c.vy = 8.4 + speedOf(c) * 0.06;
        s.jumps = 1;
        s.events.push("launch");
      } else {
        c.air = true;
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
      c.suspV -= Math.min(impact, 16) * 0.13;
      if (impact > 3) {
        s.events.push("land");
        s.shake = Math.max(s.shake, Math.min(0.35, impact * 0.02));
      }
    }
  }

  const pitchTarget = c.air ? Math.max(-0.7, Math.min(0.7, Math.atan2(c.vy, Math.max(6, c.vz)))) : c.ramp ? RAMP_ANGLE : 0;
  const k = c.air ? 22 : 70;
  c.pitchV += ((pitchTarget - c.pitch) * k - c.pitchV * 7) * dt;
  c.pitch += c.pitchV * dt;

  c.suspV += (-c.susp * 150 - c.suspV * 5.5) * dt;
  c.susp = Math.max(-0.2, Math.min(0.2, c.susp + c.suspV * dt));

  const lim = ROAD_HALF - CAR_W / 2;
  if (Math.abs(c.x) > lim) {
    const impactSpeed = Math.abs(c.vx);
    c.x = Math.sign(c.x) * lim;
    c.vx = -c.vx * 0.42;
    c.vz *= 0.91;
    c.yaw *= 0.45;
    c.rollV += Math.sign(c.x) * 2.5;
    if (impactSpeed > 2.5) {
      s.shake = Math.max(s.shake, Math.min(0.45, impactSpeed * 0.04));
      s.events.push("bump");
    }
  }

  while (s.nextRow < c.z + 160) spawnRow(s, rnd);

  for (const o of s.objs) {
    if (o.knocked) {
      o.kx = (o.kx ?? o.x) + (o.kvx ?? 0) * dt;
      o.ky = Math.max(0, (o.ky ?? 0) + (o.kvy ?? 0) * dt);
      o.kz = (o.kz ?? o.z) + (o.kvz ?? 0) * dt;
      o.kvy = (o.kvy ?? 0) - GRAVITY * dt;
      o.krot = (o.krot ?? 0) + 12 * dt;
      continue;
    }
    if (o.vz === undefined) continue;
    o.z += o.vz * dt;
    for (const p of s.objs) {
      if (p === o || p.hit || p.vz !== undefined || p.kind === "coin") continue;
      if (Math.abs(p.x - o.x) < 1 && Math.abs(p.z - o.z) < TRUCK_LEN / 2 + 2) p.hit = true;
    }
  }

  for (const o of s.objs) {
    if (o.hit || o.knocked) continue;
    const dx = Math.abs(o.x - c.x), dz = Math.abs(o.z - c.z);
    if (o.kind === "coin") {
      if (dx < 1.15 && dz < 1.2 && Math.abs(c.y - 0.5) < 1.4) {
        o.hit = true;
        s.coins++;
        s.events.push("coin");
        if (s.noCoin) crash(s);
      }
    } else if (o.kind === "cone") {
      if (dx < 1.15 && dz < 1.9 && c.y < 1.1) {
        o.knocked = true;
        o.kx = o.x; o.ky = 0.1; o.kz = o.z;
        const side = o.x >= c.x ? 1 : -1;
        o.kvx = side * (7 + Math.random() * 6) + c.vx * 0.5;
        o.kvy = 9 + Math.random() * 4;
        o.kvz = c.vz * 1.15;
        c.vz *= 0.94;
        s.shake = Math.max(s.shake, 0.22);
        s.events.push("bump");
      }
    } else if (o.kind !== "ramp") {
      const width = o.kind === "van" ? 1.85 : o.kind === "truck" ? 2.05 : 1.55;
      const length = o.kind === "truck" ? TRUCK_LEN / 2 + 1.0 : o.kind === "van" ? 3.4 : 2.0;
      const height = o.kind === "truck" ? TRUCK_H : o.kind === "van" ? 2.5 : o.kind === "crate" ? 1.6 : 1.1;
      if (dx < width && dz < length && c.y < height) crash(s);
    }
  }
  s.objs = s.objs.filter((o) => (o.kz ?? o.z) > c.z - 12);
  s.skids = s.skids.filter((sk) => sk.lz > c.z - 25);
}
