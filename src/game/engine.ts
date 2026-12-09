import { OFF as OFF_CHEATS, type Cheats } from "./cheats";
// Pure game rules and car physics: no React, no DOM.
// World: x = lateral (m), z = forward (m), y = up (m).
export const ROAD_HALF = 7.5;
export const LANES = [-5, 0, 5] as const;
export const CAR_W = 1.8;
export const CAR_L = 3.6;
// Feel constants
export const START_SPEED = 18;
export const MAX_SPEED = 42;
export const SPEED_GAIN = 0.25; // ganho legado para chamadas antigas sem pedal
export const THROTTLE_GAIN = 5.2; // aceleração ao segurar o pedal no HUD
export const ENGINE = 14; // how fast forward speed reaches target
export const GRIP = 9; // lateral velocity decay, normal
export const DRIFT_GRIP = 1.2; // lateral velocity decay while drifting
export const TURN = 2.4; // yaw rate rad/s at full lock
export const DRIFT_TURN = 1.5; // yaw multiplier while drifting
export const STEER_RATE = 6; // how fast the wheel turns
export const MAX_YAW = 1.1;
export const GRAVITY = 24;
export const DRIFT_MIN_SLIP = 2.5;
export const COIN_SPACING = 10;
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

// Vehicle dynamics (single-track "bicycle" model, arcade tuned)
export const AXLE = 1.25; // distance from the center to each axle (m)
export const WHEEL_X = 0.95; // lateral wheel offset
export const WHEEL_Z = 1.15; // rear axle offset from the car center
export const MAX_STEER = 0.52; // front wheel angle at full lock (rad)
export const GRIP_AXLE = 15; // max lateral acceleration per axle (m/s^2) on asphalt
export const SLIDE_GRIP = 0.5; // rear grip multiplier while the handbrake is held
export const CORNER_STIFF = 70; // lateral force per rad of slip
export const YAW_INERTIA = 1.7;
export const MAX_DAMAGE = 100;

export type PowerType = "lift" | "boost" | "oil" | "magnet";
export type Kind = "barrier" | "coin" | "ramp" | "van" | "cone" | "crate" | "truck" | "power" | "oil";
export type Obj = { kind: Kind; x: number; z: number; hit: boolean; vz?: number; power?: PowerType; id?: string; born?: number };
export type Car = {
  x: number; z: number; y: number; vx: number; vz: number; vy: number; yaw: number; yawRate: number; steer: number;
  air: boolean; ramp: Obj | null;
  /** nose-up positive (rad) */
  pitch: number; pitchV: number;
  /** body offset over the wheels (m, negative = compressed) */
  susp: number; suspV: number;
};
export type Ev = "coin" | "crash" | "jump" | "launch" | "land" | "driftStart" | "driftEnd" | "bump" | "smash";
/** pedaços voando depois de uma batida (cones, caixas) */
export type Debris = { kind: "cone" | "plank"; x: number; y: number; z: number; vx: number; vy: number; vz: number; rot: number; spin: number; age: number };
/** marcas de pneu e fumaça saindo das rodas de trás */
export type Mark = { ax: number; az: number; bx: number; bz: number; t: number; k: number };
export type Puff = { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number };
export type CarStats = { maxSpeed: number; turn: number; drift: number };
export const DEFAULT_STATS: CarStats = { maxSpeed: MAX_SPEED, turn: 1, drift: 1 };
export type Rules = { jump: boolean; drift: boolean; /** 0 = espaçamento normal; >0 = fixo (partidas online iguais para todos) */ spacing: number };
export const DEFAULT_RULES: Rules = { jump: true, drift: true, spacing: 0 };
export type State = {
  car: Car; target: number; coins: number; driftPts: number; driftCombo: number;
  objs: Obj[]; nextRow: number; over: boolean; time: number; jumps: number; noCoin: boolean;
  stats: CarStats; events: Ev[]; drifting: boolean; rules: Rules;
  damage: number; shake: number; oilTimer: number; powerInventory: Record<PowerType, number>; powerTimers: Record<"lift" | "boost" | "magnet", number>; liftAmt: number; boostAmt: number; oilPulse: number; nextPowerZ: number; cheats: Cheats; debris: Debris[]; marks: Mark[]; smoke: Puff[]; lastL: [number, number] | null; lastR: [number, number] | null;
};
export type Input = { steer: number; drift: boolean; accelerate?: boolean; brake?: boolean };

export function initial(noCoin = false, stats: CarStats = DEFAULT_STATS, rules: Rules = DEFAULT_RULES): State {
  return {
    car: {
      x: 0, z: 0, y: 0, vx: 0, vz: START_SPEED, vy: 0, yaw: 0, yawRate: 0, steer: 0,
      air: false, ramp: null, pitch: 0, pitchV: 0, susp: 0, suspV: 0,
    },
    target: START_SPEED, coins: 0, driftPts: 0, driftCombo: 0, objs: [], nextRow: 48, over: false, time: 0, jumps: 0, noCoin,
    stats, events: [], drifting: false, rules,
    damage: 0, shake: 0, oilTimer: 0, powerInventory: { lift: 0, boost: 0, oil: 0, magnet: 0 }, powerTimers: { lift: 0, boost: 0, magnet: 0 }, liftAmt: 0, boostAmt: 0, oilPulse: 0, nextPowerZ: 260, cheats: { ...OFF_CHEATS }, debris: [], marks: [], smoke: [], lastL: null, lastR: null,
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
  if (z >= s.nextPowerZ) { s.nextPowerZ = z + 420 + rnd() * 320; const types: PowerType[] = ["lift", "boost", "oil", "magnet"]; s.objs.push({ kind: "power", power: types[Math.floor(rnd() * types.length)]!, x: LANES[free]!, z: z + 4, hit: false }); }
  LANES.forEach((x, i) => {
    if (i === free) {
      for (let k = 0; k < 6; k++) s.objs.push({ kind: "coin", x, z: z + k * COIN_SPACING, hit: false });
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

export function activatePower(s: State, type: PowerType): boolean {
  if (s.over || s.powerInventory[type] <= 0) return false;
  s.powerInventory[type]--;
  if (type === "lift") { s.powerTimers.lift = 7; s.car.y = 0.01; s.car.vy = 0; s.car.air = false; s.car.ramp = null; }
  if (type === "boost") { s.powerTimers.boost = 3; s.target = Math.max(s.target, 66); s.damage = 0; }
  if (type === "magnet") s.powerTimers.magnet = 8;
  if (type === "oil") {
    s.oilPulse = 0.7; s.objs.push({ kind: "oil", power: "oil", id: `oil-${s.time.toFixed(3)}-${s.car.z.toFixed(2)}`, x: s.car.x, z: s.car.z - 3.4, hit: false, born: s.time });
  }
  return true;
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
  const wasLifted = s.powerTimers.lift > 0;
  const wasBoosted = s.powerTimers.boost > 0;
  for (const key of Object.keys(s.powerTimers) as (keyof State["powerTimers"])[]) s.powerTimers[key] = Math.max(0, s.powerTimers[key] - dt);
  s.liftAmt += ((s.powerTimers.lift > 0 ? 1 : 0) - s.liftAmt) * Math.min(1, dt * (s.powerTimers.lift > 0 ? 5 : 3.2));
  s.boostAmt += ((s.powerTimers.boost > 0 ? 1 : 0) - s.boostAmt) * Math.min(1, dt * (s.powerTimers.boost > 0 ? 9 : 3));
  s.oilPulse = Math.max(0, s.oilPulse - dt);
  void wasLifted;
  if (s.cheats.infinitePower && Object.values(s.powerInventory).every((n) => n <= 0)) s.powerInventory[s.cheats.infinitePower] = 1;
  if (wasBoosted && s.powerTimers.boost === 0) s.target = Math.min(s.target, s.stats.maxSpeed);
  const boosted = s.powerTimers.boost > 0;
  s.oilTimer = Math.max(0, s.oilTimer - dt);
  const maxSpeed = boosted ? Math.max(s.stats.maxSpeed, 66) : s.stats.maxSpeed;
  const throttle = input.accelerate ?? true;
  const legacyThrottle = input.accelerate === undefined;
  const braking = input.brake ?? false;
  if (boosted) s.target = maxSpeed;
  else if (throttle && !braking) s.target = Math.min(maxSpeed, s.target + (legacyThrottle ? SPEED_GAIN : THROTTLE_GAIN) * dt);
  else if (braking) s.target = Math.max(0, s.target - 34 * dt);
  else s.target = Math.max(10, s.target - 3.2 * dt);
  c.steer += (input.steer - c.steer) * (1 - Math.exp(-STEER_RATE * dt));

  const wantDrift = input.drift && s.rules.drift;
  const grounded = !c.air;
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); // forward
  const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw); // right
  let vF = c.vx * fx + c.vz * fz;
  let vR = c.vx * rx + c.vz * rz;
  let classic = false; // drift clássico recompõe a velocidade com o eixo de ANTES de girar (é isso que faz o carro escorregar)
  if (grounded) {
    // engine pulls toward the target speed
    vF += (s.target - vF) * (1 - Math.exp(-(braking ? 22 : ENGINE) * dt / 4));
    if (!wantDrift) {
      // dirigir normal: o jeito arcade clássico (respondeu bem, é o que o jogo sempre teve)
      vR *= Math.exp(-(s.oilTimer > 0 ? 0.16 : GRIP) * dt);
      const turn = TURN * s.stats.turn * Math.min(1, vF / 8);
      const before = c.yaw;
      c.yaw += c.steer * turn * dt;
      c.yaw *= Math.exp(-0.6 * dt); // self-centering
      c.yaw = Math.max(-MAX_YAW, Math.min(MAX_YAW, c.yaw));
      c.yawRate = (c.yaw - before) / dt; // o drift começa continuando esse giro
    } else {
      // drift CLÁSSICO (o da versão antiga): o pneu solta (pouca aderência lateral), o carro gira mais
      // e escorrega de lado até o ângulo máximo; ao soltar o drift ele volta a aderir sozinho.
      classic = true;
      vR *= Math.exp(-(s.oilTimer > 0 ? 0.12 : DRIFT_GRIP / s.stats.drift) * dt);
      const turn = TURN * s.stats.turn * Math.min(1, vF / 8) * DRIFT_TURN;
      const before = c.yaw;
      c.yaw += c.steer * turn * dt;
      c.yaw = Math.max(-MAX_YAW, Math.min(MAX_YAW, c.yaw));
      c.yawRate = (c.yaw - before) / dt;
    }
  } else {
    c.yaw += c.yawRate * dt;
    c.yawRate *= Math.exp(-1.2 * dt);
  }
  {
    const nfx = classic ? fx : Math.sin(c.yaw), nfz = classic ? fz : Math.cos(c.yaw);
    const nrx = classic ? rx : Math.cos(c.yaw), nrz = classic ? rz : -Math.sin(c.yaw);
    c.vx = nfx * vF + nrx * vR;
    c.vz = Math.max(4, nfz * vF + nrz * vR);
  }

  // drift scoring + events
  const slip = Math.abs(vR);
  const nowDrifting = grounded && wantDrift && slip > DRIFT_MIN_SLIP;
  const sliding = grounded && slip > DRIFT_MIN_SLIP * 0.8;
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

  const fly = s.cheats.fly;
  if (fly) { c.y += (7 - c.y) * Math.min(1, dt * 2.5); c.vy = 0; c.air = false; c.ramp = null; }
  const noLift = s.powerTimers.lift <= 0 && !fly;
  // A suspensão alta deixa o carro passar por cima dos obstáculos por sete segundos (as rodas ficam no chão).
  if (s.powerTimers.lift > 0) { c.y = 0.01; c.vy = 0; c.air = false; c.ramp = null; }
  // vertical: ramp surface, flight and landing
  const under = rampUnder(s, c);
  const gh = under ? rampHeight(under, c.z) : 0;
  if (noLift && !c.air) {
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
  } else if (noLift) {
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
    const side = Math.sign(c.x);
    c.x = side * lim;
    const into = c.vx * side; // speed pushing into the wall
    if (into > 0) {
      c.vx = -c.vx * 0.2;
      c.yawRate -= side * Math.min(1.2, into * 0.08);
      if (into > 5) { s.shake = Math.max(s.shake, Math.min(0.8, into * 0.05)); s.damage += into * 1.2; s.events.push("bump"); }
    }
    c.vz *= Math.exp(-0.5 * dt); // grinding along the wall
    c.yaw *= Math.exp(-3 * dt);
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
    if (o.kind === "power") {
      if (dx < 1.25 && dz < 1.4 && Object.values(s.powerInventory).every((n) => n <= 0)) { o.hit = true; const type = o.power ?? "boost"; s.powerInventory[type] = 1; s.events.push("coin"); }
      continue;
    }
    if (o.kind === "oil") {
      if (dx < 1.8 && dz < 2.2) { const side = Math.sign(c.x - o.x || (c.vx >= 0 ? 1 : -1)); c.vx += side * 4.5; c.yawRate += side * 1.05; c.vz *= 0.97; s.oilTimer = 2.2; o.hit = true; }
      continue;
    }
    if (o.kind === "coin") {
      const magnet = s.powerTimers.magnet > 0 || s.cheats.magnet;
      if (magnet && dz < 15) o.x += (c.x - o.x) * Math.min(1, dt * 5);
      if ((dx < (magnet ? 4.5 : 1.05)) && dz < (magnet ? 2.2 : 1.1) && (Math.abs(c.y - 0.5) < 5 || fly)) {
        o.hit = true; s.coins += s.cheats.coinMul; s.events.push("coin");
        if (s.noCoin) crash(s);
      }
      continue;
    }
    if (o.kind === "ramp") continue;
    if (s.powerTimers.lift > 0 || s.powerTimers.boost > 0 || s.cheats.god || fly) continue;
    const width = o.kind === "cone" ? 1.1 : o.kind === "van" ? 1.9 : o.kind === "truck" ? 2.1 : 1.6;
    const length = o.kind === "truck" ? TRUCK_LEN / 2 + 1.1 : o.kind === "van" ? 3.5 : 2.1;
    const height = o.kind === "truck" ? TRUCK_H : o.kind === "van" ? 2.5 : o.kind === "crate" ? 1.6 : 1.1;
    if (!(dx < width && dz < length && c.y < height)) continue;
    const relSpeed = c.vz - (o.vz ?? 0);
    if (o.kind === "cone" || o.kind === "crate") {
      // soft objects: knocked away, they fly, the car loses speed and takes some damage
      o.hit = true;
      const side = c.x >= o.x ? -1 : 1;
      const parts = o.kind === "cone" ? 1 : 5;
      for (let i = 0; i < parts; i++) {
        s.debris.push({ kind: o.kind === "cone" ? "cone" : "plank", x: o.x + (rnd() - 0.5), y: 0.3, z: o.z, vx: -side * (2 + rnd() * 5) + c.vx * 0.3, vy: 3 + rnd() * 5, vz: c.vz * (0.9 + rnd() * 0.5), rot: rnd() * 6, spin: (rnd() - 0.5) * 18, age: 0 });
      }
      const loss = o.kind === "cone" ? 0.97 : 0.9;
      c.vz *= loss;
      s.target = Math.max(START_SPEED, s.target * (o.kind === "cone" ? 0.985 : 0.94));
      s.damage += o.kind === "cone" ? 3 : 18;
      s.shake = Math.max(s.shake, o.kind === "cone" ? 0.25 : 0.55);
      s.events.push(o.kind === "cone" ? "bump" : "smash");
      continue;
    }
    // solid objects (van, truck, barrier): head-on = crash, a glancing hit shoves the car away
    const ox = width - dx;
    const headOn = ox > 0.9 || relSpeed > 30; // more than half the car engaged = head-on
    if (headOn) { crash(s); continue; }
    const side = c.x >= o.x ? 1 : -1;
    c.x += side * ox;
    c.vx = side * Math.max(3, Math.abs(c.vx) * 0.5 + 2);
    c.yawRate += side * 1.3;
    c.vz *= 0.9;
    s.target = Math.max(START_SPEED, s.target * 0.96);
    s.damage += 24;
    s.shake = Math.max(s.shake, 0.8);
    s.events.push("bump");
  }
  if (s.damage >= MAX_DAMAGE && s.powerTimers.boost <= 0 && !s.cheats.god) crash(s);

  // wreckage flying and bouncing
  for (const d of s.debris) {
    d.age += dt;
    d.vy -= GRAVITY * dt;
    d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
    d.rot += d.spin * dt;
    if (d.y < 0.05) { d.y = 0.05; d.vy = Math.abs(d.vy) * 0.35; d.vx *= 0.7; d.vz *= 0.85; d.spin *= 0.7; }
  }
  s.debris = s.debris.filter((d) => d.age < 2.5 && d.z > c.z - 8);
  s.shake = Math.max(0, s.shake - dt * 2.2);
  s.damage = Math.max(0, s.damage - dt * 1.5); // slowly "recovers" so scrapes are not instantly fatal

  // rear-wheel skid marks + tire smoke follow the real path of the rear wheels
  {
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    const wheelAt = (lx: number): [number, number] => [c.x + lx * cy - WHEEL_Z * sy, c.z - lx * sy - WHEEL_Z * cy];
    const L = wheelAt(-WHEEL_X), R = wheelAt(WHEEL_X);
    if (sliding && !c.air) {
      const k = Math.min(1, slip / 7);
      if (s.lastL) s.marks.push({ ax: s.lastL[0], az: s.lastL[1], bx: L[0], bz: L[1], t: s.time, k });
      if (s.lastR) s.marks.push({ ax: s.lastR[0], az: s.lastR[1], bx: R[0], bz: R[1], t: s.time, k });
      s.lastL = L; s.lastR = R;
      for (const w of [L, R]) {
        if (rnd() < dt * 38) s.smoke.push({ x: w[0], y: 0.15, z: w[1], vx: (rnd() - 0.5) * 1.5 - c.vx * 0.08, vy: 0.8 + rnd() * 1.2, vz: -c.vz * 0.18 + (rnd() - 0.5), age: 0, life: 0.7 + rnd() * 0.6, size: 0.5 + rnd() * 0.5 });
      }
    } else { s.lastL = null; s.lastR = null; }
    if (s.marks.length > 600) s.marks.splice(0, s.marks.length - 600);
    for (const p of s.smoke) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += dt * 1.6; }
    s.smoke = s.smoke.filter((p) => p.age < p.life);
  }
  s.objs = s.objs.filter((o) => o.z > c.z - 10);
  if (s.marks.length && (s.marks[0] as Mark).az < c.z - 40) s.marks = s.marks.filter((m) => m.az > c.z - 40);
}
