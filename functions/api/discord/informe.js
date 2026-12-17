// Cloudflare Pages (POST /api/discord/informe {id, clave}): publica el enlace al informe web de una raid
// en el canal de Discord al que está vinculada. Solo con la clave del informe.
import { CORS, discord, json, preflight, rpc, UUID, WEB } from '../../../lib/discord.js';

export const onRequestOptions = preflight;

export async function onRequestPost({ request, env }) {
  let d = {};
  try {
    d = JSON.parse(await request.text());
  } catch {
    /* nada */
  }
  const id = String(d.id || '');
  const clave = String(d.clave || '');
  if (!UUID.test(id) || !/^[0-9a-f]{48}$/i.test(clave)) return json({ error: 'Petición no válida' }, 400, CORS);
  const i = await rpc(env, 'bot_informe', { p_id: id, p_clave: clave }).catch(() => null);
  if (!i || !i.canal) return json({ error: 'La raid no está vinculada a ningún canal de Discord' }, 404, CORS);
  const url = `${WEB}/informe/#${id}.${clave}`;
  try {
    await discord(env, 'POST', `/channels/${i.canal}/messages`, {
      content: `📋 Informe de **${String(i.titulo || 'la raid').replace(/[*_~`|<@]/g, '')}**${i.reparto === 'split' ? ' · split de loot' : ' · reequipo'}`,
      components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Ver informe', url }] }],
      allowed_mentions: { parse: [] },
    });
  } catch {
    return json({ error: 'Discord no deja publicar en ese canal' }, 502, CORS);
  }
  return json({ ok: true }, 200, CORS);
}
