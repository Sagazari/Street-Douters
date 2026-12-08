/* Street Detours: guarda no aparelho os arquivos que não mudam (scripts com hash, imagens, música, fontes).
   Páginas e dados NUNCA passam por aqui: o jogo e as contas sempre vêm da rede. */
const CACHE = "sd-assets-v1";
const MAX_ENTRIES = 120;
const isStatic = (url) =>
  url.origin === self.location.origin
    ? /^\/(assets\/|audio\/|brand\/|sounds\/|icon-\d+\.png$|apple-touch-icon\.png$|favicon\.png$)/.test(url.pathname)
    : url.hostname === "fonts.gstatic.com" || url.hostname === "fonts.googleapis.com";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("sd-assets-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_ENTRIES; i++) await cache.delete(keys[i]);
}

/** O <audio> pede o arquivo em pedaços (Range): responde do cache com 206 para tocar sem rede. */
async function sliceRange(hit, range) {
  const buf = await hit.clone().arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  const total = buf.byteLength;
  let start = m && m[1] ? Number(m[1]) : 0;
  let end = m && m[2] ? Number(m[2]) : total - 1;
  if (!(start <= end) || start >= total) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + total } });
  end = Math.min(end, total - 1);
  return new Response(buf.slice(start, end + 1), { status: 206, headers: { "Content-Type": hit.headers.get("Content-Type") || "audio/mpeg", "Content-Range": "bytes " + start + "-" + end + "/" + total, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" } });
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (!isStatic(url)) return;
  const range = req.headers.get("range");
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(url.href);
    if (hit) return range ? sliceRange(hit, range) : hit;
    if (range) return fetch(req); // ainda não guardado: o áudio em partes vem da rede
    const res = await fetch(req);
    if (res.ok && (res.type === "basic" || res.type === "cors")) { cache.put(req, res.clone()).then(() => trim(cache)).catch(() => undefined); }
    return res;
  })());
});
