// Tela cheia + horizontal (o jogo online é jogado "de lado").
type Orient = { lock?: (o: string) => Promise<void>; unlock?: () => void };
export async function enterLandscape(el?: Element | null) {
  try { await (el ?? document.documentElement).requestFullscreen?.(); } catch { /* o navegador pode negar */ }
  try { await (screen.orientation as unknown as Orient | undefined)?.lock?.("landscape"); } catch { /* iOS/desktop não bloqueiam */ }
}
export async function leaveLandscape() {
  try { (screen.orientation as unknown as Orient | undefined)?.unlock?.(); } catch { /* ignore */ }
  try { if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* ignore */ }
}
