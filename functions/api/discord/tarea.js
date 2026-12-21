// Cloudflare Pages (POST /api/discord/tarea): Supabase la llama cada minuto si hay algo que hacer.
//  - Aviso 15 minutos antes de la salida, en el hilo, mencionando a los apuntados con Discord.
//  - 5 horas después de iniciar una raid, si nadie ha publicado el informe, pone el último en el hilo.
//  - Quita de Discord las raids borradas que quedaron en la cola.
// Cada aviso o informe sale una sola vez (la base de datos los marca).
import { discord, horaUtc, huecos, json, limpio, procesarBorrados, rpc, WEB } from '../../../lib/discord.js';
import { comprobarBajas } from '../../../lib/registro.js';

// Cloudflare deja unas 50 peticiones por llamada: se para antes.
const MAXIMO = 44;


export async function onRequestPost({ env }) {
  // Como mucho una vez cada 30 segundos (cualquiera puede llamar a esta dirección).
  const cache = caches.default;
  const llave = new Request(`${WEB}/api/discord/tarea-ultima`);
  if (await cache.match(llave)) return json({ ok: true, repetida: true });
  await cache.put(llave, new Response('1', { headers: { 'Cache-Control': 'max-age=30' } }));

  let gastadas = 1;
  const t = await rpc(env, 'bot_tareas', {}).catch(() => null);
  if (!t) return json({ error: 'Supabase' }, 502);

  for (const v of t.avisos || []) {
    if (gastadas > MAXIMO) break;
    const d = v.datos || {};
    const ids = [...new Set([...(v.apuntados || []), ...(v.candidatos || [])].map((a) => a.discord).filter(Boolean))].slice(0, 90);
    const libres = huecos(v).filter((h) => !h.quien).length;
    const hora = Math.floor(Date.parse(d.hora) / 1000);
    gastadas++;
    await discord(env, 'POST', `/channels/${v.hilo || v.canal}/messages`, {
      content:
        `⏰ **${limpio(d.nombre || 'La raid')}** sale <t:${hora}:R> (${horaUtc(d.hora)})${d.lugar ? ` desde **${limpio(d.lugar)}**` : ''}.` +
        `${libres > 0 ? ` Quedan ${libres} roles por repartir.` : ''}${ids.length ? `\n${ids.map((x) => `<@${x}>`).join(' ')}` : ''}`,
      allowed_mentions: { users: ids },
    }).catch(() => undefined);
  }

  for (const r of t.informes || []) {
    if (gastadas > MAXIMO) break;
    gastadas++;
    const [id, clave] = String(r.informe || '').split('.');
    await discord(
      env,
      'POST',
      `/channels/${r.canal}/messages`,
      id && clave
        ? {
            content: `📋 Informe de **${limpio(r.titulo || 'la raid')}** (publicado solo: han pasado 5 horas desde que empezó).`,
            components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Ver informe', url: `${WEB}/informe/#${id}.${clave}` }] }],
            allowed_mentions: { parse: [] },
          }
        : {
            content: `📋 Han pasado 5 horas desde que empezó **${limpio(r.titulo || 'la raid')}** y aún no hay informe: el caller puede publicarlo desde la app («Analizar raid»).`,
            allowed_mentions: { parse: [] },
          },
    ).catch(() => undefined);
  }

  // Registro de gremio: quitar el rol a quien ya no está en el gremio (cada 3 horas por gremio).
  if (gastadas < MAXIMO - 5) gastadas += await procesarBorrados(env, MAXIMO - gastadas).catch(() => 0);
  if (gastadas < MAXIMO - 5) gastadas += await comprobarBajas(env, MAXIMO - gastadas).catch(() => 0);

  return json({ avisos: (t.avisos || []).length, informes: (t.informes || []).length });
}
