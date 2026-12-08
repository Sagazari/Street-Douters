// Sons do jogo. Tudo é sintetizado com WebAudio (sem arquivos), mas se existirem
// public/sounds/turbo.mp3, coin.mp3 ou crash.mp3 eles substituem o som sintetizado.
import type { Ev } from "./engine";

const MUTE_KEY = "street-detours-muted";
const SAMPLE_EXT = "mp3";
type SampleName = "turbo" | "coin" | "crash";
type CustomSampleName = "skyline-engine" | "skyline-flutter";
type AC = typeof AudioContext;

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private saw: OscillatorNode | null = null;
  private sub: OscillatorNode | null = null;
  private whine: OscillatorNode | null = null;
  private whineGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private samples: Partial<Record<SampleName, AudioBuffer>> = {};
  private customSamples: Partial<Record<CustomSampleName, AudioBuffer>> = {};
  private skylineEngineSource: AudioBufferSourceNode | null = null;
  private skylineEngineGain: GainNode | null = null;
  private skylineEngineRate: AudioParam | null = null;
  private wasDrifting = false;
  private activeCar = "";
  private gear = 0;
  muted = false;

  constructor() {
    try { this.muted = localStorage.getItem(MUTE_KEY) === "1"; } catch { /* storage off */ }
  }

  /** Deve ser chamado dentro de um clique/toque (regra dos navegadores). */
  start() {
    if (this.ctx) { void this.ctx.resume(); this.setMuted(this.muted); return; }
    const Ctor: AC | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AC }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.8;
    master.connect(ctx.destination);
    this.master = master;

    // ruído branco reutilizável
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;

    // motor 6 cilindros em linha (estilo RB26): trem de pulsos com harmônicos e ênfase na 3ª ordem
    // (6 cilindros = 3 explosões por volta), dois osciladores levemente desafinados para o "rasgado"
    const N = 28, re = new Float32Array(N + 1), im = new Float32Array(N + 1);
    for (let n = 1; n <= N; n++) im[n] = (1 / Math.pow(n, 0.8)) * (n % 3 === 0 ? 1.6 : 1) * (n % 2 === 0 ? 0.8 : 1);
    const wave = ctx.createPeriodicWave(re, im);
    const filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 1800; filter.Q.value = 1.4;
    const body = ctx.createBiquadFilter(); body.type = "peaking"; body.frequency.value = 760; body.gain.value = 7; body.Q.value = 1.1;
    const eg = ctx.createGain(); eg.gain.value = 0.0;
    const saw = ctx.createOscillator(); saw.setPeriodicWave(wave); saw.frequency.value = 45;
    const sub = ctx.createOscillator(); sub.setPeriodicWave(wave); sub.frequency.value = 45.2;
    const subGain = ctx.createGain(); subGain.gain.value = 0.7;
    // tremolo curto imita a irregularidade entre os cilindros
    const lfo = ctx.createOscillator(); lfo.frequency.value = 23; const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain); lfoGain.connect(eg.gain); lfo.start();
    saw.connect(filter); sub.connect(subGain); subGain.connect(filter); filter.connect(body); body.connect(eg); eg.connect(master);
    saw.start(); sub.start();
    this.saw = saw; this.sub = sub; this.engineFilter = filter; this.engineGain = eg;

    // assobio do turbo (sobe com a velocidade)
    const w = ctx.createOscillator(); w.type = "sine"; w.frequency.value = 1500;
    const wg = ctx.createGain(); wg.gain.value = 0;
    w.connect(wg); wg.connect(master); w.start();
    this.whine = w; this.whineGain = wg;

    // pneu cantando (drift)
    const sc = ctx.createBufferSource(); sc.buffer = buf; sc.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2300; bp.Q.value = 3;
    const sg = ctx.createGain(); sg.gain.value = 0;
    sc.connect(bp); bp.connect(sg); sg.connect(master); sc.start();
    this.screechGain = sg;

    for (const name of ["turbo", "coin", "crash"] as const) void this.load(name);
    void this.loadCustom("skyline-engine", "/sounds/skyline-engine.mp3");
    void this.loadCustom("skyline-flutter", "/sounds/skyline-flutter.mp3");
  }

  private async load(name: SampleName) {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const res = await fetch(`/sounds/${name}.${SAMPLE_EXT}`);
      if (!res.ok) return;
      this.samples[name] = await ctx.decodeAudioData(await res.arrayBuffer());
    } catch { /* sem arquivo: usa o som sintetizado */ }
  }

  private async loadCustom(name: CustomSampleName, url: string) {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      this.customSamples[name] = await ctx.decodeAudioData(await res.arrayBuffer());
    } catch { /* mantém o áudio sintetizado se o arquivo não carregar */ }
  }

  private startSkylineEngine() {
    const ctx = this.ctx, master = this.master, sample = this.customSamples["skyline-engine"];
    if (!ctx || !master || !sample || this.skylineEngineSource) return;
    const source = ctx.createBufferSource();
    source.buffer = sample;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(master);
    source.start();
    this.skylineEngineSource = source;
    this.skylineEngineGain = gain;
    this.skylineEngineRate = source.playbackRate;
  }

  private stopSkylineEngine() {
    if (this.skylineEngineSource) {
      try { this.skylineEngineSource.stop(); } catch { /* já parado */ }
      this.skylineEngineSource.disconnect();
    }
    this.skylineEngineGain?.disconnect();
    this.skylineEngineSource = null;
    this.skylineEngineGain = null;
    this.skylineEngineRate = null;
  }

  private playSkylineFlutter() {
    const ctx = this.ctx, master = this.master, sample = this.customSamples["skyline-flutter"];
    if (!ctx || !master || !sample || this.muted) { this.turboFlutter(); return; }
    const src = ctx.createBufferSource();
    src.buffer = sample;
    const gain = ctx.createGain();
    gain.gain.value = 0.9;
    src.connect(gain);
    gain.connect(master);
    src.start();
  }

  setMuted(m: boolean) {
    this.muted = m;
    try { localStorage.setItem(MUTE_KEY, m ? "1" : "0"); } catch { /* storage off */ }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  /** Chamado todo frame durante a corrida. speed01 = velocidade / máxima. */
  update(speed01: number, drifting: boolean, airborne: boolean, running: boolean, carId = "skyline") {
    const ctx = this.ctx;
    if (!ctx || !this.saw || !this.sub || !this.engineGain || !this.engineFilter || !this.whine || !this.whineGain || !this.screechGain) return;
    const t = ctx.currentTime;
    if (!running) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.whineGain.gain.setTargetAtTime(0, t, 0.08);
      this.screechGain.gain.setTargetAtTime(0, t, 0.05);
      this.skylineEngineGain?.gain.setTargetAtTime(0, t, 0.08);
      this.wasDrifting = false;
      this.activeCar = carId;
      return;
    }
    const isSkyline = carId === "skyline";
    if (isSkyline) {
      this.startSkylineEngine();
      const normalizedRpm = Math.max(0, Math.min(1, speed01));
      this.skylineEngineRate?.setTargetAtTime(0.72 + normalizedRpm * 0.95, t, 0.08);
      this.skylineEngineGain?.gain.setTargetAtTime(this.muted ? 0 : 0.62 + normalizedRpm * 0.16, t, 0.08);
    } else {
      if (this.activeCar === "skyline") this.stopSkylineEngine();
      this.skylineEngineGain?.gain.setTargetAtTime(0, t, 0.08);
    }
    if (isSkyline && drifting && !this.wasDrifting) this.play("turbo");
    this.wasDrifting = drifting;
    this.activeCar = carId;
    // 5 marchas: a rotação sobe dentro de cada marcha e cai na troca (com o "stu-tu-tu-tu" do turbo)
    const g = Math.min(4, Math.floor(speed01 * 5));
    if (g > this.gear) this.play("turbo");
    this.gear = g;
    const rpm = 0.3 + ((speed01 * 5) % 1) * 0.7;
    // rpm real 900..8000; 3 explosões por volta -> frequência de disparo
    const rpmReal = (airborne ? 1.3 : 1) * (1500 + rpm * 5200 + speed01 * 1500);
    const f = (rpmReal / 60) * 3;
    this.saw.frequency.setTargetAtTime(f, t, 0.04);
    this.sub.frequency.setTargetAtTime(f * 1.004, t, 0.04);
    this.engineFilter.frequency.setTargetAtTime(1100 + rpm * 2600, t, 0.05);
    this.engineGain.gain.setTargetAtTime(isSkyline ? 0 : 0.085 + rpm * 0.05, t, 0.05);
    this.whine.frequency.setTargetAtTime(2200 + speed01 * 3600 + rpm * 800, t, 0.05);
    this.whineGain.gain.setTargetAtTime(0.008 + speed01 * speed01 * 0.03, t, 0.08);
    this.screechGain.gain.setTargetAtTime(drifting ? 0.16 : 0, t, 0.04);
  }

  reset() { this.gear = 0; this.wasDrifting = false; }

  handle(ev: Ev) {
    switch (ev) {
      case "coin": this.play("coin"); break;
      case "crash": this.play("crash"); break;
      case "jump": this.whoosh(0.25, 900, 2400); break;
      case "launch": this.whoosh(0.4, 500, 2600); this.play("turbo"); break;
      case "land": this.thump(); break;
      case "driftEnd": this.play("turbo"); break;
      case "bump": this.thump(); this.whoosh(0.12, 2000, 600); break;
      case "smash": this.thump(); this.pop(this.ctx ? this.ctx.currentTime : 0); this.whoosh(0.2, 3000, 500); break;
      case "driftStart": break;
    }
  }

  play(name: SampleName) {
    if (!this.ctx || !this.master || this.muted) return;
    const sample = this.samples[name];
    if (name === "turbo" && this.activeCar === "skyline" && this.customSamples["skyline-flutter"]) {
      this.playSkylineFlutter();
      return;
    }
    if (sample) {
      const src = this.ctx.createBufferSource(); src.buffer = sample; src.connect(this.master); src.start();
      return;
    }
    if (name === "turbo") this.turboFlutter();
    else if (name === "coin") this.ping();
    else this.crash();
  }

  /** O "stu-tu-tu-tu" do turbo (compressor surge): estalos curtos e graves que vão espaçando, e o sopro final. */
  private turboFlutter() {
    const ctx = this.ctx, out = this.master, noise = this.noise;
    if (!ctx || !out || !noise) return;
    let t = ctx.currentTime;
    const pulses = 9;
    for (let i = 0; i < pulses; i++) {
      const k = i / pulses;
      // chiado curto de ar
      const src = ctx.createBufferSource(); src.buffer = noise;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 2.5;
      bp.frequency.setValueAtTime(2600 - k * 900, t); bp.frequency.exponentialRampToValueAtTime(1200, t + 0.04);
      const g = ctx.createGain(); const peak = 0.5 * (1 - k * 0.7);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      src.connect(bp); bp.connect(g); g.connect(out); src.start(t, Math.random(), 0.06);
      // "tu": pancada tonal grave de cada pulso
      const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(190 - k * 60, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.05);
      const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.28 * (1 - k * 0.6), t + 0.006); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.07);
      t += 0.055 + k * 0.06;
    }
    // sopro final (blow-off) + estouros no escapamento
    const src = ctx.createBufferSource(); src.buffer = noise;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 2200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    src.connect(hp); hp.connect(g); g.connect(out); src.start(t, Math.random(), 0.55);
    for (let i = 0; i < 4; i++) this.pop(ctx.currentTime + 0.15 + Math.random() * 0.8);
  }

  private pop(at: number) {
    const ctx = this.ctx, out = this.master, noise = this.noise;
    if (!ctx || !out || !noise) return;
    const src = ctx.createBufferSource(); src.buffer = noise;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.35, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    src.connect(lp); lp.connect(g); g.connect(out); src.start(at, Math.random(), 0.06);
  }

  private ping() {
    const ctx = this.ctx, out = this.master;
    if (!ctx || !out) return;
    const t = ctx.currentTime;
    [988, 1319].forEach((hz, i) => {
      const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.07 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.18);
      o.connect(g); g.connect(out); o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.2);
    });
  }

  private crash() {
    const ctx = this.ctx, out = this.master, noise = this.noise;
    if (!ctx || !out || !noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noise;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(3000, t); lp.frequency.exponentialRampToValueAtTime(200, t + 0.6);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    src.connect(lp); lp.connect(g); g.connect(out); src.start(t, 0, 0.75);
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.4);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.8, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.5);
  }

  private thump() {
    const ctx = this.ctx, out = this.master, noise = this.noise;
    if (!ctx || !out || !noise || this.muted) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.18);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.25);
    const src = ctx.createBufferSource(); src.buffer = noise;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.25, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    src.connect(lp); lp.connect(ng); ng.connect(out); src.start(t, 0, 0.2);
  }

  private whoosh(len: number, from: number, to: number) {
    const ctx = this.ctx, out = this.master, noise = this.noise;
    if (!ctx || !out || !noise || this.muted) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noise;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(from, t); bp.frequency.exponentialRampToValueAtTime(to, t + len);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + len * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(bp); bp.connect(g); g.connect(out); src.start(t, 0, len + 0.05);
  }

  stop() {
    this.stopSkylineEngine();
    void this.ctx?.suspend();
  }
}
