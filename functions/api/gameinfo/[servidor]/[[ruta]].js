// Cloudflare Pages (/api/gameinfo/<servidor>/<ruta>): la API pública de Albion (jugadores, gremios,
// kills y batallas) para la versión web de la app, que no puede llamarla directamente porque Albion
// no lo permite desde otra web. Solo lectura y solo las rutas que usa la app.

const SERVIDORES = {
  europa: 'https://gameinfo-ams.albiononline.com/api/gameinfo',
  america: 'https://gameinfo.albiononline.com/api/gameinfo',
  asia: 'https://gameinfo-sgp.albiononline.com/api/gameinfo',
};
const RUTAS = [/^search$/, /^players\/[\w-]{1,64}(\/(kills|deaths|topkills|solokills))?$/, /^guilds\/[\w-]{1,64}$/, /^events$/, /^events\/battle\/\d{1,15}$/, /^battles$/];
const PARAMS = new Set(['q', 'guildId', 'offset', 'limit', 'sort']);

const json = (status, datos) => new Response(JSON.stringify(datos), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function onRequestGet({ params, request }) {
  const base = SERVIDORES[params.servidor];
  const ruta = [].concat(params.ruta || []).join('/');
  if (!base || !RUTAS.some((r) => r.test(ruta))) return json(404, { error: 'Ruta no válida' });
  const entrada = new URL(request.url).searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of entrada) if (PARAMS.has(k) && v.length <= 100) q.set(k, v);
  let r;
  try {
    r = await fetch(`${base}/${ruta}${q.size ? `?${q}` : ''}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  } catch {
    return json(502, { error: 'Albion no contesta' });
  }
  return new Response(r.body, {
    status: r.status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': r.ok ? 'public, max-age=60' : 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
