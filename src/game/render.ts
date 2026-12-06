
import { CAR_L, CAR_W, RAMP_H, RAMP_LEN, ROAD_HALF, TRUCK_LEN, type Obj, type State } from './engine';
import { carById, type CarSpec } from './cars';
import { EFFECT_CATALOG, SKIN_CATALOG, WHEEL_CATALOG } from './ranks';
import type { Scenery } from './match';

export const paletteNames = ['sky', 'skyLow', 'cloud', 'mountain', 'road', 'roadAlt', 'marking', 'curb', 'pavement', 'building', 'buildingLight', 'window', 'steel', 'steelLight', 'rubber', 'car', 'carLight', 'carDark', 'glass', 'lamp', 'tail', 'coin', 'coinEdge', 'orange', 'wood', 'woodLight', 'shadow'] as const;
export type Palette = Record<(typeof paletteNames)[number], string>;
type V = readonly [number, number, number];
type P = { x: number; y: number; d: number };
type Camera = { x: number; y: number; z: number; f: number; horizon: number; w: number; h: number };
type Face = { points: V[]; color: string };

export type CarVisuals = {
  skinId?: string;
  wheelId?: string;
  effectId?: string;
};

const NEAR = 0.25;
function project(cam: Camera, [x, y, z]: V): P | null {
  const d = z - cam.z;
  if (d < NEAR) return null;
  return { x: cam.w / 2 + (x - cam.x) * cam.f / d, y: cam.horizon + (cam.y - y) * cam.f / d, d };
}

function polygon(c: CanvasRenderingContext2D, cam: Camera, vertices: readonly V[], fill: string) {
  const clipped: V[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i] as V, b = vertices[(i + 1) % vertices.length] as V;
    const aIn = a[2] - cam.z >= NEAR, bIn = b[2] - cam.z >= NEAR;
    if (aIn) clipped.push(a);
    if (aIn !== bIn) {
      const t = (cam.z + NEAR - a[2]) / (b[2] - a[2]);
      clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, cam.z + NEAR]);
    }
  }
  if (clipped.length < 3) return;
  c.beginPath();
  let first = true;
  for (const v of clipped) {
    const p = project(cam, v);
    if (!p) continue;
    if (first) { c.moveTo(p.x, p.y); first = false; } else c.lineTo(p.x, p.y);
  }
  c.closePath(); c.fillStyle = fill; c.fill();
}

function faces(c: CanvasRenderingContext2D, cam: Camera, list: Face[]) {
  const depth = (f: Face) => f.points.reduce((n, v) => n + v[2], 0) / f.points.length;
  list.sort((a, b) => depth(b) - depth(a));
  list.forEach(f => polygon(c, cam, f.points, f.color));
}

function block(c: CanvasRenderingContext2D, cam: Camera, x: number, z: number, w: number, l: number, y: number, h: number, color: string, light: string, dark: string, yaw = 0) {
  const at = (a: number, b: number, d: number): V => [x + a * Math.cos(yaw) + d * Math.sin(yaw), b, z - a * Math.sin(yaw) + d * Math.cos(yaw)];
  const a = at(-w/2,y,-l/2), b = at(w/2,y,-l/2), d = at(-w/2,y,l/2), e = at(w/2,y,l/2);
  const A = at(-w/2,y+h,-l/2), B = at(w/2,y+h,-l/2), D = at(-w/2,y+h,l/2), E = at(w/2,y+h,l/2);
  faces(c, cam, [
    {points:[a,b,B,A],color:dark},{points:[b,e,E,B],color},
    {points:[d,a,A,D],color},{points:[e,d,D,E],color:dark},{points:[A,B,E,D],color:light},
  ]);
}

function drawCar(c: CanvasRenderingContext2D, cam: Camera, s: State, p: Palette, spec: CarSpec, menu: boolean, vis: CarVisuals = {}) {
  const car = s.car;
  const yaw = menu ? Math.sin(s.time * 0.55) * 0.42 - 0.35 : car.yaw;
  const y = car.y, pitch = menu ? 0 : car.pitch, susp = menu ? Math.sin(s.time * 2.2) * 0.012 : car.susp;
  const roll = menu ? 0 : car.roll;

  const skin = SKIN_CATALOG.find(sk => sk.id === vis.skinId);
  const wheelSpec = WHEEL_CATALOG.find(w => w.id === vis.wheelId);
  const effSpec = EFFECT_CATALOG.find(e => e.id === vis.effectId) ?? EFFECT_CATALOG[0]!;

  const BODY = skin?.body ?? spec.body;
  const LIGHT = skin?.light ?? spec.light;
  const DARK = skin?.dark ?? spec.dark;
  const STRIPE = skin?.stripe ?? spec.stripe;
  const RIM = wheelSpec?.rim ?? spec.rim;

  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);

  const at = (x: number, h: number, z: number, body = true): V => {
    const xRolled = body ? x * cr - (h - 0.4) * sr : x;
    const hh = body ? x * sr + (h - 0.4) * cr : (h - 0.4);
    const h2 = 0.4 + hh * cp + z * sp + (body ? susp : 0);
    const z2 = z * cp - hh * sp;
    return [car.x + xRolled * cy + z2 * sy, y + h2, car.z - xRolled * sy + z2 * cy];
  };
  const poly = (verts: [number, number, number][], color: string) => polygon(c, cam, verts.map((v) => at(...v)), color);
  const disc = (x: number, h: number, z: number, r: number, color: string, n = 16) => {
    const pts: [number, number, number][] = [];
    for (let i = 0; i < n; i++) { const a = i * Math.PI * 2 / n; pts.push([x + Math.cos(a) * r, h + Math.sin(a) * r, z]); }
    poly(pts, color);
  };
  const solid = (x: number, h: number, z: number, w: number, hgt: number, l: number, color: string, light = color, dark = color) => {
    const b = at(x, h, z);
    block(c, cam, b[0], b[2], w, l, b[1], hgt, color, light, dark, yaw);
  };

  const hw = (CAR_W / 2) * spec.wide, hl = (CAR_L / 2) * spec.long;
  const deck = 0.8, belt = 0.83, hood = spec.roof < 1.25 ? 0.58 : 0.65;
  const roofH = spec.roof, fb = spec.fastback;
  const rearBase = -1.12 - 0.35 * fb, roofRear = -0.66 - 0.5 * fb, roofFront = 0.2, frontBase = 0.95;
  const roofColor = spec.accent ?? LIGHT;
  const hoodColor = spec.id === 'ae86' && !skin?.body ? '#1c1c1f' : LIGHT;
  const nearSide = ((cam.x - car.x) * cy - (cam.z - car.z) * sy) > 0 ? 1 : -1;
  const farSide = -nearSide;

  const groundY = car.ramp && !menu ? car.y : 0.01;
  const sh = 1 / (1 + (menu ? 0 : Math.max(0, car.y - (car.ramp ? car.y : 0))) * 0.25);
  const sc = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  if (skin?.neon || effSpec.trail) {
    const glowColor = skin?.neon ?? effSpec.trail!;
    c.save();
    c.globalAlpha = 0.45;
    polygon(c, cam, sc.map(([a, b]): V => [car.x + a * 1.45 * sh * cy + b * 2.45 * sh * sy, groundY + 0.008, car.z - a * 1.45 * sh * sy + b * 2.45 * sh * cy]), glowColor);
    c.restore();
  }
  polygon(c, cam, sc.map(([a, b]): V => [car.x + a * 1.2 * sh * cy + b * 2.2 * sh * sy, groundY + 0.01, car.z - a * 1.2 * sh * sy + b * 2.2 * sh * cy]), p.shadow);

  const wheel = (sx: number, z: number, front: boolean) => {
    const r = 0.37 * (0.96 + spec.wide * 0.04), wdt = 0.27;
    const ang = yaw + (front ? car.steer * 0.48 : 0);
    const W = at(sx * (hw + 0.04), r, z, false);
    const lat: V = [Math.cos(ang), 0, -Math.sin(ang)], fw: V = [Math.sin(ang), 0, Math.cos(ang)];
    const spin = menu ? s.time * 1.5 : car.z / r;
    const N = 16;
    const pt = (side: number, rad: number, a: number): V => [W[0] + lat[0] * side + fw[0] * Math.cos(a) * rad, W[1] + Math.sin(a) * rad, W[2] + lat[2] * side + fw[2] * Math.cos(a) * rad];
    const ring = (side: number, rad: number): V[] => Array.from({ length: N }, (_, i) => pt(side, rad, spin + i * Math.PI * 2 / N));
    const near = ((cam.x - W[0]) * lat[0] + (cam.z - W[2]) * lat[2]) > 0 ? 1 : -1;
    polygon(c, cam, ring(-near * wdt / 2, r), '#101113');
    const tread: Face[] = [];
    for (let i = 0; i < N; i++) {
      const a0 = spin + i * Math.PI * 2 / N, a1 = spin + (i + 1) * Math.PI * 2 / N;
      tread.push({ points: [pt(-wdt / 2, r, a0), pt(wdt / 2, r, a0), pt(wdt / 2, r, a1), pt(-wdt / 2, r, a1)], color: i % 2 ? '#1d1e21' : '#2b2c30' });
    }
    faces(c, cam, tread);
    const s0 = near * wdt / 2;
    polygon(c, cam, ring(s0, r), '#17181b');
    polygon(c, cam, ring(s0 + near * 0.004, r * 0.74), RIM);
    polygon(c, cam, ring(s0 + near * 0.008, r * 0.56), '#26272b');
    polygon(c, cam, [pt(s0 + near * 0.012, r * 0.5, spin + 0.2), pt(s0 + near * 0.012, r * 0.5, spin + 0.6), pt(s0 + near * 0.012, r * 0.36, spin + 0.6), pt(s0 + near * 0.012, r * 0.36, spin + 0.2)], '#e11d48');
    for (let i = 0; i < 6; i++) {
      const a = spin + i * Math.PI / 3;
      polygon(c, cam, [pt(s0 + near * 0.016, 0.07, a), pt(s0 + near * 0.016, r * 0.7, a - 0.17), pt(s0 + near * 0.016, r * 0.7, a + 0.17)], wheelSpec?.spoke ?? RIM);
    }
    polygon(c, cam, Array.from({ length: 8 }, (_, i) => pt(s0 + near * 0.02, 0.07, i * Math.PI / 4)), '#2c2d31');
  };
  wheel(farSide, -hl * 0.64, false); wheel(farSide, hl * 0.64, true);

  const sections: [number, number, number][] = [[-hl, hw * 0.94, 0.66], [-hl * 0.7, hw, deck], [hl * 0.2, hw, belt], [hl, hw * 0.92, hood]];
  const shell: Face[] = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i], b = sections[i + 1];
    if (!a || !b) continue;
    shell.push({ points: [at(-a[1], a[2], a[0]), at(a[1], a[2], a[0]), at(b[1], b[2], b[0]), at(-b[1], b[2], b[0])], color: i === 2 ? hoodColor : LIGHT });
    for (const sign of [-1, 1]) shell.push({ points: [at(sign * a[1], 0.34, a[0]), at(sign * b[1], 0.34, b[0]), at(sign * b[1], b[2], b[0]), at(sign * a[1], a[2], a[0])], color: sign === farSide ? DARK : BODY });
  }
  shell.push({ points: [at(-hw * 0.94, 0.34, -hl), at(hw * 0.94, 0.34, -hl), at(hw * 0.94, 0.66, -hl), at(-hw * 0.94, 0.66, -hl)], color: BODY });
  shell.push({ points: [at(-hw * 0.92, 0.34, hl), at(hw * 0.92, 0.34, hl), at(hw * 0.92, hood, hl), at(-hw * 0.92, hood, hl)], color: DARK });
  faces(c, cam, shell);

  const flank = nearSide * (hw + 0.004);
  for (const wz of [-hl * 0.64, hl * 0.64]) {
    const arch: [number, number, number][] = [];
    for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; arch.push([flank, 0.38 + Math.sin(a) * 0.45, wz + Math.cos(a) * 0.5]); }
    poly(arch, '#0e0f11');
  }
  poly([[flank, 0.4, -0.18], [flank, belt - 0.04, -0.18], [flank, belt - 0.04, -0.14], [flank, 0.4, -0.14]], DARK);
  poly([[flank, 0.4, 0.62], [flank, belt - 0.04, 0.62], [flank, belt - 0.04, 0.66], [flank, 0.4, 0.66]], DARK);
  poly([[flank, 0.7, -0.1], [flank, 0.72, -0.1], [flank, 0.72, 0.1], [flank, 0.7, 0.1]], '#d9dde3');
  if (STRIPE) poly([[flank, 0.5, -hl * 0.9], [flank, 0.56, -hl * 0.9], [flank, 0.56, hl * 0.9], [flank, 0.5, hl * 0.9]], STRIPE);
  for (const sign of [-1, 1]) solid(sign * (hw - 0.02), 0.27, 0, 0.1, 0.12, hl * 1.55, DARK, BODY, DARK);

  const rw = hw * 0.86, rr = hw * 0.72;
  const glassFaces: Face[] = [
    { points: [at(-rw, belt, rearBase), at(rw, belt, rearBase), at(rr, roofH, roofRear), at(-rr, roofH, roofRear)], color: p.glass },
    { points: [at(-rr, roofH, roofRear), at(rr, roofH, roofRear), at(rr, roofH, roofFront), at(-rr, roofH, roofFront)], color: roofColor },
    { points: [at(-rr, roofH, roofFront), at(rr, roofH, roofFront), at(rw, belt, frontBase), at(-rw, belt, frontBase)], color: p.glass },
    ...[-1, 1].map((sign) => ({ points: [at(sign * rw, belt, rearBase + 0.02), at(sign * rr, roofH - 0.02, roofRear), at(sign * rr, roofH - 0.02, roofFront), at(sign * rw, belt, frontBase - 0.08)], color: sign === farSide ? '#101a24' : p.glass })),
  ];
  faces(c, cam, glassFaces);
  poly([[-rw * 0.7, belt + 0.05, rearBase + 0.02], [-rw * 0.2, belt + 0.05, rearBase + 0.02], [-rr * 0.05, roofH - 0.04, roofRear + 0.01], [-rr * 0.55, roofH - 0.04, roofRear + 0.01]], 'rgba(255,255,255,0.16)');
  poly([[-0.3, belt + 0.02, rearBase + 0.015], [0.3, belt + 0.02, rearBase + 0.015], [0.3, belt + 0.06, rearBase + 0.015], [-0.3, belt + 0.06, rearBase + 0.015]], p.tail);
  for (const sign of [-1, 1]) {
    poly([[sign * rw, belt, (rearBase + roofRear) / 2 - 0.22], [sign * rr, roofH, roofRear - 0.02], [sign * (rr - 0.07), roofH, roofRear - 0.02], [sign * (rw - 0.07), belt, (rearBase + roofRear) / 2 - 0.22]], DARK);
    const m = at(sign * (hw + 0.1), belt + 0.16, 0.42);
    block(c, cam, m[0], m[2], 0.2, 0.24, m[1] - 0.06, 0.13, BODY, LIGHT, DARK, yaw);
  }
  if (STRIPE) {
    const sw = 0.09;
    poly([[-sw, roofH + 0.003, roofRear], [sw, roofH + 0.003, roofRear], [sw, roofH + 0.003, roofFront], [-sw, roofH + 0.003, roofFront]], STRIPE);
    poly([[-sw, 0.661, -hl], [sw, 0.661, -hl], [sw, deck + 0.003, -hl * 0.7], [-sw, deck + 0.003, -hl * 0.7]], STRIPE);
    poly([[-sw, belt + 0.003, hl * 0.2], [sw, belt + 0.003, hl * 0.2], [sw, hood + 0.003, hl], [-sw, hood + 0.003, hl]], STRIPE);
  }

  if (spec.scoop) poly([[-0.28, belt + 0.005, 0.95], [0.28, belt + 0.005, 0.95], [0.22, hood + 0.01, hl - 0.2], [-0.22, hood + 0.01, hl - 0.2]], '#15161a');
  for (const sign of [-1, 1]) poly([[sign * 0.36, belt + 0.004, 0.93], [sign * 0.4, hood + 0.004, hl], [sign * 0.42, hood + 0.004, hl], [sign * 0.38, belt + 0.004, 0.93]], DARK);
  if (spec.popUps) for (const sign of [-1, 1]) solid(sign * hw * 0.62, hood, hl - 0.5, 0.42, 0.09, 0.3, '#15161a', LIGHT, '#15161a');

  if (spec.wing === 'gt' || spec.wing === 'big') {
    const hgt = spec.wing === 'big' ? 1.2 : 1.1;
    for (const sign of [-1, 1]) solid(sign * hw * 0.52, deck, -hl * 0.82, 0.07, hgt - deck, 0.1, DARK, LIGHT, DARK);
    solid(0, hgt, -hl * 0.84, hw * 2.1, 0.07, spec.wing === 'big' ? 0.46 : 0.34, '#17181b', spec.accent ?? LIGHT, '#0c0d0f');
    for (const sign of [-1, 1]) solid(sign * hw * 1.04, hgt - 0.05, -hl * 0.84, 0.05, 0.2, spec.wing === 'big' ? 0.5 : 0.38, BODY, LIGHT, DARK);
  } else if (spec.wing === 'duck') solid(0, deck - 0.02, -hl * 0.8, hw * 1.7, 0.1, 0.3, BODY, LIGHT, DARK);
  else if (spec.wing === 'small') solid(0, deck + 0.02, -hl * 0.84, hw * 1.8, 0.05, 0.26, '#17181b', LIGHT, '#0c0d0f');

  const rz = -hl - 0.012;
  poly([[-hw * 0.94, 0.31, rz], [hw * 0.94, 0.31, rz], [hw * 0.94, 0.4, rz], [-hw * 0.94, 0.4, rz]], '#15161a');
  for (let i = -3; i <= 3; i++) poly([[i * 0.2 - 0.012, 0.31, rz - 0.004], [i * 0.2 + 0.012, 0.31, rz - 0.004], [i * 0.2 + 0.012, 0.4, rz - 0.004], [i * 0.2 - 0.012, 0.4, rz - 0.004]], '#2d2e33');
  poly([[-hw * 0.9, 0.66, rz], [hw * 0.9, 0.66, rz], [hw * 0.9, 0.665, rz], [-hw * 0.9, 0.665, rz]], DARK);
  const lampY = 0.6;
  if (spec.lamps === 'round4') {
    for (const x of [-0.66, -0.38, 0.38, 0.66]) { disc(x * hw / 0.9, lampY, rz - 0.003, 0.115, '#b01818'); disc(x * hw / 0.9, lampY, rz - 0.006, 0.085, p.tail); disc(x * hw / 0.9 - 0.02, lampY + 0.02, rz - 0.009, 0.026, p.lamp, 8); }
  } else if (spec.lamps === 'bar') {
    for (const sign of [-1, 1]) {
      poly([[sign * 0.12, lampY - 0.09, rz - 0.003], [sign * hw * 0.92, lampY - 0.09, rz - 0.003], [sign * hw * 0.92, lampY + 0.09, rz - 0.003], [sign * 0.12, lampY + 0.09, rz - 0.003]], p.tail);
      poly([[sign * hw * 0.55, lampY - 0.03, rz - 0.006], [sign * hw * 0.88, lampY - 0.03, rz - 0.006], [sign * hw * 0.88, lampY + 0.03, rz - 0.006], [sign * hw * 0.55, lampY + 0.03, rz - 0.006]], '#ffd0c8');
    }
  } else if (spec.lamps === 'twin') {
    for (const sign of [-1, 1]) {
      poly([[sign * 0.18, lampY - 0.1, rz - 0.003], [sign * hw * 0.9, lampY - 0.1, rz - 0.003], [sign * hw * 0.9, lampY + 0.1, rz - 0.003], [sign * 0.18, lampY + 0.1, rz - 0.003]], '#b01818');
      disc(sign * (hw * 0.62), lampY, rz - 0.006, 0.1, p.tail); disc(sign * (hw * 0.3), lampY, rz - 0.006, 0.07, '#ff9a4a', 12);
    }
  } else {
    for (const sign of [-1, 1]) {
      poly([[sign * 0.08, lampY - 0.06, rz - 0.003], [sign * hw * 0.9, lampY - 0.06, rz - 0.003], [sign * hw * 0.9, lampY + 0.06, rz - 0.003], [sign * 0.08, lampY + 0.06, rz - 0.003]], p.tail);
      for (let i = 1; i < 4; i++) poly([[sign * (0.08 + i * 0.17), lampY - 0.06, rz - 0.006], [sign * (0.1 + i * 0.17), lampY - 0.06, rz - 0.006], [sign * (0.1 + i * 0.17), lampY + 0.06, rz - 0.006], [sign * (0.08 + i * 0.17), lampY + 0.06, rz - 0.006]], '#7a0f0f');
    }
  }

  poly([[-0.25, 0.4, rz - 0.01], [0.25, 0.4, rz - 0.01], [0.25, 0.53, rz - 0.01], [-0.25, 0.53, rz - 0.01]], p.lamp);
  const plate = project(cam, at(0, 0.465, rz - 0.015));
  if (plate) { c.fillStyle = '#1b1c20'; c.font = `bold ${Math.max(4, cam.f / plate.d * 0.092)}px sans-serif`; c.textAlign = 'center'; c.fillText('DETOURS', plate.x, plate.y + cam.f / plate.d * 0.03); }

  const pipes = spec.id === 'nsx' || spec.id === 'rx7' ? [-0.45, 0.45] : [-0.62, -0.44];
  for (const x of pipes) {
    const ex = project(cam, at(x, 0.27, rz - 0.04));
    if (ex) {
      const rad = Math.max(1.3, cam.f / ex.d * 0.07);
      c.fillStyle = '#d4d8de'; c.beginPath(); c.arc(ex.x, ex.y, rad, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#0b0b0d'; c.beginPath(); c.arc(ex.x, ex.y, rad * 0.62, 0, Math.PI * 2); c.fill();
      if (s.drifting || menu || effSpec.id !== 'none') {
        const pulse = 0.7 + 0.3 * Math.sin(s.time * 28 + x * 10);
        c.fillStyle = effSpec.flame;
        c.beginPath(); c.arc(ex.x, ex.y, rad * (s.drifting ? 1.45 : 0.95) * pulse, 0, Math.PI * 2); c.fill();
      }
    }
  }

  for (const sign of [-1, 1]) poly([[sign * hw * 0.42, 0.5, hl + 0.01], [sign * hw * 0.88, 0.5, hl + 0.01], [sign * hw * 0.88, 0.62, hl + 0.01], [sign * hw * 0.42, 0.62, hl + 0.01]], p.lamp);
  wheel(nearSide, -hl * 0.64, false); wheel(nearSide, hl * 0.64, true);

  if ((!menu && s.drifting) || (menu && effSpec.id !== 'none')) {
    for (const sx of [-0.82, 0.82]) {
      for (let k = 0; k < 4; k++) {
        const age = ((s.time * 4 + k * 0.25 + sx) % 1);
        const pt = project(cam, at(sx + (Math.random() - 0.5) * 0.25, 0.18 + age * 0.55, -hl * 0.68 - age * 1.4));
        if (pt) {
          c.save();
          c.globalAlpha = (1 - age) * 0.65;
          c.fillStyle = effSpec.smoke;
          c.beginPath();
          c.arc(pt.x, pt.y, Math.max(3, (cam.f / pt.d) * (0.18 + age * 0.32)), 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
      }
    }
  }
}

function obstacle(c: CanvasRenderingContext2D, cam: Camera, o: Obj, p: Palette, time: number) {
  if (o.kind === 'coin') {
    const q = project(cam, [o.x, 1.1 + Math.sin(time * 3 + o.z) * 0.1, o.z]); if (!q) return;
    const r = cam.f / q.d * 0.38, ratio = 0.65 + Math.sin(time * 2 + o.z) * 0.2;
    c.fillStyle = p.coin; c.strokeStyle = p.coinEdge; c.lineWidth = Math.max(1, r * 0.14);
    c.beginPath(); c.ellipse(q.x, q.y, r * ratio, r, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = p.coinEdge; c.textAlign = 'center'; c.font = `bold ${r * 1.2}px sans-serif`; c.fillText('$', q.x, q.y + r * 0.4); return;
  }
  if (o.kind === 'ramp') {
    const z0 = o.z - RAMP_LEN / 2, z1 = o.z + RAMP_LEN / 2, x0 = o.x - 1.5, x1 = o.x + 1.5;
    for (const sx of [x0, x1]) polygon(c, cam, [[sx, 0, z0], [sx, 0, z1], [sx, RAMP_H, z1]], p.steel);
    polygon(c, cam, [[x0, 0, z1], [x1, 0, z1], [x1, RAMP_H, z1], [x0, RAMP_H, z1]], p.rubber);
    polygon(c, cam, [[x0, 0.0, z0], [x1, 0.0, z0], [x1, RAMP_H, z1], [x0, RAMP_H, z1]], p.steelLight);
    for (let i = 0; i < 5; i++) {
      const a = z0 + (i + 0.2) * RAMP_LEN / 5, b = z0 + (i + 0.55) * RAMP_LEN / 5, ha = (a - z0) / RAMP_LEN * RAMP_H, hb = (b - z0) / RAMP_LEN * RAMP_H;
      polygon(c, cam, [[x0 + 0.1, ha + 0.01, a], [x1 - 0.1, ha + 0.01, a], [x1 - 0.1, hb + 0.01, b], [x0 + 0.1, hb + 0.01, b]], i % 2 ? p.rubber : p.coin);
    }
    polygon(c, cam, [[x0, RAMP_H, z1 - 0.12], [x1, RAMP_H, z1 - 0.12], [x1, RAMP_H + 0.03, z1], [x0, RAMP_H + 0.03, z1]], p.coin);
  } else if (o.kind === 'truck') {
    const red = '#c8231f', redLight = '#e8463f', redDark = '#8e1411', z = o.z, L = TRUCK_LEN;
    block(c, cam, o.x, z + L * 0.18, 2.2, L * 0.64, 0.55, 2.35, red, redLight, redDark);
    block(c, cam, o.x, z + L * 0.18, 2.26, L * 0.64, 0.55, 0.12, redDark, redDark, redDark);
    for (let i = 0; i < 4; i++) block(c, cam, o.x, z - L * 0.16 + 0.02 + i * 0.9, 2.24, 0.04, 0.7, 2.0, redDark, redDark, redDark);
    block(c, cam, o.x, z - L * 0.37, 2.2, L * 0.26, 0.5, 1.75, red, redLight, redDark);
    polygon(c, cam, [[o.x - 0.95, 2.0, z - L * 0.5], [o.x + 0.95, 2.0, z - L * 0.5], [o.x + 0.95, 1.25, z - L * 0.5], [o.x - 0.95, 1.25, z - L * 0.5]], p.glass);
    block(c, cam, o.x, z - L * 0.5 - 0.1, 2.3, 0.25, 0.35, 0.28, p.steelLight, p.steelLight, p.steel);
    for (const dx of [-0.85, 0.85]) {
      block(c, cam, o.x + dx, z - L * 0.5 - 0.05, 0.38, 0.06, 0.7, 0.24, p.lamp, p.lamp, p.lamp);
      block(c, cam, o.x + dx * 1.28, z - L * 0.37, 0.32, 1.0, 0.02, 0.95, p.rubber, p.rubber, p.rubber);
      block(c, cam, o.x + dx * 1.28, z + L * 0.3, 0.32, 1.0, 0.02, 0.95, p.rubber, p.rubber, p.rubber);
    }
  } else if (o.kind === 'cone') {
    const cx = o.knocked ? (o.kx ?? o.x) : o.x;
    const cy = o.knocked ? (o.ky ?? 0) : 0;
    const cz = o.knocked ? (o.kz ?? o.z) : o.z;
    block(c, cam, cx, cz, 0.8, 0.8, cy, 0.1, p.rubber, p.rubber, p.rubber, o.krot ?? 0);
    for (const dx of [-1, 1]) polygon(c, cam, [[cx + dx * 0.32, cy + 0.1, cz - 0.32], [cx + dx * 0.32, cy + 0.1, cz + 0.32], [cx, cy + 1.1, cz]], p.orange);
    polygon(c, cam, [[cx - 0.32, cy + 0.1, cz - 0.32], [cx + 0.32, cy + 0.1, cz - 0.32], [cx, cy + 1.1, cz]], p.orange);
    polygon(c, cam, [[cx - 0.21, cy + 0.45, cz - 0.21], [cx + 0.21, cy + 0.45, cz - 0.21], [cx + 0.14, cy + 0.65, cz - 0.14], [cx - 0.14, cy + 0.65, cz - 0.14]], p.lamp);
  } else if (o.kind === 'crate') {
    block(c, cam, o.x, o.z, 1.5, 1.5, 0, 1.6, p.wood, p.woodLight, p.wood);
    for (let i = 0; i < 4; i++) block(c, cam, o.x, o.z - 0.76, 1.5, 0.02, 0.1 + i * 0.39, 0.05, p.woodLight, p.woodLight, p.woodLight);
  } else if (o.kind === 'van') {
    block(c, cam, o.x, o.z, 2, 4.6, 0.3, 2.2, p.buildingLight, p.lamp, p.building);
    for (const dx of [-0.72, 0.72]) {
      block(c, cam, o.x + dx, o.z - 2.33, 0.2, 0.02, 0.5, 0.4, p.tail, p.tail, p.tail);
      for (const dz of [-1.45, 1.45]) block(c, cam, o.x + dx * 1.35, o.z + dz, 0.25, 0.65, 0.03, 0.55, p.rubber, p.rubber, p.rubber);
    }
    block(c, cam, o.x, o.z + 1.6, 1.8, 1.1, 1.4, 0.7, p.glass, p.glass, p.glass);
  } else {
    for (const dx of [-1, 1]) block(c, cam, o.x + dx, o.z, 0.12, 0.65, 0, 1.2, p.steel, p.steelLight, p.steel);
    block(c, cam, o.x, o.z, 2.8, 0.25, 0.45, 0.65, p.orange, p.orange, p.orange);
  }
}

export function draw(
  c: CanvasRenderingContext2D,
  s: State,
  w: number,
  h: number,
  p: Palette,
  menu = false,
  carId = 'skyline',
  lift = 0,
  ghosts: Ghost[] = [],
  visuals: CarVisuals = {}
) {
  const spec = carById(carId);
  const shakeX = s.shake > 0 ? (Math.random() - 0.5) * s.shake * 0.35 : 0;
  const shakeY = s.shake > 0 ? (Math.random() - 0.5) * s.shake * 0.28 : 0;

  const camOrbitX = menu ? Math.sin(s.time * 0.45) * 1.4 : 0;
  const cam: Camera = {
    x: (menu ? camOrbitX : s.car.x * 0.55) + shakeX,
    y: (menu ? (w > h ? 2.15 : 2.8) : 3.7) + s.car.y * 0.3 + shakeY,
    z: s.car.z - (menu ? 6.4 : 9.4),
    f: Math.min(h * 0.96, w * 1.12),
    horizon: h * ((menu && w > h ? 0.30 : w > h ? 0.35 : 0.38) - lift),
    w,
    h,
  };

  const sky = c.createLinearGradient(0, 0, 0, cam.horizon + 100);
  sky.addColorStop(0, p.sky); sky.addColorStop(1, p.skyLow);
  c.fillStyle = sky; c.fillRect(0, 0, w, h);

  c.fillStyle = p.cloud; c.globalAlpha = 0.5;
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.ellipse(w * (0.1 + i * 0.23), h * (0.16 + (i % 2) * 0.07), w * 0.08, h * 0.017, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;

  c.fillStyle = p.mountain; c.beginPath(); c.moveTo(0, cam.horizon + 20);
  for (let i = 0; i <= 12; i++) c.lineTo(i * w / 12, cam.horizon - 20 - Math.sin(i * 1.7) * 17);
  c.lineTo(w, cam.horizon + 20); c.lineTo(0, cam.horizon + 20); c.fill();

  c.fillStyle = p.pavement; c.fillRect(0, cam.horizon + 19, w, h - cam.horizon);
  c.fillStyle = p.road; c.fillRect(w * 0.2, cam.horizon + 19, w * 0.6, h - cam.horizon);

  const start = Math.floor(cam.z / 8) * 8;
  for (let z = start + 248; z >= start; z -= 8) {
    const end = z + 8, alt = Math.floor(z / 8) % 2 === 0;
    polygon(c, cam, [[-60, 0, z], [60, 0, z], [60, 0, end], [-60, 0, end]], p.pavement);
    polygon(c, cam, [[-ROAD_HALF - 0.3, 0.01, z], [ROAD_HALF + 0.3, 0.01, z], [ROAD_HALF + 0.3, 0.01, end], [-ROAD_HALF - 0.3, 0.01, end]], p.curb);
    polygon(c, cam, [[-ROAD_HALF, 0.02, z], [ROAD_HALF, 0.02, z], [ROAD_HALF, 0.02, end], [-ROAD_HALF, 0.02, end]], alt ? p.road : p.roadAlt);
    for (const x of [-ROAD_HALF + 0.25, ROAD_HALF - 0.25]) polygon(c, cam, [[x - 0.04, 0.03, z], [x + 0.04, 0.03, z], [x + 0.04, 0.03, end], [x - 0.04, 0.03, end]], p.marking);
    if (alt) for (const x of [-2.5, 2.5]) polygon(c, cam, [[x - 0.065, 0.03, z], [x + 0.065, 0.03, z], [x + 0.065, 0.03, z + 4.5], [x - 0.065, 0.03, z + 4.5]], p.marking);
  }

  if (!menu && s.skids.length > 1) {
    for (let i = 1; i < s.skids.length; i++) {
      const a = s.skids[i - 1]!, b = s.skids[i]!;
      if (Math.abs(b.lz - a.lz) > 4) continue;
      c.save();
      c.globalAlpha = b.alpha * 0.65;
      polygon(c, cam, [[a.lx - 0.11, 0.035, a.lz], [a.lx + 0.11, 0.035, a.lz], [b.lx + 0.11, 0.035, b.lz], [b.lx - 0.11, 0.035, b.lz]], p.rubber);
      polygon(c, cam, [[a.rx - 0.11, 0.035, a.rz], [a.rx + 0.11, 0.035, a.rz], [b.rx + 0.11, 0.035, b.rz], [b.rx - 0.11, 0.035, b.rz]], p.rubber);
      c.restore();
    }
  }

  type Item = { z: number; draw: () => void }; const items: Item[] = [];
  for (let z = Math.floor(s.car.z / 24) * 24 + 216; z > s.car.z - 12; z -= 24) {
    for (const side of [-1, 1]) {
      const idx = Math.abs(Math.floor(z / 24)), x = side * (13 + (idx % 3) * 2), height = 6 + (idx * 7 % 5) * 3;
      items.push({
        z, draw: () => {
          block(c, cam, x, z, 6, 10, 0, height, idx % 2 ? p.building : p.buildingLight, p.buildingLight, p.building);
          for (let row = 0; row < Math.min(6, Math.floor(height / 2)); row++) for (let col = 0; col < 3; col++) block(c, cam, x - 2 + col * 1.7, z - 5.015, 0.8, 0.02, 1.2 + row * 2.2, 1.1, p.window, p.window, p.window);
          block(c, cam, side * 8.4, z, 0.12, 0.12, 0, 5, p.steel, p.steelLight, p.steel);
          block(c, cam, side * 7.6, z, 1.7, 0.15, 4.9, 0.12, p.steel, p.steelLight, p.steel);
          block(c, cam, side * 6.9, z, 0.65, 0.4, 4.82, 0.1, p.lamp, p.lamp, p.lamp);
        }
      });
    }
  }

  if (menu) {
    const demo: Obj[] = [{ kind: 'van', x: -5, z: 48, hit: false }, { kind: 'crate', x: 5, z: 28, hit: false }, { kind: 'cone', x: 5, z: 48, hit: false }, { kind: 'coin', x: 0, z: 38, hit: false }];
    demo.forEach(o => items.push({ z: o.z, draw: () => obstacle(c, cam, o, p, s.time) }));
  } else {
    s.objs.filter(o => !o.hit && (o.kz ?? o.z) + (o.kind === 'truck' ? TRUCK_LEN / 2 + 1 : 3) > cam.z + 1)
      .forEach(o => items.push({ z: o.kz ?? o.z, draw: () => obstacle(c, cam, o, p, s.time) }));
  }

  ghosts.forEach(g => items.push({ z: g.z, draw: () => ghostItem(c, cam, s, p, g) }));
  items.push({ z: s.car.z, draw: () => drawCar(c, cam, s, p, spec, menu, visuals) });
  items.sort((a, b) => b.z - a.z);
  items.forEach(item => item.draw());
}

export type Ghost = {
  name: string; carId: string; x: number; y: number; z: number; yaw: number; pitch: number; alive: boolean;
  skin?: string; wheel?: string; effect?: string;
};

export function ghostItem(c: CanvasRenderingContext2D, cam: Camera, s: State, p: Palette, g: Ghost) {
  const fake = { ...s, car: { ...s.car, x: g.x, y: g.y, z: g.z, yaw: g.yaw, pitch: g.pitch, steer: 0, roll: 0, susp: 0, ramp: null, air: g.y > 0.05 } } as State;
  c.save();
  if (!g.alive) c.globalAlpha = 0.35;
  drawCar(c, cam, fake, p, carById(g.carId), false, { skinId: g.skin, wheelId: g.wheel, effectId: g.effect });
  c.restore();
  const q = project(cam, [g.x, g.y + 2.1, g.z]);
  if (q && q.d < 90) {
    const size = Math.max(10, Math.min(18, cam.f / q.d * 0.3));
    c.font = `bold ${size}px sans-serif`; c.textAlign = 'center';
    c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.6)'; c.strokeText(g.name, q.x, q.y);
    c.fillStyle = g.alive ? '#ffd83a' : '#c0c4cc'; c.fillText(g.name, q.x, q.y);
  }
}

const SCENERY: Record<Exclude<Scenery, 'day'>, Partial<Palette>> = {
  sunset: { sky: '#e9784b', skyLow: '#ffc68c', cloud: '#ffd7ad', mountain: '#8b5a6f', road: '#3b3035', roadAlt: '#3e3338', pavement: '#7d5f5f', curb: '#a58a86', building: '#9c6a5b', buildingLight: '#cb917a', window: '#6a4a52', marking: '#f3e0c8' },
  night: { sky: '#0b1230', skyLow: '#27325f', cloud: '#3a4470', mountain: '#161c3a', road: '#1a1c25', roadAlt: '#1c1e28', pavement: '#2b2d3a', curb: '#3b3e4f', building: '#2a2f4b', buildingLight: '#363c5e', window: '#ffd36b', marking: '#cfd3df', lamp: '#fff2b0' },
  snow: { sky: '#bcd2e6', skyLow: '#eef4fa', cloud: '#ffffff', mountain: '#e0eaf3', road: '#5a5f67', roadAlt: '#5e636b', pavement: '#f0f4f8', curb: '#cdd6e0', building: '#9fb0c2', buildingLight: '#c6d3e0', window: '#4a5b70', marking: '#f4f6f8' },
};
export function sceneryPalette(base: Palette, id: Scenery): Palette {
  return id === 'day' ? base : { ...base, ...SCENERY[id] };
}
