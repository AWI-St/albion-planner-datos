// Cloudflare Pages (POST /api/opinion): «Enviar opinión» de la app. Lo reenvía a un canal de Discord
// (webhook en la variable DISCORD_OPINIONES). Una opinión por minuto y por conexión.
import { CORS, json, preflight } from '../../lib/discord.js';

export const onRequestOptions = preflight;

export async function onRequestPost({ request, env }) {
  if (!env.DISCORD_OPINIONES) return json({ error: 'Las opiniones aún no están activadas' }, 503, CORS);
  let d;
  try {
    d = JSON.parse(await request.text());
  } catch {
    return json({ error: 'Petición no válida' }, 400, CORS);
  }
  const texto = String(d.texto || '').trim().slice(0, 1500);
  if (texto.length < 3) return json({ error: 'Escribe algo más' }, 400, CORS);
  const ip = request.headers.get('CF-Connecting-IP') || 'x';
  const cache = caches.default;
  const llave = new Request(`https://limite.albion/opinion/${encodeURIComponent(ip)}`);
  if (await cache.match(llave)) return json({ error: 'Espera un minuto antes de mandar otra' }, 429, CORS);
  await cache.put(llave, new Response('1', { headers: { 'Cache-Control': 'max-age=60' } }));
  const extra = [d.version && `v${String(d.version).slice(0, 20)}`, d.plataforma && String(d.plataforma).slice(0, 40), d.pantalla && String(d.pantalla).slice(0, 40)]
    .filter(Boolean)
    .join(' · ');
  const contacto = String(d.contacto || '').trim().slice(0, 80);
  const r = await fetch(env.DISCORD_OPINIONES, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'Opiniones · Albion Planner',
      allowed_mentions: { parse: [] },
      embeds: [{ description: texto, color: 0xffb547, footer: { text: [extra, contacto && `Contacto: ${contacto}`].filter(Boolean).join(' · ') || 'Albion Planner' } }],
    }),
  });
  if (!r.ok) return json({ error: 'No se pudo enviar. Prueba más tarde.' }, 502, CORS);
  return json({ ok: true }, 200, CORS);
}
