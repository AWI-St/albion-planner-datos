// Cloudflare Pages (POST /api/discord/avisar): Supabase la llama cada minuto si alguna raid vinculada
// empieza en 15 minutos o menos. Cada raid se avisa una sola vez (la base de datos la marca).
import { discord, json, rpc } from '../../../lib/discord.js';

export async function onRequestPost({ env }) {
  const raids = await rpc(env, 'bot_avisos', {}).catch(() => []);
  for (const v of raids || []) {
    const hora = Math.floor(Date.parse(v.datos.hora) / 1000);
    const ids = (v.discord_ids || []).slice(0, 90);
    const menciones = ids.map((x) => `<@${x}>`).join(' ');
    const libres = (v.datos.builds || []).reduce((n, b) => n + Math.max(1, b.cantidad || 1), 0) - (v.apuntados || []).length;
    await discord(env, 'POST', `/channels/${v.canal}/messages`, {
      content: `⏰ **${String(v.datos.nombre || 'La raid').replace(/[*_~`|<@]/g, '')}** empieza <t:${hora}:R>.${libres > 0 ? ` Quedan ${libres} sitios libres.` : ''}${menciones ? `\n${menciones}` : ''}`,
      allowed_mentions: { users: ids },
      message_reference: v.mensaje ? { message_id: v.mensaje, fail_if_not_exists: false } : undefined,
    }).catch(() => undefined);
  }
  return json({ avisadas: (raids || []).length });
}
