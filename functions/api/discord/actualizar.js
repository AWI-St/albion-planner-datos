// Cloudflare Pages (POST /api/discord/actualizar {id}): alguien se ha apuntado, quitado o movido.
// Si la raid está vinculada a un canal, el bot vuelve a pintar su lista. No hace falta clave: solo
// copia en Discord lo que ya hay en la base de datos.
import { CORS, discord, json, mensajeRaid, preflight, rpc, UUID } from '../../../lib/discord.js';

export const onRequestOptions = preflight;

export async function onRequestPost({ request, env, waitUntil }) {
  let id = '';
  try {
    id = String(JSON.parse(await request.text()).id || '');
  } catch {
    /* nada */
  }
  if (!UUID.test(id)) return json({ error: 'Petición no válida' }, 400, CORS);
  waitUntil(
    (async () => {
      // Un momento de margen: si se apuntan varios a la vez, la última petición ya los ve a todos.
      await new Promise((ok) => setTimeout(ok, 1500));
      const v = await rpc(env, 'bot_ver', { p_id: id }).catch(() => null);
      if (!v || !v.canal || !v.mensaje) return;
      await discord(env, 'PATCH', `/channels/${v.canal}/messages/${v.mensaje}`, mensajeRaid(v)).catch(() => undefined);
    })(),
  );
  return json({ ok: true }, 202, CORS);
}
