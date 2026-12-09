import { describe, expect, it } from "vitest";
import { COIN_SPACING, ROAD_HALF, CAR_W, MAX_JUMPS, RAMP_ANGLE, TRUCK_SPEED, activatePower, initial, jump, slipOf, step } from "../game/engine";
import { CARS, carById } from "../game/cars";
import { controlFor, steeringOf } from "../game/input";

const run = (drift: boolean) => {
  const s = initial();
  s.nextRow = 1e9;
  for (let i = 0; i < 60; i++) step(s, 1 / 60, { steer: 1, drift });
  return s;
};

describe("car physics", () => {

  it("accelerator increases speed and brake reduces the target", () => {
    const gas = initial(); gas.nextRow = 1e9;
    const coast = initial(); coast.nextRow = 1e9;
    for (let i = 0; i < 120; i++) { step(gas, 1 / 60, { steer: 0, drift: false, accelerate: true }); step(coast, 1 / 60, { steer: 0, drift: false, accelerate: false }); }
    expect(gas.car.vz).toBeGreaterThan(coast.car.vz + 5);
    const before = gas.target;
    for (let i = 0; i < 30; i++) step(gas, 1 / 60, { steer: 0, drift: false, accelerate: false, brake: true });
    expect(gas.target).toBeLessThan(before);
  });
  it("oil puddles make the car slide for a short time", () => {
    const s = initial(); s.nextRow = 1e9;
    s.objs.push({ kind: "oil", power: "oil", x: 0, z: 3, hit: false });
    for (let i = 0; i < 40 && s.oilTimer === 0; i++) step(s, 1 / 60, { steer: 0, drift: false, accelerate: true });
    expect(s.oilTimer).toBeGreaterThan(1.5);
    expect(s.objs[0]?.hit).toBe(true);
    for (let i = 0; i < 150; i++) step(s, 1 / 60, { steer: 0, drift: false, accelerate: true });
    expect(s.oilTimer).toBe(0);
  });

  it("power-ups are consumed and apply their timed effects", () => {
    const s = initial(); s.nextRow = 1e9;
    s.powerInventory = { lift: 1, boost: 1, oil: 1, magnet: 1 };
    expect(activatePower(s, "lift")).toBe(true); expect(s.powerTimers.lift).toBe(7); expect(s.car.y).toBeGreaterThan(4);
    expect(activatePower(s, "boost")).toBe(true); expect(s.powerTimers.boost).toBe(3); expect(s.target).toBeGreaterThan(s.stats.maxSpeed);
    expect(activatePower(s, "magnet")).toBe(true); expect(s.powerTimers.magnet).toBe(8);
    expect(activatePower(s, "oil")).toBe(true); expect(s.objs.some(o => o.kind === "oil")).toBe(true);
    expect(s.powerInventory).toEqual({ lift: 0, boost: 0, oil: 0, magnet: 0 });
  });

  it("drifting slides sideways much more than normal steering", () => {
    const maxSlip = (drift: boolean) => {
      const c = initial(); c.nextRow = 1e9; let m = 0;
      for (let i = 0; i < 45; i++) { step(c, 1 / 60, { steer: 1, drift }); m = Math.max(m, Math.abs(slipOf(c.car))); }
      return m;
    };
    expect(maxSlip(true)).toBeGreaterThan(maxSlip(false) * 1.8);
  });
  it("a drift leaves tire marks from the rear wheels and smoke; driving straight leaves none", () => {
    const d = run(true);
    expect(d.marks.length).toBeGreaterThan(10);
    const w = d.car; // marcas ficam atrás do carro, nas rodas traseiras
    expect(d.marks.every((m) => m.az < w.z + 1)).toBe(true);
    const straight = initial(); straight.nextRow = 1e9;
    for (let i = 0; i < 60; i++) step(straight, 1 / 60, { steer: 0, drift: true });
    expect(straight.marks.length).toBe(0);
  });
  it("drifting earns drift points, normal steering does not", () => {
    expect(run(true).driftPts).toBeGreaterThan(0);
    expect(run(false).driftPts).toBe(0);
  });
  it("collects a coin in its path", () => {
    const s = initial();
    s.nextRow = 1e9;
    s.objs.push({ kind: "coin", x: 0, z: 5, hit: false });
    for (let i = 0; i < 30; i++) step(s, 1 / 60, { steer: 0, drift: false });
    expect(s.coins).toBe(1);
  });
  it("hitting a barrier ends the run, a ramp jumps over it", () => {
    const a = initial(); a.nextRow = 1e9;
    a.objs.push({ kind: "barrier", x: 0, z: 8, hit: false });
    const b = initial(); b.nextRow = 1e9;
    b.objs.push({ kind: "ramp", x: 0, z: 3, hit: false }, { kind: "barrier", x: 0, z: 9, hit: false });
    for (let i = 0; i < 60; i++) { step(a, 1 / 60, { steer: 0, drift: false }); step(b, 1 / 60, { steer: 0, drift: false }); }
    expect(a.over).toBe(true);
    expect(b.over).toBe(false);
  });
});

describe('Street Detours controls and jumps', () => {
  it('left keyboard and touch input move toward negative x', () => {
    expect(controlFor('ArrowLeft')).toBe('left');
    expect(controlFor('KeyA')).toBe('left');
    const s=initial();s.nextRow=1e9;
    const steer=steeringOf({left:true,right:false,drift:false});
    expect(steer).toBe(-1);
    for(let i=0;i<30;i++)step(s,1/60,{steer,drift:false});
    expect(s.car.x).toBeLessThan(-0.5);
    expect(s.car.yaw).toBeLessThan(0);
  });
  it('right keyboard and touch input move toward positive x', () => {
    expect(controlFor('ArrowRight')).toBe('right');
    expect(controlFor('KeyD')).toBe('right');
    const s=initial();s.nextRow=1e9;
    const steer=steeringOf({left:false,right:true,drift:false});
    expect(steer).toBe(1);
    for(let i=0;i<30;i++)step(s,1/60,{steer,drift:false});
    expect(s.car.x).toBeGreaterThan(0.5);
    expect(s.car.yaw).toBeGreaterThan(0);
  });
  it('cancels steering when both directions are held',()=>{
    expect(steeringOf({left:true,right:true,drift:false})).toBe(0);
  });
  it('allows exactly two jumps and resets after landing',()=>{
    const s=initial();s.nextRow=1e9;
    expect(MAX_JUMPS).toBe(2);
    expect(jump(s)).toBe(true);
    for(let i=0;i<15;i++)step(s,1/60,{steer:0,drift:false});
    const y=s.car.y;
    expect(jump(s)).toBe(true);
    expect(jump(s)).toBe(false);
    for(let i=0;i<10;i++)step(s,1/60,{steer:0,drift:false});
    expect(s.car.y).toBeGreaterThan(y);
    for(let i=0;i<180;i++)step(s,1/60,{steer:0,drift:false});
    expect(s.car.y).toBe(0);expect(s.jumps).toBe(0);expect(jump(s)).toBe(true);
  });
  it('manual jump clears an obstacle',()=>{
    const s=initial();s.nextRow=1e9;s.objs=[{kind:'crate',x:0,z:8,hit:false}];
    jump(s);for(let i=0;i<40;i++)step(s,1/60,{steer:0,drift:false});
    expect(s.over).toBe(false);expect(s.car.z).toBeGreaterThan(10);
  });
  it('coins are spaced ten meters apart in each lane',()=>{
    expect(COIN_SPACING).toBe(10);
    const s=initial();step(s,1/60,{steer:0,drift:false},()=>0.1);
    const coins=s.objs.filter(o=>o.kind==='coin').sort((a,b)=>a.z-b.z);
    expect(coins.length).toBeGreaterThan(3);
    for(let i=1;i<coins.length;i++){const a=coins[i-1],b=coins[i];if(a&&b)expect(b.z-a.z).toBeGreaterThanOrEqual(10);}
  });
  it('wider road keeps the entire car within fifteen meters',()=>{
    expect(ROAD_HALF*2).toBe(15);
    const s=initial();s.nextRow=1e9;
    for(let i=0;i<600;i++)step(s,1/60,{steer:1,drift:true});
    expect(s.car.x+CAR_W/2).toBeLessThanOrEqual(ROAD_HALF);
  });
  it('No Coin ends on collecting a coin but normal mode continues',()=>{
    for(const mode of [false,true]){
      const s=initial(mode);s.nextRow=1e9;s.objs=[{kind:'coin',x:0,z:5,hit:false}];
      for(let i=0;i<30;i++)step(s,1/60,{steer:0,drift:false});
      expect(s.coins).toBe(1);expect(s.over).toBe(mode);
    }
  });
  it('a van head-on ends the run', () => {
    const s=initial();s.nextRow=1e9;s.objs=[{kind:'van',x:0,z:8,hit:false}];
    for(let i=0;i<60;i++)step(s,1/60,{steer:0,drift:false});
    expect(s.over).toBe(true);
  });
  it('cones and crates are knocked away: debris flies, the car slows down but keeps going', () => {
    for (const kind of ['cone','crate'] as const) {
      const s=initial();s.nextRow=1e9;s.objs=[{kind,x:0,z:8,hit:false}];
      const v0=s.car.vz;
      for(let i=0;i<40;i++)step(s,1/60,{steer:0,drift:false});
      expect(s.over).toBe(false);
      expect(s.objs.every(o=>o.kind!==kind||o.hit)).toBe(true);
      expect(s.debris.length).toBeGreaterThan(0);
      expect(s.events.includes(kind==='cone'?'bump':'smash')).toBe(true);
      expect(s.car.vz).toBeLessThan(v0+3);
    }
  });
  it('a glancing hit on a van shoves the car sideways and damages it instead of ending the run', () => {
    const s=initial();s.nextRow=1e9;s.car.x=-0.1;s.objs=[{kind:'van',x:1.6,z:14,hit:false}];
    for(let i=0;i<180;i++)step(s,1/60,{steer:0,drift:false});
    expect(s.over).toBe(false);
    expect(s.car.x).toBeLessThan(0);
    expect(s.events.includes('bump')).toBe(true);
  });
  it('scraping the wall is survivable, too much damage is not', () => {
    const s=initial();s.nextRow=1e9;
    for(let i=0;i<120;i++)step(s,1/60,{steer:1,drift:false});
    expect(s.over).toBe(false);
    const t=initial();t.nextRow=1e9;t.damage=99.9;t.objs=[{kind:'crate',x:0,z:6,hit:false}];
    for(let i=0;i<30;i++)step(t,1/60,{steer:0,drift:false});
    expect(t.over).toBe(true);
  });
  it('does not jump after crashing',()=>{const s=initial();s.over=true;expect(jump(s)).toBe(false);expect(s.jumps).toBe(0);});
});

describe('ramp, trucks and cars', () => {
  it('a ramp is a real slope: the car climbs, takes off nose-up, tips forward and lands with a suspension bounce', () => {
    const s = initial(); s.nextRow = 1e9;
    s.objs.push({ kind: 'ramp', x: 0, z: 40, hit: false }, { kind: 'barrier', x: 0, z: 47, hit: false });
    let climbed = false, maxY = 0, maxPitch = -9, minPitchInAir = 9, bounced = false, landed = false;
    for (let i = 0; i < 480; i++) {
      step(s, 1 / 120, { steer: 0, drift: false });
      if (s.car.ramp && s.car.y > 0.3) { climbed = true; expect(s.car.pitch).toBeGreaterThan(0); }
      maxY = Math.max(maxY, s.car.y); maxPitch = Math.max(maxPitch, s.car.pitch);
      if (s.car.air && s.car.vy < -3) minPitchInAir = Math.min(minPitchInAir, s.car.pitch);
      if (s.events.includes('land')) landed = true;
      if (landed && Math.abs(s.car.susp) > 0.01) bounced = true;
    }
    expect(s.over).toBe(false);
    expect(climbed).toBe(true);
    expect(maxY).toBeGreaterThan(2);
    expect(maxPitch).toBeGreaterThan(RAMP_ANGLE);
    expect(minPitchInAir).toBeLessThan(0.1);
    expect(landed).toBe(true);
    expect(bounced).toBe(true);
    expect(s.car.y).toBe(0);
  });
  it('red trucks drive toward the player and end the run on contact; jumping a truck is not enough', () => {
    expect(TRUCK_SPEED).toBeLessThan(0);
    const s = initial(); s.nextRow = 1e9;
    s.objs.push({ kind: 'truck', x: 0, z: 60, hit: false, vz: TRUCK_SPEED });
    const z0 = 60;
    step(s, 0.05, { steer: 0, drift: false });
    expect(s.objs.find((o) => o.kind === 'truck')?.z).toBeLessThan(z0);
    for (let i = 0; i < 600 && !s.over; i++) step(s, 1 / 60, { steer: 0, drift: false });
    expect(s.over).toBe(true);
  });
  it('the player can dodge a truck by changing lane', () => {
    const s = initial(); s.nextRow = 1e9;
    s.objs.push({ kind: 'truck', x: 0, z: 90, hit: false, vz: TRUCK_SPEED });
    for (let i = 0; i < 40; i++) step(s, 1 / 60, { steer: 1, drift: false });
    for (let i = 0; i < 10; i++) step(s, 1 / 60, { steer: 0, drift: false });
    expect(s.car.x).toBeGreaterThan(2.4);
    for (let i = 0; i < 300 && !s.over; i++) step(s, 1 / 60, { steer: 0, drift: false });
    expect(s.over).toBe(false);
  });
  it('every shop car has a unique id, sane stats and the first one is free', () => {
    expect(new Set(CARS.map((c) => c.id)).size).toBe(CARS.length);
    expect(CARS[0]?.price).toBe(0);
    expect(carById('nope').id).toBe(CARS[0]?.id);
    for (const c of CARS) { expect(c.stats.maxSpeed).toBeGreaterThan(35); expect(c.stats.turn).toBeGreaterThan(0.5); expect(c.price).toBeGreaterThanOrEqual(0); }
  });
  it('a faster car reaches a higher top speed', () => {
    const slow = initial(false, { maxSpeed: 40, turn: 1, drift: 1 }), fast = initial(false, { maxSpeed: 50, turn: 1, drift: 1 });
    slow.nextRow = 1e9; fast.nextRow = 1e9; slow.target = 40; fast.target = 40;
    for (let i = 0; i < 600; i++) { step(slow, 1 / 60, { steer: 0, drift: false }); step(fast, 1 / 60, { steer: 0, drift: false }); }
    expect(fast.target).toBeGreaterThan(slow.target);
  });
});
