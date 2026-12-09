// Sons do jogo. O motor é sintetizado em tempo real; efeitos curtos podem usar amostras em public/sounds/.
import type { Ev } from "./engine";

const MUTE_KEY = "street-detours-muted";
const SAMPLE_EXT = "mp3";
type SampleName = "turbo" | "turbo-flutter" | "coin" | "crash" | "sk-idle" | "sk-rev" | "sk-flutter-1" | "sk-flutter-2" | "sk-flutter-3" | "sk-flutter-4";
const SK_FLUTTERS = ["sk-flutter-1", "sk-flutter-2", "sk-flutter-3", "sk-flutter-4"] as const;
/** Tons de referência (Hz) dos loops gravados do Skyline: parado ≈ 113 Hz, giro alto ≈ 200 Hz. */
const SK_IDLE_HZ = 113, SK_REV_HZ = 200;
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
  private gear = 0;
  private lastThrottle = false;
  private lastLoadedAt = -10;
  private lastFlutterAt = -10;
  private wasBoosted = false;
  private shiftUntil = -10;
  /** Motor do Skyline feito com o som real: dois loops (parado e giro alto) que seguem o giro do carro. */
  private sk: { idle: AudioBufferSourceNode; rev: AudioBufferSourceNode; idleGain: GainNode; revGain: GainNode; cut: GainNode } | null = null;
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

    for (const name of ["turbo", "turbo-flutter", "coin", "crash", "sk-idle", "sk-rev", ...SK_FLUTTERS] as const) void this.load(name);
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

  setMuted(m: boolean) {
    this.muted = m;
    try { localStorage.setItem(MUTE_KEY, m ? "1" : "0"); } catch { /* storage off */ }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  /** Áudio acompanha acelerador, velocidade e carga; não dispara flutter em drift ou em toda troca virtual. */
  update(speed01: number, throttle: boolean, drifting: boolean, airborne: boolean, running: boolean, boosted = false, turboEnabled = false) {
    const ctx = this.ctx;
    if (!ctx || !this.saw || !this.sub || !this.engineGain || !this.engineFilter || !this.whine || !this.whineGain || !this.screechGain) return;
    const t = ctx.currentTime;
    if (!running) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.whineGain.gain.setTargetAtTime(0, t, 0.08);
      this.screechGain.gain.setTargetAtTime(0, t, 0.05);
      if (this.sk) { this.sk.idleGain.gain.setTargetAtTime(0, t, 0.08); this.sk.revGain.gain.setTargetAtTime(0, t, 0.08); }
      this.lastThrottle = false;
      return;
    }

    const speed = Math.max(0, Math.min(1.25, speed01));
    const thresholds = [0.13, 0.29, 0.47, 0.66, 0.84];
    const previousGear = this.gear;
    if (this.gear < 5 && speed > (thresholds[this.gear] ?? 0.84) + 0.035) this.gear++;
    else if (this.gear > 0 && speed < (thresholds[this.gear - 1] ?? 0) - 0.045) this.gear--;
    if (this.gear !== previousGear) this.shiftUntil = t + 0.12;
    const low = this.gear === 0 ? 0 : thresholds[this.gear - 1] ?? 0;
    const high = thresholds[this.gear] ?? 1.12;
    const gearLoad = Math.max(0, Math.min(1, (speed - low) / Math.max(0.12, high - low)));
    const rpm = Math.max(0.12, Math.min(1, 0.22 + gearLoad * 0.72 + (throttle ? 0.06 : -0.05)));
    const rpmReal = (airborne ? 1.08 : 1) * (950 + rpm * 6100);
    const firing = (rpmReal / 60) * 3;
    this.saw.frequency.setTargetAtTime(firing, t, 0.055);
    this.sub.frequency.setTargetAtTime(firing * 1.003, t, 0.055);
    this.engineFilter.frequency.setTargetAtTime(850 + rpm * 2600, t, 0.07);
    const shiftDip = t < this.shiftUntil ? 0.68 : 1;
    const engineVolume = (0.065 + rpm * 0.065) * (throttle ? 1 : 0.72) * (boosted ? 1.12 : 1) * shiftDip;
    const useSample = turboEnabled && this.ensureSkyline();
    this.engineGain.gain.setTargetAtTime(useSample ? 0 : engineVolume, t, 0.07);
    if (this.sk) {
      if (useSample) {
        // o tom segue o giro do carro (tempo exato): loop parado -> loop de giro alto, com troca suave
        const rpmS = boosted ? Math.max(rpm, 0.97) : rpm;
        const f = (100 + rpmS * 135) * (airborne ? 1.08 : 1);
        const idleW = Math.max(0, Math.min(1, (172 - f) / 52));
        const revW = Math.max(0, Math.min(1, (f - 122) / 52));
        const vol = (throttle ? 1 : 0.68) * shiftDip * (boosted ? 1.1 : 1);
        this.sk.idle.playbackRate.setTargetAtTime(f / SK_IDLE_HZ, t, 0.05);
        this.sk.rev.playbackRate.setTargetAtTime(f / SK_REV_HZ, t, 0.05);
        this.sk.idleGain.gain.setTargetAtTime(idleW * vol, t, 0.06);
        this.sk.revGain.gain.setTargetAtTime(revW * vol, t, 0.06);
        // nitro: "corte de giro" (limitador) batendo ~12 vezes por segundo
        this.sk.cut.gain.setTargetAtTime(boosted ? (Math.floor(t * 12) % 2 === 0 ? 1 : 0.28) : 1, t, 0.012);
      } else {
        this.sk.idleGain.gain.setTargetAtTime(0, t, 0.06);
        this.sk.revGain.gain.setTargetAtTime(0, t, 0.06);
      }
    }

    // Assobio de spool é sutil e acompanha carga; não existe assobio constante ao simplesmente rodar.
    this.whine.frequency.setTargetAtTime(1150 + speed * 2600 + rpm * 550, t, 0.08);
    this.whineGain.gain.setTargetAtTime(turboEnabled && throttle && speed > 0.22 ? 0.003 + speed * 0.012 : 0, t, 0.12);
    this.screechGain.gain.setTargetAtTime(drifting ? 0.14 : 0, t, 0.06);

    if (throttle && speed > 0.38) this.lastLoadedAt = t;
    // Flutter só ao aliviar o acelerador depois de carga real, com cooldown para evitar metralhar o efeito.
    if (turboEnabled && this.lastThrottle && !throttle && speed > 0.38 && t - this.lastLoadedAt < 1.1 && t - this.lastFlutterAt > 1.35) {
      this.lastFlutterAt = t;
      this.playFlutter();
    }
    // fim do nitro: alívio do turbo (stututu)
    if (this.wasBoosted && !boosted && turboEnabled) this.playFlutter();
    this.wasBoosted = boosted;
    this.lastThrottle = throttle;
  }

  private playFlutter() {
    if (!this.ctx || !this.master || this.muted) return;
    const avail = SK_FLUTTERS.filter((n) => this.samples[n]);
    const sample = avail.length ? this.samples[avail[Math.floor(Math.random() * avail.length)]!] : this.samples["turbo-flutter"];
    if (!sample) return; // não substitui o som real por um efeito genérico repetido
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = sample;
    gain.gain.value = avail.length ? 0.4 : 0.34;
    src.connect(gain);
    gain.connect(this.master);
    src.start();
  }

  private ensureSkyline(): boolean {
    const ctx = this.ctx, master = this.master, a = this.samples["sk-idle"], b = this.samples["sk-rev"];
    if (!ctx || !master || !a || !b) return false;
    if (this.sk) return true;
    const cut = ctx.createGain(); cut.gain.value = 1; cut.connect(master);
    const mk = (buf: AudioBuffer) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const g = ctx.createGain(); g.gain.value = 0; src.connect(g); g.connect(cut); src.start();
      return { src, g };
    };
    const i = mk(a), r = mk(b);
    this.sk = { idle: i.src, rev: r.src, idleGain: i.g, revGain: r.g, cut };
    return true;
  }

  /** Som ao usar um poder (botão único): suspensão sobe, nitro com stututu, óleo espirrando, ímã zumbindo. */
  power(type: "lift" | "boost" | "oil" | "magnet") {
    if (!this.ctx || !this.master || this.muted) return;
    const ctx = this.ctx;
    if (type === "lift") { this.whoosh(0.55, 260, 900); setTimeout(() => this.thump(), 520); }
    else if (type === "boost") {
      this.playFlutter(); this.whoosh(0.7, 500, 3200);
      for (let i = 0; i < 4; i++) this.pop(ctx.currentTime + 0.1 + i * 0.09);
    } else if (type === "oil") { this.whoosh(0.3, 2600, 500); this.thump(); }
    else {
      const t = ctx.currentTime, o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(980, t + 0.45);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.55);
    }
  }

  reset() { this.gear = 0; this.lastThrottle = false; this.lastLoadedAt = -10; this.lastFlutterAt = -10; this.shiftUntil = -10; }

  handle(ev: Ev) {
    switch (ev) {
      case "coin": this.play("coin"); break;
      case "crash": this.play("crash"); break;
      case "jump": this.whoosh(0.25, 900, 2400); break;
      case "launch": this.whoosh(0.4, 500, 2600); break;
      case "land": this.thump(); break;
      case "driftEnd": break;
      case "bump": this.thump(); this.whoosh(0.12, 2000, 600); break;
      case "smash": this.thump(); this.pop(this.ctx ? this.ctx.currentTime : 0); this.whoosh(0.2, 3000, 500); break;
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
    void this.ctx?.suspend();
  }
}
