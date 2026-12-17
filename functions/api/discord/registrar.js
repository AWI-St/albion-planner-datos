// Cloudflare Pages (GET /api/discord/registrar): da de alta el comando /startraid en Discord.
// Se abre una vez tras poner el token del bot (repetirlo no hace daño).
import { APP_DISCORD, discord, json } from '../../../lib/discord.js';

export async function onRequestGet({ env }) {
  if (!env.DISCORD_BOT_TOKEN) return json({ error: 'Falta DISCORD_BOT_TOKEN' }, 503);
  try {
    await discord(env, 'PUT', `/applications/${APP_DISCORD}/commands`, [
      {
        name: 'startraid',
        description: 'Publica aquí una raid de Albion Planner, con ping y un hilo para apuntarse',
        contexts: [0],
        integration_types: [0],
        options: [
          { type: 4, name: 'codigo', description: 'El número que te da la app (1 a 9999)', required: true, min_value: 1, max_value: 9999 },
          { type: 8, name: 'rol', description: 'Rol al que hacer ping (por ejemplo @CTA)', required: false },
        ],
      },
    ]);
    return json({ ok: true, comando: '/startraid' });
  } catch (e) {
    return json({ error: String(e.message).slice(0, 200) }, 502);
  }
}
