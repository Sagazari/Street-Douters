// Áudio realista sintetizado do Nissan Skyline GT-R R34 (RB26DETT 6 cilindros em linha Twin-Turbo)
import type { Ev } from "./engine";

const MUTE_KEY = "street-detours-muted";
const SAMPLE_EXT = "mp3";
type SampleName = "turbo" | "coin" | "crash";
type AC = typeof AudioContext;

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private oscCore: OscillatorNode | null = null;
  private oscGrowl: OscillatorNode | null = null;
  private oscOver: OscillatorNode | null = null;
  private spoolOsc: OscillatorNode | null = null;
  private spoolGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  private samples: Partial<Record<SampleName, AudioBuffer>> = {};
  private gear = 0;
  muted = false;

  constructor() {
    try { this.muted = localStorage.getItem(MUTE_KEY) === "1"; } catch {}
  }

  start() {
    if (this.ctx) { void this.ctx.resume(); this.setMuted(this.muted); return; }
    const Ctor: AC | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AC }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.12;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.85;
    comp.connect(master);
    master.connect(ctx.destination);
    this.master = master;

    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;

    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = Math.tanh(x * 1.8);
    }
    shaper.curve = curve;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 620;
    filter.Q.value = 3.2;

    const eg = ctx.createGain();
    eg.gain.value = 0.0;

    const oscCore = ctx.createOscillator(); oscCore.type = "sawtooth"; oscCore.frequency.value = 75;
    const oscGrowl = ctx.createOscillator(); oscGrowl.type = "triangle"; oscGrowl.frequency.value = 50;
    const growlGain = ctx.createGain(); growlGain.gain.value = 0.65;
    const oscOver = ctx.createOscillator(); oscOver.type = "sawtooth"; oscOver.frequency.value = 150;
    const overGain = ctx.createGain(); overGain.gain.value = 0.28;

    oscCore.connect(shaper);
    oscGrowl.connect(growlGain); growlGain.connect(shaper);
    oscOver.connect(overGain); overGain.connect(shaper);

    shaper.connect(filter);
    filter.connect(eg);
    eg.connect(comp);

    oscCore.start(); oscGrowl.start(); oscOver.start();
    this.oscCore = oscCore; this.oscGrowl = oscGrowl; this.oscOver = oscOver;
    this.engineFilter = filter; this.engineGain = eg;

    const spoolOsc = ctx.createOscillator(); spoolOsc.type = "sine"; spoolOsc.frequency.value = 2400;
    const spoolGain = ctx.createGain(); spoolGain.gain.value = 0;
    spoolOsc.connect(spoolGain); spoolGain.connect(comp); spoolOsc.start();
    this.spoolOsc = spoolOsc; this.spoolGain = spoolGain;

    const sc = ctx.createBufferSource(); sc.buffer = buf; sc.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1850; bp.Q.value = 5.5;
    const sg = ctx.createGain(); sg.gain.value = 0;
    sc.connect(bp); bp.connect(sg); sg.connect(comp); sc.start();
    this.screechFilter = bp; this.screechGain = sg;

    for (const name of ["turbo", "coin", "crash"] as const) void this.load(name);
  }

  private async load(name: SampleName) {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const res = await fetch(`/sounds/${name}.${SAMPLE_EXT}`);
      if (!res.ok) return;
      this.samples[name] = await ctx.decodeAudioData(await res.arrayBuffer());
    } catch {}
  }

  setMuted(m: boolean) {
    this.muted = m;
    try { localStorage.setItem(MUTE_KEY, m ? "1" : "0"); } catch {}
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.03);
  }

  update(speed01: number, drifting: boolean, airborne: boolean, running: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.oscCore || !this.oscGrowl || !this.oscOver || !this.engineGain || !this.engineFilter || !this.spoolOsc || !this.spoolGain || !this.screechGain || !this.screechFilter) return;
    const t = ctx.currentTime;
    if (!running) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.spoolGain.gain.setTargetAtTime(0, t, 0.08);
      this.screechGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }

    const clamped = Math.max(0, Math.min(0.999, speed01));
    const g = Math.min(5, Math.floor(clamped * 6));
    if (g > this.gear) {
      this.play("turbo");
      this.backfirePop();
    }
    this.gear = g;

    const gearProgress = (clamped * 6) % 1;
    const rpm = Math.min(1, 0.28 + gearProgress * 0.72 + (drifting ? 0.14 : 0) + (airborne ? 0.12 : 0));

    const baseHz = 58 + rpm * 195 + clamped * 32;
    this.oscCore.frequency.setTargetAtTime(baseHz, t, 0.03);
    this.oscGrowl.frequency.setTargetAtTime(baseHz * 0.5, t, 0.03);
    this.oscOver.frequency.setTargetAtTime(baseHz * 1.5, t, 0.03);

    this.engineFilter.frequency.setTargetAtTime(380 + rpm * 1650, t, 0.04);
    this.engineGain.gain.setTargetAtTime(0.14 + rpm * 0.08, t, 0.04);

    const boost = Math.max(0, (rpm - 0.35) / 0.65);
    this.spoolOsc.frequency.setTargetAtTime(2200 + boost * 3400, t, 0.05);
    this.spoolGain.gain.setTargetAtTime(boost * 0.024, t, 0.06);

    if (drifting) {
      this.screechFilter.frequency.setTargetAtTime(1650 + Math.sin(t * 18) * 180 + clamped * 450, t, 0.03);
      this.screechGain.gain.setTargetAtTime(0.15, t, 0.04);
    } else {
      this.screechGain.gain.setTargetAtTime(0, t, 0.05);
    }
  }

  reset() { this.gear = 0; }

  handle(ev: Ev) {
    switch (ev) {
      case "coin": this.play("coin"); break;
      case "crash": this.play("crash"); break;
      case "jump": this.whoosh(0.22, 800, 2200); break;
      case "launch": this.whoosh(0.35, 550, 2600); this.play("turbo"); break;
      case "land": this.thump(); break;
      case "driftEnd": this.play("turbo"); this.backfirePop(); break;
      case "bump": this.thump(); break;
      case "driftStart": break;
    }
  }

  play(name: SampleName) {
    if (!this.ctx || !this.master || this.muted) return;
    const sample = this.samples[name];
    if (sample) {
      const src = this.ctx.createBufferSource(); src.buffer = sample; src.connect(this.master); src.start();
      return;
    }
    if (name === "turbo") this.skylineFlutter();
    else if (name === "coin") this.ping();
    else this.crash();
  }

  private skylineFlutter() {
    const ctx = this.ctx, out = this.master, noise = this.noise;
    if (!ctx || !out || !noise) return;
    let t = ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      const startHz = 2900 - i * 240;
      osc.frequency.setValueAtTime(startHz, t);
      osc.frequency.exponentialRampToValueAtTime(startHz * 0.62, t + 0.045);

      const src = ctx.createBufferSource(); src.buffer = noise;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 5;
      bp.frequency.setValueAtTime(3200 - i * 220, t);
      bp.frequency.exponentialRampToValueAtTime(1600, t + 0.048);

      const g = ctx.createGain();
      const peak = 0.34 * Math.pow(0.76, i);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.048);

      const oscG = ctx.createGain();
      oscG.gain.value = 0.28;

      osc.connect(oscG); oscG.connect(g);
      src.connect(bp); bp.connect(g);
      g.connect(out);

      osc.start(t); osc.stop(t + 0.052);
      src.start(t, Math.random(), 0.055);
      t += 0.046 + i * 0.011;
    }
  }

  private backfirePop() {
    const ctx = this.ctx, out = this.master, noise = this.noise;
    if (!ctx || !out || !noise || this.muted) return;
    const t = ctx.currentTime + 0.02;
    const src = ctx.createBufferSource(); src.buffer = noise;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 750;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    src.connect(lp); lp.connect(g); g.connect(out);
    src.start(t, Math.random(), 0.08);
  }

  private ping() {
    const ctx = this.ctx, out = this.master;
    if (!ctx || !out) return;
    const t = ctx.currentTime;
    [1046.5, 1318.5].forEach((hz, i) => {
      const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.14, t + i * 0.055 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.055 + 0.16);
      o.connect(g); g.connect(out); o.start(t + i * 0.055); o.stop(t + i * 0.055 + 0.18);
    });
  }

  private crash() {
    const ctx = this.ctx, out = this.master, noise = this.noise;
    if (!ctx || !out || !noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noise;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(2800, t); lp.frequency.exponentialRampToValueAtTime(160, t + 0.65);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.75, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
    src.connect(lp); lp.connect(g); g.connect(out); src.start(t, 0, 0.75);
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(105, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.42);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.85, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.5);
  }

  private thump() {
    const ctx = this.ctx, out = this.master, noise = this.noise;
    if (!ctx || !out || !noise || this.muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(92, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.22);
    const src = ctx.createBufferSource(); src.buffer = noise;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 850;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.22, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    src.connect(lp); lp.connect(ng); ng.connect(out); src.start(t, 0, 0.18);
  }

  private whoosh(len: number, from: number, to: number) {
    const ctx = this.ctx, out = this.master, noise = this.noise;
    if (!ctx || !out || !noise || this.muted) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noise;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(from, t); bp.frequency.exponentialRampToValueAtTime(to, t + len);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + len * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(bp); bp.connect(g); g.connect(out); src.start(t, 0, len + 0.05);
  }

  stop() { void this.ctx?.suspend(); }
}
