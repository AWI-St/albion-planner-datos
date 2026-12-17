// Cloudflare: sirve las páginas fijas de web/ y, en /api/jugador, comprueba si un nombre existe en
// Albion. La página de apuntarse no puede preguntarle a Albion directamente (su API no lo permite
// desde otra web), así que pregunta aquí. Solo lectura, sin guardar nada.
//
//   GET /api/jugador?nombre=Pepe  ->  { "encontrado": true, "servidores": ["europa"] }
//                                     { "encontrado": false, "error": true }  si Albion no contesta

const SERVIDORES = {
  europa: 'https://gameinfo-ams.albiononline.com/api/gameinfo',
  america: 'https://gameinfo.albiononline.com/api/gameinfo',
  asia: 'https://gameinfo-sgp.albiononline.com/api/gameinfo',
};

const json = (datos, segundos = 0) =>
  new Response(JSON.stringify(datos), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': segundos ? `public, max-age=${segundos}` : 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });

async function buscar(base, nombre) {
  const r = await fetch(`${base}/search?q=${encodeURIComponent(nombre)}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) throw new Error(`Albion ${r.status}`);
  const d = await r.json();
  const n = nombre.toLowerCase();
  return (d.players || []).some((p) => String(p.Name || '').toLowerCase() === n);
}

async function jugador(url, ctx) {
  const nombre = (url.searchParams.get('nombre') || '').trim();
  // Los nombres de Albion: letras y números, hasta 16 (se deja margen).
  if (!/^[A-Za-z0-9_]{2,32}$/.test(nombre)) return json({ encontrado: false });

  const cache = caches.default;
  const clave = new Request(`https://cache.local/jugador/${nombre.toLowerCase()}`);
  const guardado = await cache.match(clave);
  if (guardado) return guardado;

  const res = await Promise.allSettled(Object.entries(SERVIDORES).map(([id, base]) => buscar(base, nombre).then((ok) => (ok ? id : null))));
  const servidores = res.filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value);
  const error = !servidores.length && res.some((r) => r.status === 'rejected');
  const resp = json(error ? { encontrado: false, error: true } : { encontrado: servidores.length > 0, servidores }, error ? 0 : 600);
  if (!error) ctx.waitUntil(cache.put(clave, resp.clone()));
  return resp;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/api/jugador' && req.method === 'GET') {
      try {
        return await jugador(url, ctx);
      } catch {
        return json({ encontrado: false, error: true });
      }
    }
    if (url.pathname.startsWith('/api/')) return new Response('No encontrado', { status: 404 });
    return env.ASSETS.fetch(req);
  },
};
