import { useEffect, useRef } from "react";
import { readPalette } from "../game/palette";
import { drawShowcase, type ShowCar } from "../game/render";

/** Vitrine animada: mostra um ou mais carros com pele, rodas e efeitos equipados. */
export function Showcase({ cars, cols, className }: { cars: ShowCar[]; cols?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const carsRef = useRef(cars);
  carsRef.current = cars;
  useEffect(() => {
    const el = ref.current, c = el?.getContext("2d");
    if (!el || !c) return;
    const palette = readPalette();
    let raf = 0, w = 0, h = 0;
    const resize = () => { const r = el.getBoundingClientRect(); w = r.width; h = r.height; const dpr = Math.min(window.devicePixelRatio || 1, 2); el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); c.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    const t0 = performance.now();
    const loop = (t: number) => { if (w > 0 && h > 0) drawShowcase(c, w, h, palette, (t - t0) / 1000, carsRef.current, cols ?? carsRef.current.length); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [cols]);
  return <canvas ref={ref} className={className ?? "showcase"} aria-hidden="true" />;
}
