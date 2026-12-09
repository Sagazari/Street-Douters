// Cenário animado da abertura, desenhado do zero em canvas: céu de pôr do sol, sol, prédios em paralaxe,
// estrada em perspectiva, riscos de velocidade e brasas. Nenhuma imagem: leve e nítido em qualquer tela.
export type SceneMode = "intro" | "loading";
export type Scene = { setMode: (m: SceneMode) => void; destroy: () => void };

const mulberry = (seed: number) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
type Bld = { x: number; w: number; h: number; win: number };
type Layer = { blds: Bld[]; span: number; color: string; speed: number; lit: number };

function makeLayer(rnd: () => number, count: number, minH: number, maxH: number, color: string, speed: number, lit: number): Layer {
  const blds: Bld[] = []; let x = 0;
  for (let i = 0; i < count; i++) { const w = 0.05 + rnd() * 0.07; blds.push({ x, w, h: minH + rnd() * (maxH - minH), win: Math.floor(rnd() * 1e6) }); x += w + rnd() * 0.012; }
  return { blds, span: x, color, speed, lit };
}

export function createScene(canvas: HTMLCanvasElement, reduced = false): Scene {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { setMode() {}, destroy() {} };
  const rnd = mulberry(20241);
  const layers = [
    makeLayer(rnd, 22, 0.07, 0.20, "#4a2750", 0.012, 0.0),
    makeLayer(rnd, 18, 0.09, 0.28, "#2d1637", 0.03, 0.25),
    makeLayer(rnd, 14, 0.12, 0.36, "#170b22", 0.07, 0.5),
  ];
  const streaks = Array.from({ length: 16 }, () => ({ y: rnd(), x: rnd(), len: 0.12 + rnd() * 0.3, v: 0.5 + rnd() * 1.2, a: 0.18 + rnd() * 0.4 }));
  const embers = Array.from({ length: 46 }, () => ({ x: rnd(), y: rnd(), r: 0.6 + rnd() * 1.8, v: 0.02 + rnd() * 0.06, d: rnd() * 6.28, a: 0.25 + rnd() * 0.6 }));
  let W = 0, H = 0, dpr = 1, raf = 0, last = performance.now(), t = 0, dash = 0, energy = 0, target = 0, alive = true, hidden = false, mode: SceneMode = "intro";

  const resize = () => {
    const r = canvas.getBoundingClientRect(); dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const ro = new ResizeObserver(() => { resize(); if (reduced) draw(); }); ro.observe(canvas); resize();

  function draw() {
    const hz = H * 0.64; // horizonte
    const sky = ctx!.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, "#150a2b"); sky.addColorStop(0.5, "#6a2d63"); sky.addColorStop(0.82, "#e0644a"); sky.addColorStop(1, "#ffb15c");
    ctx!.fillStyle = sky; ctx!.fillRect(0, 0, W, hz + 2);
    // sol com halo que respira
    const pulse = 1 + Math.sin(t * 1.4) * 0.03, sx = W * 0.68, sr = H * 0.2 * pulse;
    const halo = ctx!.createRadialGradient(sx, hz, 0, sx, hz, sr * 3.2); halo.addColorStop(0, "rgba(255,214,120,.65)"); halo.addColorStop(0.35, "rgba(255,130,70,.28)"); halo.addColorStop(1, "rgba(255,90,60,0)");
    ctx!.fillStyle = halo; ctx!.fillRect(0, 0, W, hz + 2);
    ctx!.save(); ctx!.beginPath(); ctx!.rect(0, 0, W, hz); ctx!.clip();
    const disc = ctx!.createLinearGradient(0, hz - sr, 0, hz + sr); disc.addColorStop(0, "#fff3b0"); disc.addColorStop(0.6, "#ffb347"); disc.addColorStop(1, "#ff5f4a");
    ctx!.fillStyle = disc; ctx!.beginPath(); ctx!.arc(sx, hz, sr, 0, 6.2832); ctx!.fill(); ctx!.restore();
    // prédios (3 camadas)
    layers.forEach((L, li) => {
      const off = ((t * L.speed * (1 + energy * 3.2)) % L.span + L.span) % L.span;
      ctx!.fillStyle = L.color;
      for (let rep = -1; rep < 3; rep++) for (const b of L.blds) {
        const x = (b.x - off + rep * L.span) * W, w = b.w * W, h = b.h * H;
        if (x > W || x + w < 0) continue;
        ctx!.fillRect(x, hz - h, w, h + 2);
        if (L.lit > 0) { // janelas acesas que piscam devagar
          const cols = Math.max(2, Math.floor(w / 11)), rows = Math.floor(h / 15);
          for (let r = 1; r < rows; r++) for (let c = 0; c < cols; c++) {
            const k = (b.win + r * 31 + c * 17 + li * 7) % 97;
            if (k / 97 > L.lit) continue;
            const on = Math.sin(t * 0.6 + k) > -0.3;
            if (!on) continue;
            ctx!.fillStyle = k % 5 === 0 ? "rgba(255,226,150,.85)" : "rgba(255,170,90,.55)";
            ctx!.fillRect(x + 4 + c * ((w - 8) / cols), hz - h + 6 + r * 15, 4, 6);
          }
          ctx!.fillStyle = L.color;
        }
      }
    });
    // chão e estrada em perspectiva
    const g = ctx!.createLinearGradient(0, hz, 0, H); g.addColorStop(0, "#2a1730"); g.addColorStop(0.35, "#1d1224"); g.addColorStop(1, "#0b0711");
    ctx!.fillStyle = g; ctx!.fillRect(0, hz, W, H - hz);
    const cx = W * 0.5, topHalf = W * 0.035, botHalf = W * 0.75;
    ctx!.fillStyle = "#16101c"; ctx!.beginPath(); ctx!.moveTo(cx - topHalf, hz); ctx!.lineTo(cx + topHalf, hz); ctx!.lineTo(cx + botHalf, H); ctx!.lineTo(cx - botHalf, H); ctx!.closePath(); ctx!.fill();
    for (const s of [-1, 1]) { // faixas laterais acesas
      ctx!.strokeStyle = "rgba(255,150,70,.75)"; ctx!.lineWidth = 2.2; ctx!.shadowColor = "rgba(255,120,40,.9)"; ctx!.shadowBlur = 10;
      ctx!.beginPath(); ctx!.moveTo(cx + s * topHalf, hz); ctx!.lineTo(cx + s * botHalf, H); ctx!.stroke(); ctx!.shadowBlur = 0;
    }
    const N = 11;
    for (let i = 0; i < N; i++) { // tracejado do meio, correndo em direção à câmera
      const z0 = ((i + dash) % N) / N, z1 = z0 + 0.5 / N;
      const y0 = hz + (H - hz) * z0 * z0, y1 = hz + (H - hz) * Math.min(1, z1) ** 2;
      const half = (q: number) => (topHalf + (botHalf - topHalf) * q * q) * 0.035; // largura proporcional à da pista
      const w0 = half(z0), w1 = half(Math.min(1, z1));
      ctx!.fillStyle = `rgba(255,236,200,${0.15 + z0 * 0.7})`;
      ctx!.beginPath(); ctx!.moveTo(cx - w0, y0); ctx!.lineTo(cx + w0, y0); ctx!.lineTo(cx + w1, y1); ctx!.lineTo(cx - w1, y1); ctx!.closePath(); ctx!.fill();
    }
    // Carros flutuando em primeiro plano durante o carregamento, com câmera baixa e luz cinematográfica.
    if (mode === "loading") {
      const drawFloatCar = (x: number, y: number, scale: number, alpha: number, tilt: number) => {
        ctx!.save(); ctx!.translate(x, y + Math.sin(t * 1.7 + tilt) * 7 * scale); ctx!.rotate(tilt * 0.025); ctx!.scale(scale, scale); ctx!.globalAlpha = alpha;
        ctx!.shadowColor = "rgba(255,105,85,.55)"; ctx!.shadowBlur = 28;
        const body = ctx!.createLinearGradient(0, -58, 0, 52); body.addColorStop(0, "#f4a0a0"); body.addColorStop(.35, "#b93643"); body.addColorStop(1, "#45131d");
        ctx!.fillStyle = body; ctx!.beginPath(); ctx!.moveTo(-100, 28); ctx!.lineTo(-86, -8); ctx!.quadraticCurveTo(-70, -42, -40, -49); ctx!.lineTo(40, -49); ctx!.quadraticCurveTo(70, -42, 86, -8); ctx!.lineTo(100, 28); ctx!.quadraticCurveTo(103, 48, 78, 51); ctx!.lineTo(-78, 51); ctx!.quadraticCurveTo(-103, 48, -100, 28); ctx!.closePath(); ctx!.fill();
        ctx!.shadowBlur = 0; ctx!.fillStyle = "#170e15"; ctx!.beginPath(); ctx!.moveTo(-61,-28); ctx!.quadraticCurveTo(-48,-48,-27,-48); ctx!.lineTo(27,-48); ctx!.quadraticCurveTo(48,-48,61,-28); ctx!.lineTo(47,-9); ctx!.lineTo(-47,-9); ctx!.closePath(); ctx!.fill();
        const glass = ctx!.createLinearGradient(0,-45,0,-10); glass.addColorStop(0,"#a9c5d1"); glass.addColorStop(1,"#263b4d"); ctx!.fillStyle=glass; ctx!.beginPath(); ctx!.moveTo(-52,-28);ctx!.lineTo(-25,-43);ctx!.lineTo(25,-43);ctx!.lineTo(52,-28);ctx!.lineTo(43,-13);ctx!.lineTo(-43,-13);ctx!.closePath();ctx!.fill();
        ctx!.fillStyle="#fff2d4"; ctx!.shadowColor="#ffd9aa"; ctx!.shadowBlur=22; ctx!.beginPath();ctx!.moveTo(-91,13);ctx!.lineTo(-55,4);ctx!.lineTo(-47,18);ctx!.lineTo(-86,26);ctx!.closePath();ctx!.fill();ctx!.beginPath();ctx!.moveTo(91,13);ctx!.lineTo(55,4);ctx!.lineTo(47,18);ctx!.lineTo(86,26);ctx!.closePath();ctx!.fill();
        ctx!.shadowBlur=0;ctx!.fillStyle="#0e0d12";ctx!.fillRect(-38,34,76,7);ctx!.fillStyle="#f4bd70";ctx!.fillRect(-12,31,24,3);
        ctx!.restore();
      };
      const bob = Math.sin(t * 1.7) * 5;
      drawFloatCar(W * .5, H * .73 + bob, Math.min(W,H) / 520, .96, 0);
      drawFloatCar(W * .17, H * .55, Math.min(W,H) / 980, .35, -1.5);
      drawFloatCar(W * .84, H * .49, Math.min(W,H) / 1120, .24, 1.8);
    }
    // riscos de velocidade
    ctx!.lineCap = "round";
    for (const s of streaks) {
      const x = (1 - s.x) * W * 1.3 - W * 0.15, y = hz * 0.35 + s.y * (H - hz * 0.35), len = s.len * W * (0.6 + energy);
      const gr = ctx!.createLinearGradient(x, 0, x + len, 0); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(1, `rgba(255,220,170,${s.a * (0.5 + energy * 0.6)})`);
      ctx!.strokeStyle = gr; ctx!.lineWidth = 1 + s.y * 2; ctx!.beginPath(); ctx!.moveTo(x, y); ctx!.lineTo(x + len, y); ctx!.stroke();
    }
    // brasas subindo
    ctx!.globalCompositeOperation = "lighter";
    for (const e of embers) {
      const y = ((e.y - t * e.v) % 1 + 1) % 1, x = e.x + Math.sin(t * 0.8 + e.d) * 0.012;
      ctx!.fillStyle = `rgba(255,${150 + Math.floor(e.a * 90)},70,${e.a * 0.8})`; ctx!.beginPath(); ctx!.arc(x * W, y * H, e.r, 0, 6.2832); ctx!.fill();
    }
    ctx!.globalCompositeOperation = "source-over";
  }

  const loop = (now: number) => {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!hidden) {
      energy += (target - energy) * Math.min(1, dt * 2.4);
      t += dt; dash = (dash + dt * (0.45 + energy * 2.4)) % 11;
      for (const s of streaks) { s.x = (s.x + dt * s.v * (0.1 + energy * 0.5)) % 1; }
      draw();
    }
    raf = requestAnimationFrame(loop);
  };
  const vis = () => { hidden = document.hidden; last = performance.now(); };
  document.addEventListener("visibilitychange", vis);
  if (reduced) draw(); else raf = requestAnimationFrame(loop);
  return {
    setMode(m) { mode = m; target = m === "loading" ? 1 : 0; if (reduced) { energy = target; draw(); } },
    destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener("visibilitychange", vis); },
  };
}
