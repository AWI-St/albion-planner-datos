// Cloudflare Pages (POST /api/discord): los comandos de barra del bot de Discord.
// En el Discord Developer Portal, «Interactions Endpoint URL» = https://albion-planner.pages.dev/api/discord
//
//   /startraid <código>  vincula al canal (o hilo) la raid cuyo código enseña la app. El bot pone ahí la
//                        lista de roles y la mantiene al día; avisa antes de la raid y publica el informe.
import { discord, editarRespuesta, mensajeRaid, rpc } from '../../../lib/discord.js';

const hex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));

async function firmaValida(request, cuerpo, clavePublica) {
  const firma = request.headers.get('X-Signature-Ed25519');
  const tiempo = request.headers.get('X-Signature-Timestamp');
  if (!firma || !tiempo || !clavePublica) return false;
  const datos = new TextEncoder().encode(tiempo + cuerpo);
  for (const alg of [{ name: 'Ed25519' }, { name: 'NODE-ED25519', namedCurve: 'NODE-ED25519' }]) {
    try {
      const k = await crypto.subtle.importKey('raw', hex(clavePublica), alg, false, ['verify']);
      return await crypto.subtle.verify(alg.name, k, hex(firma), datos);
    } catch {
      /* el otro nombre del algoritmo */
    }
  }
  return false;
}

const responder = (d) => new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } });
const SOLO_TU = 64; // mensaje que solo ve quien escribió el comando

export async function onRequestPost({ request, env, waitUntil }) {
  const cuerpo = await request.text();
  if (!(await firmaValida(request, cuerpo, env.DISCORD_CLAVE_PUBLICA))) return new Response('Firma no válida', { status: 401 });
  const i = JSON.parse(cuerpo);
  if (i.type === 1) return responder({ type: 1 }); // Discord comprueba que estamos vivos

  if (i.type === 2 && i.data && i.data.name === 'startraid') {
    const codigo = Number((i.data.options || []).find((o) => o.name === 'codigo')?.value);
    const usuario = (i.member && i.member.user && i.member.user.id) || (i.user && i.user.id);
    const canal = i.channel_id;
    const nombreCanal = i.channel && i.channel.name ? `#${i.channel.name}` : 'un canal de Discord';
    waitUntil(
      (async () => {
        try {
          const v = await rpc(env, 'bot_vincular', { p_codigo: codigo, p_canal: canal, p_canal_nombre: nombreCanal, p_discord: usuario });
          if (!v || v.error) return void (await editarRespuesta(i.token, { content: (v && v.error) || 'No se pudo vincular.' }));
          let m;
          try {
            m = await discord(env, 'POST', `/channels/${canal}/messages`, mensajeRaid(v));
          } catch (e) {
            const sinPermiso = e.estado === 403 || e.estado === 50001;
            return void (await editarRespuesta(i.token, {
              content: sinPermiso
                ? 'No puedo escribir aquí. Dale al bot permiso para ver el canal, enviar mensajes (también en hilos) e insertar enlaces.'
                : 'Discord no me deja publicar ahora mismo. Prueba otra vez en un momento.',
            }));
          }
          await rpc(env, 'bot_guardar_mensaje', { p_id: v.id, p_canal: canal, p_mensaje: m.id });
          await editarRespuesta(i.token, {
            content: `Hecho: «${(v.datos && v.datos.nombre) || 'la raid'}» queda vinculada a ${nombreCanal}. La lista se actualiza sola, aviso 15 minutos antes si tiene hora y el informe saldrá aquí.`,
          });
        } catch {
          await editarRespuesta(i.token, { content: 'Algo ha fallado. Prueba otra vez en un momento.' });
        }
      })(),
    );
    return responder({ type: 5, data: { flags: SOLO_TU } }); // «pensando…» mientras tanto
  }
  return responder({ type: 4, data: { content: 'No conozco ese comando.', flags: SOLO_TU } });
}
