import { useEffect, useRef } from "react";
import { readPalette } from "../game/palette";
import { drawShowcase, type ShowCar } from "../game/render";

/** Vitrine animada: mostra um ou mais carros com pele, rodas e efeitos. Com `interactive`, arraste para girar o carro (frente, lados e traseira). */
export function Showcase({ cars, cols, className, interactive = false, staticRender = false }: { cars: ShowCar[]; cols?: number; className?: string; interactive?: boolean; staticRender?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const carsRef = useRef(cars);
  carsRef.current = cars;
  const spin = useRef({ angle: 0, vel: 0, drag: false, lastX: 0, lastT: 0, idleSince: 0 });
  useEffect(() => {
    const el = ref.current, c = el?.getContext("2d");
    if (!el || !c) return;
    const palette = readPalette();
    let raf = 0, w = 0, h = 0, prev = performance.now();
    const resize = () => { const r = el.getBoundingClientRect(); w = r.width; h = r.height; const dpr = Math.min(window.devicePixelRatio || 1, 2); el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); c.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const ro = new ResizeObserver(() => { resize(); if (staticRender) renderOnce(performance.now()); }); ro.observe(el); resize();
    const t0 = performance.now();
    const st = spin.current;
    const down = (e: PointerEvent) => { st.drag = true; st.lastX = e.clientX; st.vel = 0; el.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => { if (!st.drag) return; const dx = e.clientX - st.lastX; st.lastX = e.clientX; st.angle += dx * 0.012; st.vel = dx * 0.012 * 60; st.idleSince = performance.now(); };
    const up = () => { st.drag = false; st.idleSince = performance.now(); };
    if (interactive) { el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up); }
    const renderOnce = (t: number) => {
      if (w > 0 && h > 0) drawShowcase(c, w, h, palette, (t - t0) / 1000, carsRef.current, cols ?? carsRef.current.length, st.angle);
    };
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - prev) / 1000); prev = t;
      if (interactive && !st.drag) {
        st.angle += st.vel * dt; st.vel *= Math.exp(-3 * dt); // inércia depois de soltar
        if (t - st.idleSince > 2500) st.angle += 0.45 * dt; // parado: gira devagar sozinho
      } else if (!interactive) st.angle = Math.sin((t - t0) / 1800) * 0.25;
      if (w > 0 && h > 0) drawShowcase(c, w, h, palette, (t - t0) / 1000, carsRef.current, cols ?? carsRef.current.length, st.angle);
      raf = requestAnimationFrame(loop);
    };
    if (staticRender) renderOnce(performance.now()); else raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
  }, [cols, interactive, staticRender, cars[0]?.look.car, cars[0]?.look.skin, cars[0]?.look.wheels, cars[0]?.look.effect]);
  return <canvas ref={ref} className={`${className ?? "showcase"} ${interactive ? "interactive" : ""}`} aria-label={interactive ? "Arraste para girar o carro" : undefined} aria-hidden={interactive ? undefined : true} />;
}
