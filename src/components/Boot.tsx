// Abertura do Street Detours: (1) cena cinematográfica com a imagem oficial e a trilha, (2) tela de carregamento
// independente com barra, porcentagem e mensagens. Fica por cima do jogo, que já carrega por baixo.
import { useCallback, useEffect, useRef, useState } from "react";
import "../boot/boot.css";
import { isFirstRun, runBoot } from "../boot/firstRun";
import { IntroMusic } from "../boot/music";
import { createScene, type Scene } from "../boot/scene";
import { enterLandscape } from "../lib/screen";

type Stage = "intro" | "leaving" | "loading" | "exit";
export const OFFICIAL_IMAGE = "/brand/street-detours-official.png";
const TIPS = [
  "Segure DRIFT e vire: as marcas saem das rodas de trás.",
  "Rampas fazem o carro voar. Use o salto duplo para ir mais longe.",
  "Caminhões vermelhos vêm na sua direção. Fique de olho nas faixas.",
  "Vença na ranqueada para ganhar troféus e subir de classe.",
  "Complete as 4 missões do dia e ganhe um baú de Prata.",
  "Convide um amigo: crie uma sala e passe o código BP.",
];
const MIN_LOADING_MS_FIRST = 2200, MIN_LOADING_MS_RETURNING = 1400;
const MAX_LOADING_MS = 25000;

const Speaker = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor" />
    {off ? <path d="m16 9 5 6m0-6-5 6" /> : <><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></>}
  </svg>
);

export function Boot({ onDone }: { onDone: () => void }) {
  const [stage, setStage] = useState<Stage>("intro");
  const [go, setGo] = useState(false);
  const [label, setLabel] = useState("Preparando a largada");
  const [firstRun, setFirstRun] = useState(false);
  const [muted, setMuted] = useState(false);
  const [coarse, setCoarse] = useState(true);
  const [tip, setTip] = useState(0);
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const pct = useRef<HTMLSpanElement>(null), bar = useRef<HTMLDivElement>(null);
  const music = useRef<IntroMusic | null>(null), scene = useRef<Scene | null>(null);
  const target = useRef(0), began = useRef(false), alive = useRef(true), exited = useRef(false), onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  // cenário, música e parallax
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    setCoarse(window.matchMedia?.("(pointer: coarse)").matches ?? true);
    const m = new IntroMusic(); music.current = m; setMuted(m.muted);
    void m.play(); // se o navegador permitir, a música já entra; senão começa no primeiro toque
    if (canvas.current) scene.current = createScene(canvas.current, reduced);
    const r = requestAnimationFrame(() => setGo(true));
    const vis = () => m.background(document.hidden);
    document.addEventListener("visibilitychange", vis);
    let raf = 0;
    const move = (e: PointerEvent) => {
      if (reduced) return; cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { root.current?.style.setProperty("--px", String((e.clientX / window.innerWidth - 0.5) * 2)); root.current?.style.setProperty("--py", String((e.clientY / window.innerHeight - 0.5) * 2)); });
    };
    window.addEventListener("pointermove", move);
    return () => { alive.current = false; if (!exited.current) m.stop(100); cancelAnimationFrame(r); cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", vis); window.removeEventListener("pointermove", move); scene.current?.destroy(); scene.current = null; };
  }, []);

  const finish = useCallback(() => {
    setLabel("Tudo pronto! Vamos pra rua");
    setStage("exit");
    exited.current = true;
    music.current?.stop(1300);
    window.setTimeout(() => onDoneRef.current(), 850);
  }, []);

  const startLoading = useCallback(() => {
    const first = isFirstRun();
    setFirstRun(first);
    setStage("loading");
    scene.current?.setMode("loading");
    const t0 = performance.now(), minMs = first ? MIN_LOADING_MS_FIRST : MIN_LOADING_MS_RETURNING;
    let shown = 0, raf = 0, ended = false;
    void runBoot(first, (f, l) => { target.current = Math.max(target.current, f); setLabel(l); });
    const tick = (now: number) => {
      if (!alive.current) return;
      const elapsed = now - t0;
      if (elapsed > MAX_LOADING_MS) target.current = 1;
      const cap = minMs ? Math.min(1, elapsed / minMs) : 1; // carregamento rápido não passa de uma barra "correndo"
      const want = Math.min(target.current, cap);
      shown += (want - shown) * 0.09 + (want > shown ? 0.0008 : 0); // anda suave e nunca volta
      if (want >= 1 && shown > 0.995) shown = 1;
      const v = Math.max(0, Math.min(1, shown));
      bar.current?.style.setProperty("--p", String(v * 100));
      bar.current?.setAttribute("aria-valuenow", String(Math.round(v * 100)));
      if (pct.current) pct.current.textContent = String(Math.floor(v * 100));
      if (v >= 1 && !ended) { ended = true; finish(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [finish]);

  const begin = useCallback(() => {
    if (began.current) return;
    began.current = true;
    void music.current?.play(); // dentro do toque: libera o áudio em qualquer navegador/WebView
    if (window.matchMedia?.("(pointer: coarse)").matches) void enterLandscape(document.documentElement);
    setStage("leaving"); // o obturador fecha e o título dá um "zoom" antes do carregamento
    window.setTimeout(startLoading, 650);
  }, [startLoading]);

  // teclado: nada passa para o jogo enquanto a abertura está na tela
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Space") { e.preventDefault(); begin(); }
    };
    window.addEventListener("keydown", key, true); window.addEventListener("keyup", key, true);
    return () => { window.removeEventListener("keydown", key, true); window.removeEventListener("keyup", key, true); };
  }, [begin]);

  useEffect(() => {
    if (stage !== "loading") return;
    const id = window.setInterval(() => setTip((t) => (t + 1) % TIPS.length), 3200);
    return () => clearInterval(id);
  }, [stage]);

  const toggleMute = (e: React.MouseEvent) => { e.stopPropagation(); const m = music.current; if (!m) return; m.setMuted(!m.muted); setMuted(m.muted); };
  const inIntro = stage === "intro" || stage === "leaving";

  return (
    <div ref={root} className={`bt-root ${go ? "go" : ""}`} data-stage={stage} role="dialog" aria-label="Street Detours" onClick={inIntro ? begin : undefined}>
      <canvas ref={canvas} className="bt-scene" aria-hidden="true" />
      <div className="bt-grade" aria-hidden="true" />
      <div className="bt-vignette" aria-hidden="true" />

      {inIntro && (
        <div className="bt-intro">
          <figure className="bt-art">
            <div className="bt-art-tilt">
              <img src={OFFICIAL_IMAGE} alt="Street Detours: carro azul de corrida ao pôr do sol" width={1024} height={1024} decoding="async" fetchPriority="high" draggable={false} />
              <i className="bt-art-shine" aria-hidden="true" />
            </div>
            <figcaption className="bt-chips" aria-hidden="true"><b>DRIFT</b><b>SALTO DUPLO</b><b>ONLINE</b></figcaption>
          </figure>
          <div className="bt-logo">
            <small className="bt-eyebrow">URBAN RUN · VOL. 01</small>
            <h1 className="bt-title"><span className="l1">STREET</span><span className="l2">DETOURS</span></h1>
            <p className="bt-tag">A rua é sua. O limite, não.</p>
            <button type="button" className="bt-tap" onClick={(e) => { e.stopPropagation(); begin(); }}>
              <span>{coarse ? "TOQUE PARA COMEÇAR" : "CLIQUE OU APERTE ENTER"}</span><em aria-hidden="true">▶</em>
            </button>
          </div>
        </div>
      )}

      {!inIntro && (
        <div className="bt-load" aria-live="polite">
          <div className="bt-load-brand"><img src={OFFICIAL_IMAGE} alt="" width={64} height={64} draggable={false} /><strong>STREET <span>DETOURS</span></strong></div>
          <div className="bt-load-card">
            <div className="bt-load-top"><span className="bt-status">{label}</span><span className="bt-pct"><span ref={pct}>0</span><small>%</small></span></div>
            <div ref={bar} className="bt-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} aria-label="Carregando o jogo">
              <div className="bt-fill"><i /></div>
              <img className="bt-head" src={OFFICIAL_IMAGE} alt="" width={46} height={46} draggable={false} style={{ left: "calc(var(--p, 0) * 1%)" }} />
            </div>
            <p className="bt-first" hidden={!firstRun}>Primeira inicialização: estamos guardando tudo no seu aparelho. Isso só acontece uma vez e deixa as próximas aberturas bem mais rápidas.</p>
            <p className="bt-tip" key={tip}><b>DICA</b> {TIPS[tip]}</p>
          </div>
        </div>
      )}

      <div className="bt-bars" aria-hidden="true"><i /><i /></div>
      <div className="bt-flash" aria-hidden="true" />
      <button type="button" className="bt-mute" onClick={toggleMute} aria-label={muted ? "Ligar a música" : "Desligar a música"} title={muted ? "Ligar a música" : "Desligar a música"}><Speaker off={muted} /></button>
      <small className="bt-copy">STREET DETOURS · v3.2</small>
    </div>
  );
}
