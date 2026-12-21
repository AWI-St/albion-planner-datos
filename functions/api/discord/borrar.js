// Cloudflare Pages (POST /api/discord/borrar): el caller acaba de borrar una raid (o su enlace) que estaba
// en Discord. La base de datos ya la ha puesto en la cola; aquí el bot la recoge y borra la lista y su hilo.
// No hace falta clave: solo hace lo que ya está en la cola (y si no llega, el cron lo hace en un minuto).
import { CORS, json, preflight, procesarBorrados } from '../../../lib/discord.js';

export const onRequestOptions = preflight;

export async function onRequestPost({ env, waitUntil }) {
  waitUntil(procesarBorrados(env, 40).catch(() => undefined));
  return json({ ok: true }, 202, CORS);
}
