// Preparação do jogo na abertura. Na PRIMEIRA vez baixa e guarda os recursos (Service Worker + Cache Storage);
// nas próximas, tudo já está no aparelho e a barra anda rápido.
import { firebaseConfigured, realtimeConfigured } from "../lib/firebase-config";
import { getState, subscribe } from "../lib/store";

export const BOOT_KEY = "street-detours-boot-v1";
export const ASSET_CACHE = "sd-assets-v1";
/** Recursos fixos guardados na primeira abertura (os arquivos com hash em /assets/ o service worker guarda sozinho). */
export const CORE_ASSETS = ["/brand/street-detours-official.png", "/audio/intro-theme.mp3", "/icon-192.png", "/icon-512.png", "/manifest.webmanifest"];

export const isFirstRun = (): boolean => { try { return localStorage.getItem(BOOT_KEY) === null; } catch { return false; } };
export const markPrepared = () => { try { localStorage.setItem(BOOT_KEY, JSON.stringify({ v: 1, at: Date.now() })); } catch { /* storage indisponível */ } };

export type Task = { id: string; label: string; weight: number; run: (report: (fraction: number) => void) => Promise<void> };
const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | undefined> => Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);

/** Registra o service worker (cache dos recursos). Seguro de chamar várias vezes. */
export async function registerWorker(): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !window.isSecureContext) return false;
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await withTimeout(navigator.serviceWorker.ready, 4000);
    return true;
  } catch { return false; }
}

/** Baixa um arquivo mostrando o andamento e guarda no cache do aparelho. */
async function fetchAndStore(url: string, report: (f: number) => void): Promise<void> {
  const res = await fetch(url, { cache: "force-cache" });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const copy = res.clone();
  const total = Number(res.headers.get("content-length") ?? 0);
  if (res.body && total > 0) {
    const reader = res.body.getReader();
    let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; got += value.byteLength; report(Math.min(1, got / total)); }
  } else await res.arrayBuffer();
  report(1);
  if ("caches" in window) { try { await (await caches.open(ASSET_CACHE)).put(url, copy); } catch { /* cota cheia: segue sem guardar */ } }
}

function waitForAccount(maxMs: number): Promise<void> {
  return new Promise((resolve) => {
    let off = () => undefined as void, t = 0;
    const done = () => { off(); clearTimeout(t); resolve(); };
    const check = () => { if (!getState().authLoading) done(); };
    off = subscribe(check) as unknown as () => void;
    t = window.setTimeout(done, maxMs);
    setTimeout(check, 300); // dá tempo do login começar antes de olhar
  });
}

export function buildTasks(firstRun: boolean): Task[] {
  const tasks: Task[] = [];
  tasks.push({
    id: "graphics", label: "Acordando o motor gráfico", weight: 2,
    run: async (report) => {
      report(0.1);
      await withTimeout(document.fonts?.ready ?? Promise.resolve(), 3000);
      report(0.5);
      await new Promise<void>((resolve) => { const img = new Image(); img.onload = img.onerror = () => resolve(); img.src = "/brand/street-detours-official.png"; });
      report(1);
    },
  });
  if (firstRun) {
    tasks.push({
      id: "cache", label: "Guardando recursos no aparelho", weight: 5,
      run: async (report) => {
        await registerWorker();
        let done = 0;
        for (const url of CORE_ASSETS) {
          try { await fetchAndStore(url, (f) => report((done + f) / CORE_ASSETS.length)); } catch { /* um arquivo falhar não trava a abertura */ }
          done++; report(done / CORE_ASSETS.length);
        }
      },
    });
  } else {
    tasks.push({ id: "cache", label: "Conferindo os recursos guardados", weight: 1, run: async (report) => { await registerWorker(); report(1); } });
  }
  tasks.push({
    id: "game", label: "Montando a garagem e a pista", weight: 3,
    run: async (report) => {
      const mods = [() => import("../game/engine"), () => import("../game/render"), () => import("../game/cars"), () => import("../game/cosmetics"), () => import("../game/progress"), () => import("../game/match")];
      for (let i = 0; i < mods.length; i++) { try { await (mods[i] as () => Promise<unknown>)(); } catch { /* segue */ } report((i + 1) / (mods.length + 1)); }
      report(1);
    },
  });
  tasks.push({
    id: "account", label: "Conectando à sua conta", weight: 3,
    run: async (report) => {
      report(0.1);
      if (firebaseConfigured()) {
        try { await withTimeout(Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/firestore"), realtimeConfigured() ? import("firebase/database") : Promise.resolve(null)]), 8000); } catch { /* sem rede: o jogo abre como convidado */ }
        report(0.6);
        await waitForAccount(6000);
      }
      report(1);
    },
  });
  return tasks;
}

/** Executa tudo em sequência e avisa o andamento (0 a 1) e o texto atual. */
export async function runBoot(firstRun: boolean, onProgress: (fraction: number, label: string) => void): Promise<void> {
  const tasks = buildTasks(firstRun);
  const total = tasks.reduce((s, t) => s + t.weight, 0);
  let doneWeight = 0;
  for (const t of tasks) {
    onProgress(doneWeight / total, t.label);
    try {
      await withTimeout(t.run((f) => onProgress((doneWeight + t.weight * Math.max(0, Math.min(1, f))) / total, t.label)), 15000);
    } catch { /* tarefa falhou: o jogo ainda abre */ }
    doneWeight += t.weight;
    onProgress(doneWeight / total, t.label);
  }
  if (firstRun) markPrepared();
}
