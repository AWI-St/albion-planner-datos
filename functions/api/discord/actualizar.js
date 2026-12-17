// Cloudflare Pages (POST /api/discord/actualizar {id}): alguien se ha apuntado, quitado o movido, o la
// raid ha empezado o terminado. Si está en Discord, el bot vuelve a pintar su lista y, si ha cambiado
// el estado, lo dice en el hilo. No hace falta clave: solo copia en Discord lo que ya hay en la base de datos.
import { anunciar, CORS, json, pintar, preflight, rpc, UUID } from '../../../lib/discord.js';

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
      if (!v || !v.canal || !(v.mensajes || []).length) return;
      await pintar(env, v).catch(() => undefined);
      await anunciar(env, v).catch(() => undefined);
    })(),
  );
  return json({ ok: true }, 202, CORS);
}
