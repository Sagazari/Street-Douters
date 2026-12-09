
import { initial, CAR_L, CAR_W, RAMP_H, RAMP_LEN, ROAD_HALF, TRUCK_LEN, type Obj, type State } from './engine';
import { carById, type CarSpec } from './cars';
import { effectById, skinById, wheelsById, type Look } from './cosmetics';
import type { Scenery } from './match';

export const paletteNames = ['sky', 'skyLow', 'cloud', 'mountain', 'road', 'roadAlt', 'marking', 'curb', 'pavement', 'building', 'buildingLight', 'window', 'steel', 'steelLight', 'rubber', 'car', 'carLight', 'carDark', 'glass', 'lamp', 'tail', 'coin', 'coinEdge', 'orange', 'wood', 'woodLight', 'shadow'] as const;
export type Palette = Record<(typeof paletteNames)[number], string>;
type V = readonly [number, number, number];
type P = { x: number; y: number; d: number };
type Camera = { x: number; y: number; z: number; f: number; horizon: number; w: number; h: number };
type Face = { points: V[]; color: string };

const NEAR = 0.25;
function project(cam: Camera, [x, y, z]: V): P | null {
  const d = z - cam.z;
  if (d < NEAR) return null;
  return { x: cam.w / 2 + (x - cam.x) * cam.f / d, y: cam.horizon + (cam.y - y) * cam.f / d, d };
}
/** Draws a polygon, clipping it against the near plane so geometry that straddles the camera
 *  (road segments right under the car, close buildings) is cut instead of dropped. */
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
  // Painter's algorithm: surfaces distantes primeiro e carroceria próxima por último.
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
/** Aplica pele e rodas por cima do carro base. */
function applyLook(base: CarSpec, look: Look, time: number): CarSpec {
  const out: CarSpec = { ...base };
  const sk = skinById(look.skin), wh = wheelsById(look.wheels);
  if (sk) {
    out.body = sk.body; out.light = sk.light; out.dark = sk.dark;
    if (sk.accent) out.accent = sk.accent; else delete out.accent;
    if (sk.stripe) out.stripe = sk.stripe; else delete out.stripe;
  }
  if (wh) out.rim = wh.hub === 'rainbow' ? `hsl(${Math.floor(time * 140) % 360},90%,62%)` : wh.rim;
  return out;
}
const withAlpha = (hex: string, a: number) => hex.length === 7 ? hex + Math.round(a * 255).toString(16).padStart(2, '0') : hex;

/** Quanto a carroceria sobe com o poder de suspensão (as rodas continuam no chão). */
const LIFT_H = 1.15;
const POWER_COLORS: Record<string, string> = { lift: '#b56cff', boost: '#ff6a32', oil: '#e5b93d', magnet: '#39c9ff' };
/** Ícone do poder no mapa: pequeno, do tamanho de uma moeda, desenhado com traços (não cresce de longe). */
function powerBadge(c: CanvasRenderingContext2D, type: string, x: number, y: number, r: number) {
  const color = POWER_COLORS[type] ?? '#ffffff';
  c.save(); c.translate(x, y);
  c.fillStyle = '#10131a'; c.strokeStyle = color; c.lineWidth = Math.max(1, r * 0.2);
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); c.stroke();
  if (r >= 3.5) {
    c.strokeStyle = color; c.fillStyle = color; c.lineWidth = Math.max(1, r * 0.16); c.lineCap = 'round'; c.lineJoin = 'round';
    const u = r * 0.5;
    c.beginPath();
    if (type === 'lift') { c.moveTo(0, -u); c.lineTo(u * 0.9, 0); c.moveTo(0, -u); c.lineTo(-u * 0.9, 0); c.moveTo(0, -u); c.lineTo(0, u); c.moveTo(-u * 0.8, u); c.lineTo(u * 0.8, u); c.stroke(); }
    else if (type === 'boost') { c.moveTo(u * 0.25, -u * 1.05); c.lineTo(-u * 0.7, u * 0.15); c.lineTo(-u * 0.05, u * 0.15); c.lineTo(-u * 0.25, u * 1.05); c.lineTo(u * 0.7, -u * 0.2); c.lineTo(u * 0.05, -u * 0.2); c.closePath(); c.fill(); }
    else if (type === 'oil') { c.moveTo(0, -u * 1.05); c.bezierCurveTo(u * 0.9, -u * 0.1, u * 0.8, u * 0.95, 0, u * 0.95); c.bezierCurveTo(-u * 0.8, u * 0.95, -u * 0.9, -u * 0.1, 0, -u * 1.05); c.fill(); }
    else { c.arc(0, -u * 0.1, u * 0.75, Math.PI, 0); c.lineTo(u * 0.75, u * 0.9); c.moveTo(-u * 0.75, -u * 0.1); c.lineTo(-u * 0.75, u * 0.9); c.stroke(); c.fillStyle = '#ff4d4d'; c.fillRect(-u * 0.95, u * 0.55, u * 0.4, u * 0.45); c.fillStyle = '#e8eef6'; c.fillRect(u * 0.55, u * 0.55, u * 0.4, u * 0.45); }
  }
  c.restore();
}

function drawCar(c: CanvasRenderingContext2D, cam: Camera, s: State, p: Palette, baseSpec: CarSpec, menu: boolean, look: Look) {
  const spec = applyLook(baseSpec, look, s.time), fxe = effectById(look.effect);
  const car = s.car, yaw = menu ? (car.yaw || -0.28) : car.yaw;
  const y = car.y, pitch = menu ? 0 : car.pitch, susp = menu ? 0 : car.susp + (s.liftAmt || 0) * LIFT_H;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // local car space (x right, h up, z nose) -> world, with pitch around the middle of the car and body suspension
  const at = (x: number, h: number, z: number, body = true): V => {
    const hh = h - 0.4;
    const h2 = 0.4 + hh * cp + z * sp + (body ? susp : 0);
    const z2 = z * cp - hh * sp;
    return [car.x + x * cy + z2 * sy, y + h2, car.z - x * sy + z2 * cy];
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
  const { body: BODY, light: LIGHT, dark: DARK } = spec;
  const hw = (CAR_W / 2) * spec.wide, hl = (CAR_L / 2) * spec.long;
  const deck = 0.8, belt = 0.83, hood = spec.roof < 1.25 ? 0.58 : 0.65;
  const roofH = spec.roof, fb = spec.fastback;
  const rearBase = -1.12 - 0.35 * fb, roofRear = -0.66 - 0.5 * fb, roofFront = 0.2, frontBase = 0.95;
  const roofColor = spec.accent ?? LIGHT;
  const hoodColor = spec.id === 'ae86' ? '#1c1c1f' : LIGHT;
  const nearSide = ((cam.x - car.x) * cy - (cam.z - car.z) * sy) > 0 ? 1 : -1;
  const farSide = -nearSide;
  // o carro agora pode ser visto de qualquer ângulo (vitrine giratória): detalhes só do lado que a câmera enxerga
  const seeRear = ((cam.x - car.x) * sy + (cam.z - car.z) * cy) < 0;
  const seeFront = !seeRear;

  // ground shadow (anchored to the ground / ramp, shrinks while airborne)
  const groundY = car.ramp && !menu ? car.y : 0.01;
  const sh = 1 / (1 + (menu ? 0 : Math.max(0, car.y - (car.ramp ? car.y : 0))) * 0.25);
  const sc = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  polygon(c, cam, sc.map(([a, b]): V => [car.x + a * 1.2 * sh * cy + b * 2.2 * sh * sy, groundY + 0.01, car.z - a * 1.2 * sh * sy + b * 2.2 * sh * cy]), p.shadow);

  // ---- efeito: neon embaixo do carro
  if (fxe?.fx === 'neon') {
    const pulse = 0.75 + Math.sin(s.time * 6) * 0.15;
    for (const [grow, alpha] of [[1.9, 0.12], [1.5, 0.2], [1.2, 0.34]] as const) {
      polygon(c, cam, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): V => [car.x + (a as number) * hw * grow * cy + (b as number) * hl * grow * 1.05 * sy, groundY + 0.02, car.z - (a as number) * hw * grow * sy + (b as number) * hl * grow * 1.05 * cy]), withAlpha(fxe.color, alpha * pulse + 0.05));
    }
  }
  // ---- wheels (real cylinders: round sidewall, treaded rim, spinning spokes)
  const wheel = (sx: number, z: number, front: boolean) => {
    const r = 0.37 * (0.96 + spec.wide * 0.04), wdt = 0.27;
    const ang = yaw + (front ? car.steer * 0.45 : 0);
    const W = at(sx * (hw + 0.04), r, z, false);
    const lat: V = [Math.cos(ang), 0, -Math.sin(ang)], fw: V = [Math.sin(ang), 0, Math.cos(ang)];
    const spin = menu ? 0 : car.z / r;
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
    polygon(c, cam, ring(s0 + near * 0.004, r * 0.74), spec.rim);
    polygon(c, cam, ring(s0 + near * 0.008, r * 0.56), '#26272b');
    polygon(c, cam, [pt(s0 + near * 0.012, r * 0.5, spin + 0.2), pt(s0 + near * 0.012, r * 0.5, spin + 0.6), pt(s0 + near * 0.012, r * 0.36, spin + 0.6), pt(s0 + near * 0.012, r * 0.36, spin + 0.2)], '#c92a2a');
    for (let i = 0; i < 6; i++) {
      const a = spin + i * Math.PI / 3;
      polygon(c, cam, [pt(s0 + near * 0.016, 0.07, a), pt(s0 + near * 0.016, r * 0.7, a - 0.17), pt(s0 + near * 0.016, r * 0.7, a + 0.17)], spec.rim);
    }
    polygon(c, cam, Array.from({ length: 8 }, (_, i) => pt(s0 + near * 0.02, 0.07, i * Math.PI / 4)), '#2c2d31');
  };
  const strut = (sx: number, z: number) => {
    const la = menu ? 0 : (s.liftAmt || 0);
    if (la < 0.02) return;
    const W = at(sx * (hw - 0.02), 0.4, z, false), H = la * LIFT_H + 0.3;
    block(c, cam, W[0], W[2], 0.17, 0.17, W[1], H, '#8f959e', '#c4c9d1', '#555a63', yaw);
    block(c, cam, W[0], W[2], 0.1, 0.1, W[1] + 0.08, H * 0.7, '#2b2e34', '#3a3e46', '#1b1d21', yaw);
  };
  wheel(farSide, -hl * 0.64, false); wheel(farSide, hl * 0.64, true);
  strut(farSide, -hl * 0.64); strut(farSide, hl * 0.64);

  // ---- body shell
  const sections: [number, number, number][] = [[-hl, hw * 0.94, 0.66], [-hl * 0.7, hw, deck], [hl * 0.2, hw, belt], [hl, hw * 0.92, hood]];
  const shell: Face[] = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i], b = sections[i + 1];
    if (!a || !b) continue;
    shell.push({ points: [at(-a[1], a[2], a[0]), at(a[1], a[2], a[0]), at(b[1], b[2], b[0]), at(-b[1], b[2], b[0])], color: i === 2 ? hoodColor : LIGHT });
    for (const sign of [-1, 1]) if (sign !== farSide) shell.push({ points: [at(sign * a[1], 0.34, a[0]), at(sign * b[1], 0.34, b[0]), at(sign * b[1], b[2], b[0]), at(sign * a[1], a[2], a[0])], color: BODY });
  }
  shell.push({ points: [at(-hw * 0.94, 0.34, -hl), at(hw * 0.94, 0.34, -hl), at(hw * 0.94, 0.66, -hl), at(-hw * 0.94, 0.66, -hl)], color: BODY });
  shell.push({ points: [at(-hw * 0.92, 0.34, hl), at(hw * 0.92, 0.34, hl), at(hw * 0.92, hood, hl), at(-hw * 0.92, hood, hl)], color: DARK });
  faces(c, cam, shell);

  // wheel arches + door lines on the camera-side flank
  const flank = nearSide * (hw + 0.004);
  for (const wz of [-hl * 0.64, hl * 0.64]) {
    const arch: [number, number, number][] = [];
    for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; arch.push([flank, 0.38 + Math.sin(a) * 0.45, wz + Math.cos(a) * 0.5]); }
    poly(arch, '#0e0f11');
  }
  poly([[flank, 0.4, -0.18], [flank, belt - 0.04, -0.18], [flank, belt - 0.04, -0.14], [flank, 0.4, -0.14]], DARK);
  poly([[flank, 0.4, 0.62], [flank, belt - 0.04, 0.62], [flank, belt - 0.04, 0.66], [flank, 0.4, 0.66]], DARK);
  poly([[flank, 0.7, -0.1], [flank, 0.72, -0.1], [flank, 0.72, 0.1], [flank, 0.7, 0.1]], '#d9dde3');
  if (spec.stripe) poly([[flank, 0.5, -hl * 0.9], [flank, 0.56, -hl * 0.9], [flank, 0.56, hl * 0.9], [flank, 0.5, hl * 0.9]], spec.stripe);
  // side skirts + aggressive lower lip
  for (const sign of [-1, 1]) solid(sign * (hw - 0.02), 0.27, 0, 0.1, 0.12, hl * 1.55, fxe?.fx === 'neon' ? fxe.color : DARK, BODY, DARK);

  // ---- cabin
  const rw = hw * 0.86, rr = hw * 0.72;
  const glassFaces: Face[] = [
    { points: [at(-rw, belt, rearBase), at(rw, belt, rearBase), at(rr, roofH, roofRear), at(-rr, roofH, roofRear)], color: p.glass },
    { points: [at(-rr, roofH, roofRear), at(rr, roofH, roofRear), at(rr, roofH, roofFront), at(-rr, roofH, roofFront)], color: roofColor },
    { points: [at(-rr, roofH, roofFront), at(rr, roofH, roofFront), at(rw, belt, frontBase), at(-rw, belt, frontBase)], color: p.glass },
    ...[-1, 1].filter((sign) => sign !== farSide).map((sign) => ({ points: [at(sign * rw, belt, rearBase + 0.02), at(sign * rr, roofH - 0.02, roofRear), at(sign * rr, roofH - 0.02, roofFront), at(sign * rw, belt, frontBase - 0.08)], color: p.glass })),
  ];
  faces(c, cam, glassFaces);
  // window glare + pillars + third brake light
  if (seeRear) {
    poly([[-rw * 0.7, belt + 0.05, rearBase + 0.02], [-rw * 0.2, belt + 0.05, rearBase + 0.02], [-rr * 0.05, roofH - 0.04, roofRear + 0.01], [-rr * 0.55, roofH - 0.04, roofRear + 0.01]], 'rgba(255,255,255,0.16)');
    poly([[-0.3, belt + 0.02, rearBase + 0.015], [0.3, belt + 0.02, rearBase + 0.015], [0.3, belt + 0.06, rearBase + 0.015], [-0.3, belt + 0.06, rearBase + 0.015]], p.tail);
  } else {
    poly([[-rw * 0.2, belt + 0.05, frontBase - 0.02], [rw * 0.55, belt + 0.05, frontBase - 0.02], [rr * 0.5, roofH - 0.04, roofFront - 0.01], [-rr * 0.1, roofH - 0.04, roofFront - 0.01]], 'rgba(255,255,255,0.14)');
  }
  for (const sign of [-1, 1]) {
    poly([[sign * rw, belt, (rearBase + roofRear) / 2 - 0.22], [sign * rr, roofH, roofRear - 0.02], [sign * (rr - 0.07), roofH, roofRear - 0.02], [sign * (rw - 0.07), belt, (rearBase + roofRear) / 2 - 0.22]], DARK);
    const m = at(sign * (hw + 0.1), belt + 0.16, 0.42);
    block(c, cam, m[0], m[2], 0.2, 0.24, m[1] - 0.06, 0.13, BODY, LIGHT, DARK, yaw);
  }
  if (spec.stripe) {
    const sw = 0.09;
    poly([[-sw, roofH + 0.003, roofRear], [sw, roofH + 0.003, roofRear], [sw, roofH + 0.003, roofFront], [-sw, roofH + 0.003, roofFront]], spec.stripe);
    poly([[-sw, 0.661, -hl], [sw, 0.661, -hl], [sw, deck + 0.003, -hl * 0.7], [-sw, deck + 0.003, -hl * 0.7]], spec.stripe);
    poly([[-sw, belt + 0.003, hl * 0.2], [sw, belt + 0.003, hl * 0.2], [sw, hood + 0.003, hl], [-sw, hood + 0.003, hl]], spec.stripe);
  }

  // ---- hood details
  if (spec.scoop) poly([[-0.28, belt + 0.005, 0.95], [0.28, belt + 0.005, 0.95], [0.22, hood + 0.01, hl - 0.2], [-0.22, hood + 0.01, hl - 0.2]], '#15161a');
  for (const sign of [-1, 1]) poly([[sign * 0.36, belt + 0.004, 0.93], [sign * 0.4, hood + 0.004, hl], [sign * 0.42, hood + 0.004, hl], [sign * 0.38, belt + 0.004, 0.93]], DARK);
  if (spec.popUps) for (const sign of [-1, 1]) solid(sign * hw * 0.62, hood, hl - 0.5, 0.42, 0.09, 0.3, '#15161a', LIGHT, '#15161a');

  // ---- wings and spoilers
  if (spec.wing === 'gt' || spec.wing === 'big') {
    const hgt = spec.wing === 'big' ? 1.2 : 1.1;
    for (const sign of [-1, 1]) solid(sign * hw * 0.52, deck, -hl * 0.82, 0.07, hgt - deck, 0.1, DARK, LIGHT, DARK);
    solid(0, hgt, -hl * 0.84, hw * 2.1, 0.07, spec.wing === 'big' ? 0.46 : 0.34, '#17181b', spec.accent ?? LIGHT, '#0c0d0f');
    for (const sign of [-1, 1]) solid(sign * hw * 1.04, hgt - 0.05, -hl * 0.84, 0.05, 0.2, spec.wing === 'big' ? 0.5 : 0.38, BODY, LIGHT, DARK);
  } else if (spec.wing === 'duck') solid(0, deck - 0.02, -hl * 0.8, hw * 1.7, 0.1, 0.3, BODY, LIGHT, DARK);
  else if (spec.wing === 'small') solid(0, deck + 0.02, -hl * 0.84, hw * 1.8, 0.05, 0.26, '#17181b', LIGHT, '#0c0d0f');

  // ---- rear face: bumper, diffuser, lamps, plate, exhaust
  const rz = -hl - 0.012;
  if (seeRear) {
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
  // number plate
  poly([[-0.25, 0.4, rz - 0.01], [0.25, 0.4, rz - 0.01], [0.25, 0.53, rz - 0.01], [-0.25, 0.53, rz - 0.01]], p.lamp);
  const plate = project(cam, at(0, 0.465, rz - 0.015));
  if (plate) { c.fillStyle = '#1b1c20'; c.font = `bold ${Math.max(4, cam.f / plate.d * 0.092)}px sans-serif`; c.textAlign = 'center'; c.fillText('DETOURS', plate.x, plate.y + cam.f / plate.d * 0.03); }
  // exhaust tips with glow
  for (const x of spec.id === 'nsx' || spec.id === 'rx7' ? [-0.45, 0.45] : [-0.62, -0.44]) {
    const ex = project(cam, at(x, 0.27, rz - 0.04));
    if (ex) { const rad = Math.max(1.3, cam.f / ex.d * 0.07); c.fillStyle = '#d4d8de'; c.beginPath(); c.arc(ex.x, ex.y, rad, 0, Math.PI * 2); c.fill(); c.fillStyle = '#0b0b0d'; c.beginPath(); c.arc(ex.x, ex.y, rad * 0.62, 0, Math.PI * 2); c.fill(); }
  }
  }
  // chamas no escapamento
  if (fxe?.fx === 'flames') {
    const flick = 0.55 + 0.45 * Math.abs(Math.sin(s.time * 41)) + 0.25 * Math.abs(Math.sin(s.time * 67));
    const len = flick * (s.drifting ? 1.9 : 1.1) * (car.air ? 1.4 : 1);
    for (const x of spec.id === 'nsx' || spec.id === 'rx7' ? [-0.45, 0.45] : [-0.62, -0.44]) {
      poly([[x - 0.1, 0.27, rz - 0.04], [x + 0.1, 0.27, rz - 0.04], [x + 0.02, 0.3, rz - 0.04 - len], [x - 0.02, 0.24, rz - 0.04 - len * 0.9]], withAlpha(fxe.color, 0.9));
      poly([[x - 0.05, 0.27, rz - 0.05], [x + 0.05, 0.27, rz - 0.05], [x, 0.27, rz - 0.05 - len * 0.55]], fxe.color2 ?? '#ffe14a');
    }
  }
  // ---- nitro: chamas pulsando no ritmo do corte de giro (limitador), diamantes de choque, faíscas e brilho do turbo
  const bo = menu ? 0 : (s.boostAmt || 0);
  if (bo > 0.03) {
    const cut = Math.floor(s.time * 12) % 2 === 0 ? 1 : 0.5;
    const flick = 0.75 + 0.25 * Math.sin(s.time * 93) + 0.18 * Math.sin(s.time * 57);
    const len = (0.9 + 2.6 * flick * cut) * bo;
    for (const x of spec.id === 'nsx' || spec.id === 'rx7' ? [-0.45, 0.45] : [-0.62, -0.44]) {
      poly([[x - 0.24, 0.27, rz - 0.04], [x + 0.24, 0.27, rz - 0.04], [x + 0.05, 0.33, rz - 0.04 - len * 1.15], [x - 0.05, 0.21, rz - 0.04 - len * 1.05]], 'rgba(70,150,255,0.5)');
      poly([[x - 0.15, 0.27, rz - 0.05], [x + 0.15, 0.27, rz - 0.05], [x + 0.03, 0.3, rz - 0.05 - len * 0.85], [x - 0.03, 0.24, rz - 0.05 - len * 0.8]], 'rgba(255,138,31,0.92)');
      poly([[x - 0.08, 0.27, rz - 0.06], [x + 0.08, 0.27, rz - 0.06], [x, 0.27, rz - 0.06 - len * 0.5]], '#fff3b0');
      for (const k of [0.38, 0.7]) { const dz = rz - 0.06 - len * k; poly([[x - 0.045, 0.27, dz], [x, 0.3, dz - 0.07], [x + 0.045, 0.27, dz], [x, 0.24, dz + 0.07]], 'rgba(255,255,255,0.85)'); }
    }
    if (cut === 1) for (let i = 0; i < 6; i++) {
      const a = Math.sin(s.time * 31 + i * 7.1), b = Math.sin(s.time * 47 + i * 3.3), zz = rz - 0.4 - i * 0.22 * bo;
      poly([[a * 0.5 - 0.02, 0.28 + b * 0.18, zz], [a * 0.5 + 0.02, 0.28 + b * 0.18, zz], [a * 0.5, 0.31 + b * 0.18, zz - 0.06]], '#ffd27a');
    }
    const glow = project(cam, at(0, 0.32, rz - 0.9));
    if (glow) {
      const gr = cam.f / glow.d * 2.2 * bo, g = c.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, gr);
      g.addColorStop(0, 'rgba(120,190,255,0.38)'); g.addColorStop(1, 'rgba(120,190,255,0)');
      c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.beginPath(); c.arc(glow.x, glow.y, gr, 0, Math.PI * 2); c.fill(); c.restore();
    }
  }
  // ---- óleo: mancha que se abre atrás do carro e gotas caindo do para-choque
  const op = menu ? 0 : (s.oilPulse || 0);
  if (op > 0) {
    const k = 1 - op / 0.7, fade = 1 - k * 0.45;
    const blob: [number, number, number][] = Array.from({ length: 14 }, (_, i) => { const a = i / 14 * Math.PI * 2, rr = 1 + 0.2 * Math.sin(a * 3 + 1.3); return [Math.cos(a) * (0.35 + k * 1.1) * rr, 0.03, rz - 0.9 - k * 1.3 + Math.sin(a) * (0.3 + k * 0.7) * rr] as [number, number, number]; });
    poly(blob, `rgba(8,10,15,${0.88 * fade})`);
    for (let j = 0; j < 8; j++) {
      const dq = project(cam, at((j - 3.5) * 0.13 * (1 + k), Math.max(0.04, 0.5 - 1.1 * k * k + 0.18 * Math.sin(k * Math.PI) * (j % 3)), rz - 0.2 - k * (0.9 + j * 0.1)));
      if (dq) { const rr = Math.max(1, cam.f / dq.d * 0.045); c.fillStyle = '#0b0d12'; c.beginPath(); c.ellipse(dq.x, dq.y, rr * 0.8, rr * 1.2, 0, 0, Math.PI * 2); c.fill(); }
    }
  }
  // ---- frente: grade, faróis, entrada de ar, placa e setas (visível na vitrine giratória)
  if (seeFront) {
    const fz = hl + 0.012;
    poly([[-hw * 0.52, 0.4, fz], [hw * 0.52, 0.4, fz], [hw * 0.52, 0.55, fz], [-hw * 0.52, 0.55, fz]], '#0b0c0f');
    for (let i = -4; i <= 4; i++) poly([[i * 0.11 - 0.008, 0.4, fz + 0.004], [i * 0.11 + 0.008, 0.4, fz + 0.004], [i * 0.11 + 0.008, 0.55, fz + 0.004], [i * 0.11 - 0.008, 0.55, fz + 0.004]], '#2b2d33');
    poly([[-hw * 0.82, 0.3, fz], [hw * 0.82, 0.3, fz], [hw * 0.82, 0.39, fz], [-hw * 0.82, 0.39, fz]], '#08090b');
    for (let i = -5; i <= 5; i++) poly([[i * 0.14 - 0.01, 0.3, fz + 0.004], [i * 0.14 + 0.01, 0.3, fz + 0.004], [i * 0.14 + 0.01, 0.39, fz + 0.004], [i * 0.14 - 0.01, 0.39, fz + 0.004]], '#23252b');
    poly([[-hw * 0.9, 0.27, fz + 0.02], [hw * 0.9, 0.27, fz + 0.02], [hw * 0.9, 0.31, fz + 0.02], [-hw * 0.9, 0.31, fz + 0.02]], '#121317');
    for (const sign of [-1, 1]) {
      const cx = sign * hw * 0.68;
      if (spec.popUps) {
        poly([[cx - 0.26, 0.56, fz], [cx + 0.26, 0.56, fz], [cx + 0.26, hood, fz], [cx - 0.26, hood, fz]], DARK);
        poly([[cx - 0.22, 0.6, fz + 0.004], [cx + 0.22, 0.6, fz + 0.004], [cx + 0.22, 0.61, fz + 0.004], [cx - 0.22, 0.61, fz + 0.004]], '#050506');
      } else if (spec.lamps === 'round4') {
        disc(cx, 0.6, fz, 0.16, '#d9dde3', 14); disc(cx, 0.6, fz + 0.004, 0.115, p.lamp, 14); disc(cx - 0.03, 0.63, fz + 0.008, 0.035, '#ffffff', 8);
      } else if (spec.lamps === 'bar') {
        poly([[cx - 0.3, 0.55, fz], [cx + 0.3, 0.57, fz], [cx + 0.3, 0.64, fz], [cx - 0.3, 0.62, fz]], '#d9dde3');
        poly([[cx - 0.27, 0.57, fz + 0.004], [cx + 0.27, 0.58, fz + 0.004], [cx + 0.27, 0.61, fz + 0.004], [cx - 0.27, 0.6, fz + 0.004]], p.lamp);
      } else if (spec.lamps === 'twin') {
        disc(cx - 0.12, 0.6, fz, 0.1, p.lamp, 12); disc(cx + 0.14, 0.6, fz, 0.1, p.lamp, 12);
        poly([[cx - 0.3, 0.49, fz], [cx + 0.3, 0.49, fz], [cx + 0.3, 0.7, fz], [cx - 0.3, 0.7, fz]], 'rgba(255,255,255,0.12)');
      } else {
        poly([[cx - 0.32, 0.56, fz], [cx + 0.32, 0.55, fz], [cx + 0.32, 0.64, fz], [cx - 0.32, 0.62, fz]], p.lamp);
      }
      poly([[sign * hw * 0.9 - 0.07, 0.46, fz], [sign * hw * 0.9 + 0.07, 0.46, fz], [sign * hw * 0.9 + 0.07, 0.52, fz], [sign * hw * 0.9 - 0.07, 0.52, fz]], '#ffb020');
      disc(sign * hw * 0.62, 0.34, fz + 0.01, 0.045, '#fff2b0', 8);
    }
    poly([[-0.22, 0.31, fz + 0.03], [0.22, 0.31, fz + 0.03], [0.22, 0.41, fz + 0.03], [-0.22, 0.41, fz + 0.03]], '#e8eaee');
    poly([[-0.2, 0.33, fz + 0.034], [0.2, 0.33, fz + 0.034], [0.2, 0.39, fz + 0.034], [-0.2, 0.39, fz + 0.034]], '#2a2c33');
  }
  strut(nearSide, -hl * 0.64); strut(nearSide, hl * 0.64);
  wheel(nearSide, -hl * 0.64, false); wheel(nearSide, hl * 0.64, true);
}
function obstacle(c: CanvasRenderingContext2D,cam:Camera,o:Obj,p:Palette,time:number) {
  if(o.kind==='coin') {
    const q=project(cam,[o.x,1.1+Math.sin(time*3+o.z)*0.1,o.z]);if(!q)return;
    const r=cam.f/q.d*0.68,ratio=0.72+Math.sin(time*2+o.z)*0.16;
    c.fillStyle=p.coin;c.strokeStyle=p.coinEdge;c.lineWidth=Math.max(1,r*0.14);
    c.beginPath();c.ellipse(q.x,q.y,r*ratio,r,0,0,Math.PI*2);c.fill();c.stroke();
    c.fillStyle=p.coinEdge;c.textAlign='center';c.font=`bold ${r*1.2}px sans-serif`;c.fillText('$',q.x,q.y+r*0.4);return;
  }
  if(o.kind==='power') {
    const q=project(cam,[o.x,1.2+Math.sin(time*4+o.z)*0.1,o.z]);if(!q)return;
    const r=cam.f/q.d*0.58;if(r<1.2)return;
    powerBadge(c,o.power??'boost',q.x,q.y,r);return;
  }
  if(o.kind==='oil') {
    const age=o.born===undefined?9:time-o.born,k=Math.min(1,age/0.75),e=1-Math.pow(1-k,3),sz=0.25+0.75*e;
    const blob=(rx:number,rz:number,wob:number,ox=0,oz=0,y=0.025):V[]=>Array.from({length:16},(_,i)=>{const a=i/16*Math.PI*2,rr=1+wob*(0.5*Math.sin(a*3+o.z)+0.35*Math.sin(a*5+1.7)+0.15*Math.sin(a*2));return [o.x+ox+Math.cos(a)*rx*sz*rr,y,o.z+oz+Math.sin(a)*rz*sz*rr] as V;});
    polygon(c,cam,blob(1.7,2.15,0.18),'rgba(10,13,19,0.92)');
    polygon(c,cam,blob(1.25,1.6,0.22,-0.1,0.1,0.035),'rgba(70,86,112,0.35)');
    const sheen=0.5+0.5*Math.sin(time*2.2+o.z);
    polygon(c,cam,blob(0.8,1.1,0.25,0.2,-0.15,0.04),`rgba(${Math.round(110+80*sheen)},${Math.round(150+60*(1-sheen))},255,0.2)`);
    if(k<1){ // gotas caindo do carro até a poça
      const t2=Math.min(1,k/0.55);
      for(let j=0;j<7;j++){
        const ph=j/7,sx=o.x+Math.sin(j*2.4)*0.5*(1-t2),sz2=o.z+3.4*(1-t2)*(1-ph*0.3),sy=0.9*(1-t2)*(1-t2)+0.05+0.5*Math.sin(t2*Math.PI)*(0.3+ph*0.4);
        const q=project(cam,[sx,sy,sz2]);if(q){const rr=Math.max(1,cam.f/q.d*0.09);c.fillStyle='#0b0d12';c.beginPath();c.ellipse(q.x,q.y,rr*0.8,rr*1.2,0,0,Math.PI*2);c.fill();}
      }
    }
    return;
  }
  if(o.kind==='ramp') {
    const z0=o.z-RAMP_LEN/2,z1=o.z+RAMP_LEN/2,x0=o.x-1.5,x1=o.x+1.5;
    // side walls, slope surface, yellow chevrons and a dark back
    for(const sx of [x0,x1]) polygon(c,cam,[[sx,0,z0],[sx,0,z1],[sx,RAMP_H,z1]],p.steel);
    polygon(c,cam,[[x0,0,z1],[x1,0,z1],[x1,RAMP_H,z1],[x0,RAMP_H,z1]],p.rubber);
    polygon(c,cam,[[x0,0.0,z0],[x1,0.0,z0],[x1,RAMP_H,z1],[x0,RAMP_H,z1]],p.steelLight);
    for(let i=0;i<5;i++){const a=z0+(i+0.2)*RAMP_LEN/5,b=z0+(i+0.55)*RAMP_LEN/5,ha=(a-z0)/RAMP_LEN*RAMP_H,hb=(b-z0)/RAMP_LEN*RAMP_H;
      polygon(c,cam,[[x0+0.1,ha+0.01,a],[x1-0.1,ha+0.01,a],[x1-0.1,hb+0.01,b],[x0+0.1,hb+0.01,b]],i%2?p.rubber:p.coin);}
    polygon(c,cam,[[x0,RAMP_H,z1-0.12],[x1,RAMP_H,z1-0.12],[x1,RAMP_H+0.03,z1],[x0,RAMP_H+0.03,z1]],p.coin);
  } else if(o.kind==='truck') {
    const red='#c8231f',redLight='#e8463f',redDark='#8e1411',z=o.z,L=TRUCK_LEN;
    // cargo box (far end), cab facing the player (low z), cab glass, bumper, lights and wheels
    block(c,cam,o.x,z+L*0.18,2.2,L*0.64,0.55,2.35,red,redLight,redDark);
    block(c,cam,o.x,z+L*0.18,2.26,L*0.64,0.55,0.12,redDark,redDark,redDark);
    for(let i=0;i<4;i++) block(c,cam,o.x,z-L*0.16+0.02+i*0.9,2.24,0.04,0.7,2.0,redDark,redDark,redDark);
    block(c,cam,o.x,z-L*0.37,2.2,L*0.26,0.5,1.75,red,redLight,redDark);
    polygon(c,cam,[[o.x-0.95,2.0,z-L*0.5],[o.x+0.95,2.0,z-L*0.5],[o.x+0.95,1.25,z-L*0.5],[o.x-0.95,1.25,z-L*0.5]],p.glass);
    polygon(c,cam,[[o.x-0.95,2.0,z-L*0.5-0.01],[o.x-0.3,2.0,z-L*0.5-0.01],[o.x-0.55,1.25,z-L*0.5-0.01],[o.x-1.0,1.25,z-L*0.5-0.01]],'rgba(255,255,255,0.18)');
    block(c,cam,o.x,z-L*0.5-0.1,2.3,0.25,0.35,0.28,p.steelLight,p.steelLight,p.steel);
    block(c,cam,o.x,z-L*0.5-0.06,1.2,0.06,0.62,0.4,p.rubber,p.rubber,p.rubber);
    for(const dx of [-0.85,0.85]){
      block(c,cam,o.x+dx,z-L*0.5-0.05,0.38,0.06,0.7,0.24,p.lamp,p.lamp,p.lamp);
      block(c,cam,o.x+dx*1.28,z-L*0.37,0.32,1.0,0.02,0.95,p.rubber,p.rubber,p.rubber);
      block(c,cam,o.x+dx*1.28,z+L*0.3,0.32,1.0,0.02,0.95,p.rubber,p.rubber,p.rubber);
      block(c,cam,o.x+dx*1.28,z+L*0.46,0.32,1.0,0.02,0.95,p.rubber,p.rubber,p.rubber);
    }
    block(c,cam,o.x,z-L*0.5-0.07,0.9,0.05,0.9,0.22,p.coin,p.coin,p.coin);
  } else if(o.kind==='cone') {
    block(c,cam,o.x,o.z,0.8,0.8,0,0.1,p.rubber,p.rubber,p.rubber);
    for(const dx of [-1,1]) polygon(c,cam,[[o.x+dx*0.32,0.1,o.z-0.32],[o.x+dx*0.32,0.1,o.z+0.32],[o.x,1.1,o.z]],p.orange);
    polygon(c,cam,[[o.x-0.32,0.1,o.z-0.32],[o.x+0.32,0.1,o.z-0.32],[o.x,1.1,o.z]],p.orange);
    polygon(c,cam,[[o.x-0.21,0.45,o.z-0.21],[o.x+0.21,0.45,o.z-0.21],[o.x+0.14,0.65,o.z-0.14],[o.x-0.14,0.65,o.z-0.14]],p.lamp);
  } else if(o.kind==='crate') {
    block(c,cam,o.x,o.z,1.5,1.5,0,1.6,p.wood,p.woodLight,p.wood);
    for(let i=0;i<4;i++) block(c,cam,o.x,o.z-0.76,1.5,0.02,0.1+i*0.39,0.05,p.woodLight,p.woodLight,p.woodLight);
    for(const dx of [-0.6,0.6])block(c,cam,o.x+dx,o.z-0.78,0.13,0.03,0,1.6,p.woodLight,p.woodLight,p.woodLight);
  } else if(o.kind==='van') {
    block(c,cam,o.x,o.z,2,4.6,0.3,2.2,p.buildingLight,p.lamp,p.building);
    block(c,cam,o.x,o.z-2.32,0.06,0.03,0.4,1.9,p.steel,p.steel,p.steel);
    for(const dx of [-0.72,0.72]) {
      block(c,cam,o.x+dx,o.z-2.33,0.2,0.02,0.5,0.4,p.tail,p.tail,p.tail);
      for(const dz of [-1.45,1.45])block(c,cam,o.x+dx*1.35,o.z+dz,0.25,0.65,0.03,0.55,p.rubber,p.rubber,p.rubber);
    }
    block(c,cam,o.x,o.z+1.6,1.8,1.1,1.4,0.7,p.glass,p.glass,p.glass);
  } else {
    for(const dx of [-1,1])block(c,cam,o.x+dx,o.z,0.12,0.65,0,1.2,p.steel,p.steelLight,p.steel);
    block(c,cam,o.x,o.z,2.8,0.25,0.45,0.65,p.orange,p.orange,p.orange);
    for(let i=0;i<5;i++)polygon(c,cam,[[o.x-1.4+i*0.56,0.45,o.z-0.13],[o.x-1.16+i*0.56,0.45,o.z-0.13],[o.x-0.88+i*0.56,1.1,o.z-0.13],[o.x-1.12+i*0.56,1.1,o.z-0.13]],p.lamp);
  }
}
export function draw(c:CanvasRenderingContext2D,s:State,w:number,h:number,p:Palette,menu=false,lookIn:Look|string='skyline',lift=0,ghosts:Ghost[]=[]) {
  const look:Look=typeof lookIn==='string'?{car:lookIn,skin:null,wheels:null,effect:null}:lookIn;
  const spec=carById(look.car);
  const cam:Camera={x:s.car.x*0.55,y:(menu?(w>h?2.6:3.2):3.8)+s.car.y*0.3,z:s.car.z-(menu?7.8:9.5),f:Math.min(h*0.94,w*1.1)*(menu?1:1-0.07*(s.boostAmt||0)),horizon:h*((menu&&w>h?0.28:w>h?0.35:0.38)-lift),w,h};
  if(s.shake>0){cam.x+=Math.sin(s.time*71)*s.shake*0.35;cam.y+=Math.cos(s.time*89)*s.shake*0.2;}
  const sky=c.createLinearGradient(0,0,0,cam.horizon+100);sky.addColorStop(0,p.sky);sky.addColorStop(1,p.skyLow);c.fillStyle=sky;c.fillRect(0,0,w,h);
  c.fillStyle=p.cloud;c.globalAlpha=0.5;
  for(let i=0;i<5;i++){c.beginPath();c.ellipse(w*(0.1+i*0.23),h*(0.16+(i%2)*0.07),w*0.08,h*0.017,0,0,Math.PI*2);c.fill();}c.globalAlpha=1;
  c.fillStyle=p.mountain;c.beginPath();c.moveTo(0,cam.horizon+20);for(let i=0;i<=12;i++)c.lineTo(i*w/12,cam.horizon-20-Math.sin(i*1.7)*17);c.lineTo(w,cam.horizon+20);c.lineTo(0,cam.horizon+20);c.fill();
  // solid ground below the horizon: nothing grey can show through where road segments are clipped
  c.fillStyle=p.pavement;c.fillRect(0,cam.horizon+19,w,h-cam.horizon);
  c.fillStyle=p.road;c.fillRect(w*0.2,cam.horizon+19,w*0.6,h-cam.horizon);
  const start=Math.floor(cam.z/8)*8;
  for(let z=start+248;z>=start;z-=8) {
    const end=z+8,alt=Math.floor(z/8)%2===0;
    polygon(c,cam,[[-60,0,z],[60,0,z],[60,0,end],[-60,0,end]],p.pavement);
    polygon(c,cam,[[-ROAD_HALF-0.3,0.01,z],[ROAD_HALF+0.3,0.01,z],[ROAD_HALF+0.3,0.01,end],[-ROAD_HALF-0.3,0.01,end]],p.curb);
    polygon(c,cam,[[-ROAD_HALF,0.02,z],[ROAD_HALF,0.02,z],[ROAD_HALF,0.02,end],[-ROAD_HALF,0.02,end]],alt?p.road:p.roadAlt);
    for(const x of [-ROAD_HALF+0.25,ROAD_HALF-0.25])polygon(c,cam,[[x-0.04,0.03,z],[x+0.04,0.03,z],[x+0.04,0.03,end],[x-0.04,0.03,end]],p.marking);
    if(alt)for(const x of [-2.5,2.5])polygon(c,cam,[[x-0.065,0.03,z],[x+0.065,0.03,z],[x+0.065,0.03,z+4.5],[x-0.065,0.03,z+4.5]],p.marking);
    // Fine seeded asphalt flecks and seams, anchored to the world.
    for(let k=0;k<7;k++) {const x=Math.sin(z*2.13+k*7.4)*7;const dz=z+(k*1.13)%8;polygon(c,cam,[[x,0.031,dz],[x+0.025,0.031,dz],[x+0.04,0.031,dz+0.35],[x,0.031,dz+0.35]],p.roadAlt);}
  }
  type Item={z:number;draw:()=>void};const items:Item[]=[];
  for(let z=Math.floor(s.car.z/24)*24+216;z>s.car.z-12;z-=24) {
    for(const side of [-1,1]) {
      const idx=Math.abs(Math.floor(z/24)),x=side*(13+(idx%3)*2),height=6+(idx*7%5)*3;
      items.push({z,draw:()=>{
        block(c,cam,x,z,6,10,0,height,idx%2?p.building:p.buildingLight,p.buildingLight,p.building);
        for(let row=0;row<Math.min(6,Math.floor(height/2));row++)for(let col=0;col<3;col++)block(c,cam,x-2+col*1.7,z-5.015,0.8,0.02,1.2+row*2.2,1.1,p.window,p.window,p.window);
        block(c,cam,side*8.4,z,0.12,0.12,0,5,p.steel,p.steelLight,p.steel);
        block(c,cam,side*7.6,z,1.7,0.15,4.9,0.12,p.steel,p.steelLight,p.steel);
        block(c,cam,side*6.9,z,0.65,0.4,4.82,0.1,p.lamp,p.lamp,p.lamp);
        for(const dz of [-4,4])block(c,cam,side*8.1,z+dz,0.16,0.16,0,0.8,p.steel,p.steelLight,p.steel);
      }});
    }
  }
  if(menu) {
    const demo:Obj[]=[{kind:'van',x:-5,z:48,hit:false},{kind:'crate',x:5,z:28,hit:false},{kind:'cone',x:5,z:48,hit:false},{kind:'coin',x:0,z:38,hit:false},{kind:'coin',x:0,z:52,hit:false}];
    demo.forEach(o=>items.push({z:o.z,draw:()=>obstacle(c,cam,o,p,s.time)}));
  }else s.objs.filter(o=>!o.hit&&o.z+(o.kind==='truck'?TRUCK_LEN/2+1:3)>cam.z+1).forEach(o=>items.push({z:o.z,draw:()=>obstacle(c,cam,o,p,s.time)}));
  // marcas de pneu (seguem o caminho real das rodas de trás)
  const fxl=effectById(look.effect);
  const trailFx=fxl?.fx==='trail';
  for(const m of s.marks){
    if(m.bz<cam.z+0.6||m.bz>cam.z+150)continue;
    const age=s.time-m.t,fade=Math.max(0,1-age/5);
    if(fade<=0.02)continue;
    const dx=m.bx-m.ax,dz=m.bz-m.az,len=Math.hypot(dx,dz)||1,ux=dx/len,uz=dz/len,nx=uz,nz=-ux;
    const a0=Math.min(1,0.15+m.k*0.85)*fade;
    // 3 camadas: borda larga e fraca, miolo escuro e leve prolongamento nas pontas = rastro macio, sem cara de faixa dura
    for(const [w,al,ext] of [[0.24,0.12,0.18],[0.15,0.22,0.1],[0.08,0.3,0.04]] as const){
      const col=trailFx?withAlpha(fxl.color,Math.min(1,al*a0*2.2)):`rgba(10,10,12,${(al*a0*1.7).toFixed(3)})`;
      polygon(c,cam,[[m.ax-nx*w-ux*ext,0.035,m.az-nz*w-uz*ext],[m.ax+nx*w-ux*ext,0.035,m.az+nz*w-uz*ext],[m.bx+nx*w+ux*ext,0.035,m.bz+nz*w+uz*ext],[m.bx-nx*w+ux*ext,0.035,m.bz-nz*w+uz*ext]],col);
    }
  }
  const smokeColor=fxl?.fx==='smoke'?fxl.color:'#e6e6ea';
  for(const q of s.smoke){
    items.push({z:q.z,draw:()=>{
      const pr=project(cam,[q.x,q.y,q.z]);if(!pr)return;
      const k=1-q.age/q.life,r=Math.max(1,q.size*cam.f/pr.d*0.5);
      c.save();
      if(fxl?.fx==='sparks'&&q.age<0.35){c.fillStyle=withAlpha(q.age<0.15?fxl.color:(fxl.color2??fxl.color),0.95);c.fillRect(pr.x-r*0.06,pr.y-r*0.06,Math.max(1.5,r*0.14),Math.max(1.5,r*0.14));}
      else{c.globalAlpha=Math.max(0,k*0.42);c.fillStyle=smokeColor;c.beginPath();c.arc(pr.x,pr.y,r,0,Math.PI*2);c.fill();}
      c.restore();
    }});
  }
  for(const d of s.debris){
    items.push({z:d.z,draw:()=>{
      if(d.kind==='cone')block(c,cam,d.x,d.z,0.5,0.5,d.y,0.6,p.orange,p.orange,p.orange,d.rot);
      else block(c,cam,d.x,d.z,1.0,0.16,d.y,0.14,p.wood,p.woodLight,p.wood,d.rot);
    }});
  }
  ghosts.forEach(g=>items.push({z:g.z,draw:()=>ghostItem(c,cam,s,p,g)}));
  items.push({z:s.car.z,draw:()=>drawCar(c,cam,s,p,spec,menu,look)});items.sort((a,b)=>b.z-a.z);items.forEach(item=>item.draw());
  // linhas de velocidade nas bordas durante o nitro
  const bst=menu?0:(s.boostAmt||0);
  if(bst>0.05){
    c.save();c.lineCap='round';
    for(let i=0;i<22;i++){
      const ang=i/22*Math.PI*2+Math.sin(i*12.9)*0.1,ph=(s.time*2.6+i*0.37)%1,r0=Math.min(w,h)*(0.42+ph*0.5),r1=r0+Math.min(w,h)*(0.1+0.16*ph);
      c.strokeStyle=`rgba(255,255,255,${0.2*bst*(1-ph)})`;c.lineWidth=1+ph*2;
      c.beginPath();c.moveTo(w/2+Math.cos(ang)*r0*1.5,h*0.55+Math.sin(ang)*r0);c.lineTo(w/2+Math.cos(ang)*r1*1.5,h*0.55+Math.sin(ang)*r1);c.stroke();
    }
    c.restore();
  }
  // (efeito estético antigo do drift, as faixas fixas atrás do carro, foi removido: as marcas reais das rodas de trás e a fumaça ficam)
}

/** Outros jogadores numa partida online. */
export type Ghost = { name: string; carId: string; x: number; y: number; z: number; yaw: number; pitch: number; alive: boolean; skin?: string | null; wheels?: string | null; effect?: string | null };
export function ghostItem(c: CanvasRenderingContext2D, cam: Camera, s: State, p: Palette, g: Ghost) {
  const fake = { ...s, car: { ...s.car, x: g.x, y: g.y, z: g.z, yaw: g.yaw, pitch: g.pitch, steer: 0, susp: 0, ramp: null, air: g.y > 0.05 }, liftAmt: 0, boostAmt: 0 } as State;
  c.save();
  if (!g.alive) c.globalAlpha = 0.35;
  drawCar(c, cam, fake, p, carById(g.carId), false, { car: g.carId, skin: g.skin ?? null, wheels: g.wheels ?? null, effect: g.effect ?? null });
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

export type ShowCar = { look: Look; empty?: boolean };
/** Vitrine: carros lado a lado, cada um centralizado na sua coluna (lobby estilo squad, perfil, garagem). */
export function drawShowcase(c: CanvasRenderingContext2D, w: number, h: number, p: Palette, t: number, cars: ShowCar[], cols = cars.length, spin = 0) {
  const bg = c.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#3a171d'); bg.addColorStop(0.55, '#511f27'); bg.addColorStop(1, '#210d12');
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  // luzes de fundo
  for (let i = 0; i < 6; i++) {
    const g = c.createRadialGradient(w * (0.1 + i * 0.16), h * 0.25, 0, w * (0.1 + i * 0.16), h * 0.25, h * 0.35);
    g.addColorStop(0, i % 2 ? 'rgba(255,180,145,0.14)' : 'rgba(255,225,205,0.09)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }
  const camZ = -12, camY = 2.2;
  const unit = Math.min(w / cols * 0.66 / 3.2, h * 0.42 / 1.9); // pixels por metro: o carro sempre cabe inteiro
  const f = unit * -camZ, horizon = h * 0.8 - camY * unit;
  const cam: Camera = { x: 0, y: camY, z: camZ, f, horizon, w, h };
  // piso brilhante
  const floor = c.createLinearGradient(0, horizon, 0, h);
  floor.addColorStop(0, '#35151b'); floor.addColorStop(1, '#190b0f');
  c.fillStyle = floor; c.fillRect(0, horizon, w, h - horizon);
  for (let i = -8; i <= 8; i++) polygon(c, cam, [[i * 3 - 0.02, 0, camZ + 1], [i * 3 + 0.02, 0, camZ + 1], [i * 3 + 0.02, 0, 60], [i * 3 - 0.02, 0, 60]], 'rgba(255,190,170,0.10)');
  const st = initial();
  st.time = t;
  const d = 0 - camZ;
  cars.forEach((sc, i) => {
    const x = ((i + 0.5) / cols - 0.5) * w * d / f;
    const spot = project(cam, [x, 0, 0]);
    if (spot) {
      const rx = w / cols * 0.42, g = c.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, rx);
      g.addColorStop(0, sc.empty ? 'rgba(255,255,255,0.12)' : 'rgba(255,230,160,0.38)'); g.addColorStop(1, 'rgba(255,230,160,0)');
      c.save(); c.translate(0, 0); c.fillStyle = g; c.beginPath(); c.ellipse(spot.x, spot.y, rx, rx * 0.3, 0, 0, Math.PI * 2); c.fill(); c.restore();
    }
    if (sc.empty) return;
    const sim = initial(); sim.time = t;
    sim.car.x = x; sim.car.z = 0; const yaw = 2.78 + spin + Math.sin(t * 0.45 + i) * 0.025; // começa de frente, em 3/4; o dedo gira o carro
    sim.car.yaw = yaw; sim.car.vz = 12;
    sim.drifting = sc.look.effect !== null && Math.sin(t * 1.3 + i) > 0.2;
    drawCar(c, cam, sim, p, carById(sc.look.car), true, sc.look);
    // partículas do efeito equipado (fumaça/faíscas/rastro) animadas só para a vitrine
    const fx = effectById(sc.look.effect);
    if (fx && (fx.fx === 'smoke' || fx.fx === 'sparks' || fx.fx === 'trail')) {
      for (let k = 0; k < 10; k++) {
        const age = ((t * 0.9 + k / 10) % 1);
        const lx = -0.9 + Math.sin(k * 3.1) * 0.5, lz = -1.7 - age * (fx.fx === 'trail' ? 3.5 : 1.2);
        const pr = project(cam, [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), 0.25 + age * (fx.fx === 'sparks' ? 0.4 : 1.1), -lx * Math.sin(yaw) + lz * Math.cos(yaw)]);
        if (!pr) continue;
        const r = Math.max(2, (0.25 + age * 0.9) * cam.f / pr.d * 0.5);
        c.globalAlpha = (1 - age) * (fx.fx === 'sparks' ? 1 : 0.5);
        c.fillStyle = fx.fx === 'trail' ? (k % 2 ? fx.color : (fx.color2 ?? fx.color)) : fx.fx === 'sparks' ? (k % 2 ? fx.color : (fx.color2 ?? fx.color)) : fx.color;
        if (fx.fx === 'sparks') c.fillRect(pr.x, pr.y, r * 0.35, r * 0.35); else { c.beginPath(); c.arc(pr.x, pr.y, r, 0, Math.PI * 2); c.fill(); }
        c.globalAlpha = 1;
      }
    }
  });
}
