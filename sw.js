// Descifra en el teléfono los archivos del índice. En GitHub solo hay bloques cifrados (d/<nombre>).
const BASE = new URL('./', self.location).pathname, A = BASE + 'a/', CAJA = 'leadwise-indice-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const llave = () => new Promise((ok, no) => { const r = indexedDB.open('leadwise-indice', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => no(r.error);
  r.onsuccess = () => { const q = r.result.transaction('k').objectStore('k').get('llave'); q.onsuccess = () => { r.result.close(); ok(q.result) }; q.onerror = () => no(q.error) } });
const abre = (k, b, n) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: new TextEncoder().encode(n) }, k, b.slice(12));

let lista = null, cuando = 0, pide = null;
const traeLista = k => {
  if (lista && Date.now() - cuando < 60000) return lista;
  return pide ??= (async () => {
    const caja = await caches.open(CAJA); let r;
    try { r = await fetch(BASE + 'd/lista', { cache: 'no-cache' }); if (!r.ok) throw 0; await caja.put(BASE + 'd/lista', r.clone()) } catch { r = await caja.match(BASE + 'd/lista') }
    if (!r) throw Error('sin red');
    lista = JSON.parse(new TextDecoder().decode(await abre(k, await r.arrayBuffer(), 'lista'))); cuando = Date.now();
    const vivos = new Set(Object.values(lista).map(x => x[0]));
    for (const q of await caja.keys()) { const n = q.url.split('/d/')[1]; if (n !== 'lista' && !vivos.has(n)) caja.delete(q) }
    return lista;
  })().finally(() => { pide = null });
};
const ultimos = new Map(); // los videos se piden por pedazos: se guardan descifrados los 3 más recientes
const traeBloque = (k, n) => {
  if (ultimos.has(n)) return ultimos.get(n);
  const p = (async () => {
    const caja = await caches.open(CAJA), u = BASE + 'd/' + n; let r = await caja.match(u);
    if (!r) { r = await fetch(u); if (!r.ok) throw Error('sin red'); if (+r.headers.get('content-length') < 8e6) caja.put(u, r.clone()).catch(() => {}) }
    return abre(k, await r.arrayBuffer(), n);
  })();
  ultimos.set(n, p); p.catch(() => ultimos.delete(n)); if (ultimos.size > 3) ultimos.delete(ultimos.keys().next().value);
  return p;
};
const aviso = (t, s) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LeadWise</title><body style="font:500 20px/1.4 system-ui;margin:0;min-height:100svh;display:grid;place-items:center;text-align:center;background:#0b1526;color:#fff"><p>${t}<br><a style="color:#9BBBE0" href="${A}">Ir al índice</a>`, { status: s, headers: { 'content-type': 'text/html;charset=utf-8' } });

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || !u.pathname.startsWith(A) || e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const pagina = e.request.mode === 'navigate'; let ruta = ''; try { ruta = decodeURIComponent(u.pathname.slice(A.length)).normalize('NFC') } catch {}
    const entrada = () => Response.redirect(BASE + (ruta ? '?ir=' + encodeURIComponent(ruta) : ''), 302);
    const k = await llave().catch(() => null); if (!k) return pagina ? entrada() : new Response('', { status: 403 });
    try {
      const x = (await traeLista(k))[ruta];
      if (!x) return pagina ? aviso('Este archivo solo está en la Mac.', 404) : new Response('', { status: 404 });
      const b = await traeBloque(k, x[0]), h = { 'content-type': x[1], 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
      const g = /^bytes=(\d*)-(\d*)$/.exec(e.request.headers.get('range') || '');
      if (g && (g[1] || g[2])) {
        const t = b.byteLength, i = g[1] ? +g[1] : Math.max(0, t - g[2]), f = g[1] && g[2] ? Math.min(+g[2], t - 1) : t - 1;
        if (i >= t || f < i) return new Response('', { status: 416, headers: { 'content-range': 'bytes */' + t } });
        return new Response(b.slice(i, f + 1), { status: 206, headers: { ...h, 'content-range': `bytes ${i}-${f}/${t}`, 'content-length': String(f - i + 1) } });
      }
      return new Response(b, { headers: h });
    } catch (x) {
      if (x && x.name === 'OperationError') return pagina ? entrada() : new Response('', { status: 403 }); // cambió la contraseña
      return pagina ? aviso('No hay conexión.', 503) : new Response('', { status: 503 });
    }
  })());
});
