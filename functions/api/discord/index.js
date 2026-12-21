// Cloudflare Pages (POST /api/discord): comandos y botones del bot de Discord.
// En el Discord Developer Portal, «Interactions Endpoint URL» = https://albion-planner.pages.dev/api/discord
//
//   /startraid <código> [rol]  publica en el canal la raid cuyo código enseña la app, con un ping al rol,
//                              y abre un hilo (si se escribe dentro de un hilo, usa ese) donde se avisa
//                              del estado y sale el informe.
//   Botones: «Apuntarme» (menú con los roles libres o, si el caller los reparte, con lo que puedes
//   llevar: ver lib/reparto.js), «Quitarme» y «Ver mi build».
//   Registro de gremio (/registro-gremio, /registro-panel, /registro-ver, /registro-borrar y el botón
//   «Registrarme»): ver lib/registro.js.
import { anunciar, corta, discord, editarRespuesta, huecos, pintar, rpc, tarjetaBuild, UUID } from '../../../lib/discord.js';
import * as registro from '../../../lib/registro.js';
import { ayuda } from '../../../lib/ayuda.js';
import { elegir, esperandoRol, reparteCaller } from '../../../lib/reparto.js';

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
const SOLO_TU = 64; // mensaje que solo ve quien escribió el comando o pulsó el botón
const HILOS = [10, 11, 12]; // tipos de canal que son hilos

const usuarioDe = (i) => (i.member && i.member.user) || i.user || {};
const nombreDe = (i) => {
  const u = usuarioDe(i);
  return String((i.member && i.member.nick) || u.global_name || u.username || 'Jugador').slice(0, 32);
};
const fechaHilo = (iso) =>
  new Date(iso).toLocaleString('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' UTC';

const SIN_PERMISO =
  'No puedo escribir aquí. Dale al bot permiso para ver el canal, enviar mensajes, crear hilos públicos, enviar mensajes en hilos, insertar enlaces ' +
  'y mencionar roles.';

async function startraid(env, i) {
  const opcion = (n) => (i.data.options || []).find((o) => o.name === n)?.value;
  const codigo = Number(opcion('codigo'));
  const rol = opcion('rol') ? String(opcion('rol')) : null;
  const usuario = usuarioDe(i).id;
  const canal = i.channel_id;
  const esHilo = HILOS.includes(i.channel && i.channel.type);
  const nombreCanal = i.channel && i.channel.name ? `#${i.channel.name}` : 'un canal de Discord';
  try {
    const v = await rpc(env, 'bot_vincular', { p_codigo: codigo, p_canal: canal, p_canal_nombre: nombreCanal, p_discord: usuario, p_rol: rol, p_hilo: esHilo ? canal : null });
    if (!v || v.error) return void (await editarRespuesta(i.token, { content: (v && v.error) || 'No se pudo vincular.' }));
    try {
      await pintar(env, v, true);
      if (!esHilo) {
        const d = v.datos || {};
        const hilo = await discord(env, 'POST', `/channels/${canal}/messages/${v.mensajes[0]}/threads`, {
          name: corta(`${d.nombre || 'Raid'}${d.hora ? ` · ${fechaHilo(d.hora)}` : ''}`, 100),
          auto_archive_duration: 1440,
        });
        v.hilo = hilo.id;
        await rpc(env, 'bot_guardar', { p_id: v.id, p_cambios: { hilo: hilo.id } });
      }
      await anunciar(env, v);
    } catch (e) {
      const sinPermiso = e.estado === 403 || e.estado === 50001 || e.estado === 50013;
      return void (await editarRespuesta(i.token, { content: sinPermiso ? SIN_PERMISO : 'Discord no me deja publicar ahora mismo. Prueba otra vez en un momento.' }));
    }
    await editarRespuesta(i.token, {
      content: `Hecho: «${(v.datos && v.datos.nombre) || 'la raid'}» está en ${nombreCanal}${esHilo ? '' : ' con su hilo'}. La lista se actualiza sola; en el hilo se avisa 15 minutos antes, al iniciarla y al finalizarla, y sale el informe.`,
    });
  } catch {
    await editarRespuesta(i.token, { content: 'Algo ha fallado. Prueba otra vez en un momento.' });
  }
}

/** «Apuntarme»: menú (solo para quien lo pulsa) con los roles libres, por bloques de 25. */
async function menuApuntarse(env, i, id) {
  const v = await rpc(env, 'bot_ver', { p_id: id }).catch(() => null);
  if (!v || !v.canal) return editarRespuesta(i.token, { content: 'Esta raid ya no está en Discord.' });
  if (!v.abierta) return editarRespuesta(i.token, { content: 'Las inscripciones están cerradas.' });
  if (reparteCaller(v)) return elegir(env, i, { accion: 'apu', id, usuario: usuarioDe(i).id, nombre: nombreDe(i) });
  const yo = usuarioDe(i).id;
  const libres = huecos(v).filter((h) => !h.quien || h.quien.discord === yo);
  const opciones = libres.map((h) => ({
    label: corta(`${h.n}. ${h.build.nombre}${h.quien ? ' (el tuyo)' : ''}`, 100),
    description: corta((h.build.piezas || []).join(' · ') || ' ', 100),
    value: h.hueco,
  }));
  const menus = [];
  for (let k = 0; k < opciones.length && menus.length < 4; k += 25)
    menus.push({
      type: 1,
      components: [{ type: 3, custom_id: `sel:${id}:${menus.length}`, placeholder: menus.length ? 'Más roles…' : 'Elige tu rol', options: opciones.slice(k, k + 25) }],
    });
  menus.push({ type: 1, components: [{ type: 2, style: 2, label: 'Al banquillo', custom_id: `ban:${id}` }] });
  return editarRespuesta(i.token, {
    content: libres.length ? '¿Qué vas a llevar?' : 'No quedan roles libres: puedes ir al banquillo y el caller te coloca.',
    components: menus,
  });
}

async function apuntar(env, i, id, hueco) {
  const r = await rpc(env, 'bot_apuntar', { p_id: id, p_discord: usuarioDe(i).id, p_nombre: nombreDe(i), p_hueco: hueco, p_texto: '' }).catch(() => null);
  if (!r || r.error) return editarRespuesta(i.token, { content: (r && r.error) || 'Algo ha fallado. Prueba otra vez.', components: [] });
  const v = await rpc(env, 'bot_ver', { p_id: id });
  const h = hueco && huecos(v).find((x) => x.hueco === hueco);
  await editarRespuesta(i.token, {
    content: !h
      ? `**${r.nombre}** al banquillo: el caller te colocará.`
      : r.espera
        ? `La raid ya ha empezado: **${r.nombre}** queda pendiente en ${h.n}. ${h.build.nombre} hasta que el caller te confirme.`
        : `Apuntado como **${r.nombre}** en ${h.n}. ${h.build.nombre}.`,
    embeds: h ? [tarjetaBuild(v, h)] : [],
    components: [],
  });
  await pintar(env, v).catch(() => undefined);
}

/** «Ver mi build»: el equipo entero del rol que lleva quien lo pulsa (solo lo ve él). */
async function miBuild(env, i, id) {
  const v = await rpc(env, 'bot_ver', { p_id: id });
  if (!v || !v.canal) return editarRespuesta(i.token, { content: 'Esta raid ya no está en Discord.' });
  const yo = usuarioDe(i).id;
  const h = huecos(v).find((x) => x.quien && x.quien.discord === yo);
  if (h) return editarRespuesta(i.token, { content: h.quien.espera ? '⏳ Pendiente de que el caller te confirme.' : '', embeds: [tarjetaBuild(v, h)] });
  const espera = reparteCaller(v) && esperandoRol(v, yo);
  if (espera) return editarRespuesta(i.token, { content: espera });
  const enBanquillo = (v.banquillo || []).some((b) => b.discord === yo);
  return editarRespuesta(i.token, {
    content: enBanquillo
      ? 'Estás en el banquillo: cuando el caller te dé un rol, aquí verás su build.'
      : 'No te encuentro en esta raid. Pulsa **Apuntarme** para elegir rol. Si te apuntaste desde la web, mira tu build allí, con **Ver en la web**.',
  });
}

async function quitar(env, i, id) {
  const r = await rpc(env, 'bot_quitar', { p_id: id, p_discord: usuarioDe(i).id }).catch(() => null);
  await editarRespuesta(i.token, { content: r && r.quitado ? 'Te he quitado de la raid.' : 'No estabas apuntado.' });
  if (r && r.quitado) await pintar(env, await rpc(env, 'bot_ver', { p_id: id })).catch(() => undefined);
}

export async function onRequestPost({ request, env, waitUntil }) {
  const cuerpo = await request.text();
  if (!(await firmaValida(request, cuerpo, env.DISCORD_CLAVE_PUBLICA))) return new Response('Firma no válida', { status: 401 });
  const i = JSON.parse(cuerpo);
  if (i.type === 1) return responder({ type: 1 }); // Discord comprueba que estamos vivos

  if (i.type === 2 && i.data && i.data.name === 'startraid') {
    waitUntil(startraid(env, i));
    return responder({ type: 5, data: { flags: SOLO_TU } }); // «pensando…» mientras tanto
  }

  if (i.type === 2 && i.data && i.data.name === 'helpplanner') return responder(ayuda(i));

  // Registro de gremio: solo dentro de un servidor.
  const REGISTRO = { 'registro-gremio': registro.configurar, 'registro-panel': registro.panel, 'registro-ver': registro.ver, 'registro-borrar': registro.borrar, 'registro-proteger': registro.proteger };
  if (i.type === 2 && i.data && REGISTRO[i.data.name]) {
    if (!i.guild_id) return responder({ type: 4, data: { content: 'Esto solo funciona dentro de un servidor.', flags: SOLO_TU } });
    waitUntil(REGISTRO[i.data.name](env, i).catch(() => editarRespuesta(i.token, { content: 'Algo ha fallado. Prueba otra vez en un momento.' })));
    return responder({ type: 5, data: { flags: SOLO_TU } });
  }
  if (i.type === 3 && i.data && i.data.custom_id === 'reg') return responder(registro.ventana());
  if (i.type === 5 && i.data && i.data.custom_id === 'regm' && i.guild_id) {
    waitUntil(registro.registrar(env, i).catch(() => editarRespuesta(i.token, { content: 'Algo ha fallado. Prueba otra vez en un momento.' })));
    return responder({ type: 5, data: { flags: SOLO_TU } });
  }

  if (i.type === 3 && i.data) {
    const [accion, id, k] = String(i.data.custom_id || '').split(':');
    if (!UUID.test(id || '')) return responder({ type: 4, data: { content: 'Botón no válido.', flags: SOLO_TU } });
    const seguro = (p) => p.catch(() => editarRespuesta(i.token, { content: 'Algo ha fallado. Prueba otra vez.', components: [] }));
    if (accion === 'apu') {
      waitUntil(seguro(menuApuntarse(env, i, id)));
      return responder({ type: 5, data: { flags: SOLO_TU } });
    }
    if (accion === 'mib') {
      waitUntil(seguro(miBuild(env, i, id)));
      return responder({ type: 5, data: { flags: SOLO_TU } });
    }
    if (accion === 'qui') {
      waitUntil(seguro(quitar(env, i, id)));
      return responder({ type: 5, data: { flags: SOLO_TU } });
    }
    if (['pre', 'mas', 'fill', 'otra'].includes(accion)) {
      waitUntil(seguro(elegir(env, i, { accion, id, k: Number(k) || 0, usuario: usuarioDe(i).id, nombre: nombreDe(i) })));
      return responder({ type: 6 });
    }
    // Del menú (mensaje que solo ve quien lo pulsó): se cambia ese mismo mensaje.
    if (accion === 'sel' || accion === 'ban') {
      const hueco = accion === 'sel' ? String((i.data.values || [])[0] || '') : null;
      waitUntil(seguro(apuntar(env, i, id, hueco)));
      return responder({ type: 6 });
    }
  }
  return responder({ type: 4, data: { content: 'No conozco ese comando.', flags: SOLO_TU } });
}
