// Trilha da entrada (intro + carregamento). Usa um <audio> para não depender de decodificar 3 min de áudio na memória.
// Começa dentro do primeiro toque (regra dos navegadores/WebView) e entra e sai com fade.
const MUTE_KEY = "street-detours-muted"; // a mesma chave do som do jogo: quem silenciou continua silenciado
export const INTRO_TRACK = "/audio/intro-theme.mp3";
/** O arquivo começa com ~3 s de silêncio: pulamos isso na primeira volta e em cada repetição. */
const LOOP_START = 3;
const TARGET_VOLUME = 0.85;

export class IntroMusic {
  private el: HTMLAudioElement | null = null;
  private raf = 0;
  private wanted = false;
  muted = false;

  constructor() {
    try { this.muted = localStorage.getItem(MUTE_KEY) === "1"; } catch { /* storage indisponível */ }
  }

  private audio(): HTMLAudioElement {
    if (this.el) return this.el;
    const a = new Audio();
    a.preload = "auto";
    a.src = INTRO_TRACK;
    a.volume = 0;
    a.muted = this.muted;
    a.addEventListener("ended", () => { a.currentTime = LOOP_START; if (this.wanted) void a.play().catch(() => undefined); });
    this.el = a;
    return a;
  }

  /** Começa a trilha. Devolve false se o navegador ainda não deixa tocar (precisa de um toque). */
  async play(): Promise<boolean> {
    this.wanted = true;
    const a = this.audio();
    try {
      if (a.currentTime < LOOP_START) {
        if (a.readyState >= 1) a.currentTime = LOOP_START;
        else a.addEventListener("loadedmetadata", () => { if (a.currentTime < LOOP_START) a.currentTime = LOOP_START; }, { once: true });
      }
      await a.play();
      this.fadeTo(TARGET_VOLUME, 1800);
      return true;
    } catch {
      return false;
    }
  }

  get playing() { return Boolean(this.el && !this.el.paused); }

  private fadeTo(target: number, ms: number, done?: () => void) {
    const a = this.el; if (!a) return;
    cancelAnimationFrame(this.raf);
    const from = a.volume, t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / Math.max(1, ms));
      const eased = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; // easeInOut
      a.volume = Math.max(0, Math.min(1, from + (target - from) * eased));
      if (k < 1) this.raf = requestAnimationFrame(tick); else done?.();
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Some com a música e a encerra (ao entrar no jogo). */
  stop(ms = 1200) {
    this.wanted = false;
    const a = this.el; if (!a) return;
    this.fadeTo(0, ms, () => { a.pause(); a.removeAttribute("src"); a.load(); this.el = null; });
  }

  setMuted(m: boolean) {
    this.muted = m;
    try { localStorage.setItem(MUTE_KEY, m ? "1" : "0"); } catch { /* storage indisponível */ }
    if (this.el) this.el.muted = m;
  }

  /** App em segundo plano: pausa; ao voltar, retoma de onde parou. */
  background(hidden: boolean) {
    const a = this.el; if (!a || !this.wanted) return;
    if (hidden) a.pause();
    else void a.play().catch(() => undefined);
  }
}
