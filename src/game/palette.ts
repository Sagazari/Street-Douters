import { paletteNames, type Palette } from "./render";
/** Lê as cores da cena (variáveis CSS --scene-*). Só no navegador. */
export function readPalette(): Palette {
  const styles = getComputedStyle(document.documentElement);
  return Object.fromEntries(paletteNames.map((n) => [n, styles.getPropertyValue(`--scene-${n}`).trim()])) as Palette;
}
