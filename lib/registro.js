// Registro de miembros de gremio con el bot de Discord (lo usan functions/api/discord/index.js y tarea.js).
//
//   /registro-gremio gremio rol [servidor] [apodo] [avisos] [quitar]   (quien puede gestionar roles)
//        qué gremio de Albion cuenta y qué rol se da; con «quitar», deja de contar (y quita el rol).
//   /registro-panel     publica en el canal el mensaje con el botón «Registrarme».
//   /registro-ver       los gremios configurados y cuántos registrados hay.
//   /registro-borrar @usuario   quita el registro y el rol a alguien (p. ej. si registró un personaje ajeno).
//   /registro-proteger @rol [quitar]   roles que el bot nunca quita al salir del gremio (p. ej. @amigos).
//   Botón «Registrarme» → ventana con el nombre del personaje → si en el juego está en uno de los
//   gremios, rol (y apodo = nombre del personaje, si se configuró así).
//   Cada 3 horas (tarea.js): se compara con la lista de miembros del juego y a quien ya no está se le quitan
//   todos los roles menos los protegidos.
import { APP_DISCORD, discord, editarRespuesta, limpio, rpc } from './discord.js';

export const GAMEINFO = {
  europa: 'https://gameinfo-ams.albiononline.com/api/gameinfo',
  america: 'https://gameinfo.albiononline.com/api/gameinfo',
  asia: 'https://gameinfo-sgp.albiononline.com/api/gameinfo',
};
const NOMBRE_JUEGO = { europa: 'Europa', america: 'América', asia: 'Asia' };
const GESTIONAR_ROLES = 1n << 28n;
const ADMIN = 1n << 3n;
const SOLO_TU = 64;

async function albion(juego, ruta) {
  const r = await fetch(`${GAMEINFO[juego]}/${ruta}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`Albion ${r.status}`);
  return r.json();
}

const opcion = (i, n) => (i.data.options || []).find((o) => o.name === n)?.value;
const usuario = (i) => ((i.member && i.member.user) || i.user || {}).id;
const puedeGestionar = (i) => {
  const p = BigInt((i.member && i.member.permissions) || 0);
  return (p & GESTIONAR_ROLES) !== 0n || (p & ADMIN) !== 0n;
};
const quitarRol = (env, servidor, u, rol) => discord(env, 'DELETE', `/guilds/${servidor}/members/${u}/roles/${rol}`).catch(() => undefined);
const avisar = (env, canal, texto) =>
  canal ? discord(env, 'POST', `/channels/${canal}/messages`, { content: texto, allowed_mentions: { parse: [] } }).catch(() => undefined) : undefined;

/** ¿Puede el bot dar este rol? (tiene «Gestionar roles» y su rol está por encima). Devuelve el problema o null. */
async function problemaConRol(env, servidor, rolId, botId) {
  const [roles, yo] = await Promise.all([discord(env, 'GET', `/guilds/${servidor}/roles`), discord(env, 'GET', `/guilds/${servidor}/members/${botId}`)]);
  const rol = roles.find((r) => r.id === rolId);
  if (!rol || rol.id === servidor) return 'Ese rol no vale: elige un rol normal del servidor.';
  if (rol.managed) return 'Ese rol lo gestiona otra integración y no se puede dar a mano.';
  const mios = roles.filter((r) => yo.roles.includes(r.id) || r.id === servidor);
  const permisos = mios.reduce((a, r) => a | BigInt(r.permissions), 0n);
  if ((permisos & (GESTIONAR_ROLES | ADMIN)) === 0n) return 'Me falta el permiso «Gestionar roles». Dáselo a mi rol en Ajustes del servidor › Roles.';
  const alto = Math.max(...mios.map((r) => r.position));
  if (rol.position >= alto) return `Mi rol tiene que estar **por encima** de @${rol.name}. Súbelo en Ajustes del servidor › Roles (arrastrándolo).`;
  return null;
}

export async function configurar(env, i) {
  const responder = (content) => editarRespuesta(i.token, { content });
  if (!puedeGestionar(i)) return responder('Solo quien puede gestionar roles en este servidor configura el registro.');
  const servidor = i.guild_id;
  const juego = GAMEINFO[opcion(i, 'servidor')] ? opcion(i, 'servidor') : 'europa';
  const nombre = String(opcion(i, 'gremio') || '').trim();
  let gremios;
  try {
    gremios = (await albion(juego, `search?q=${encodeURIComponent(nombre)}`)).guilds || [];
  } catch {
    return responder('El servidor de Albion no contesta. Prueba otra vez en un momento.');
  }
  const g = gremios.find((x) => String(x.Name).toLowerCase() === nombre.toLowerCase());
  if (!g) {
    const parecidos = gremios.slice(0, 5).map((x) => `**${limpio(x.Name)}**`).join(', ');
    return responder(`No encuentro el gremio «${limpio(nombre)}» en ${NOMBRE_JUEGO[juego]}.${parecidos ? ` ¿Es alguno de estos? ${parecidos}` : ''}`);
  }

  if (opcion(i, 'quitar')) {
    const q = await rpc(env, 'bot_registro_quitar_gremio', { p_servidor: servidor, p_gremio: g.Id });
    if (!q) return responder(`**${limpio(g.Name)}** no estaba configurado.`);
    for (const u of (q.usuarios || []).slice(0, 35)) await quitarRol(env, servidor, u, q.rol);
    return responder(`Hecho: **${limpio(g.Name)}** ya no cuenta para el registro y he quitado el rol a sus ${q.usuarios.length} registrados.`);
  }

  const rol = opcion(i, 'rol');
  if (!rol) return responder('Falta el rol que dar a los miembros del gremio.');
  try {
    const problema = await problemaConRol(env, servidor, String(rol), i.application_id);
    if (problema) return responder(problema);
  } catch {
    return responder('No puedo ver los roles del servidor. Comprueba que el bot está dentro y tiene «Gestionar roles».');
  }
  const apodo = opcion(i, 'apodo');
  try {
    const total = await rpc(env, 'bot_registro_config', {
      p_servidor: servidor,
      p_gremio: g.Id,
      p_nombre: String(g.Name).slice(0, 64),
      p_juego: juego,
      p_rol: String(rol),
      p_apodo: apodo == null ? true : Boolean(apodo),
      p_avisos: opcion(i, 'avisos') ? String(opcion(i, 'avisos')) : null,
    });
    await responder(
      `Listo: los miembros de **${limpio(g.Name)}** (${NOMBRE_JUEGO[juego]}) que se registren recibirán <@&${rol}>` +
        `${apodo === false ? '' : ' y su apodo pasará a ser el nombre de su personaje'}. Cada 3 horas compruebo quién sigue en el gremio y a quien se haya ido le quito todos los roles menos los protegidos (**/registro-proteger**).\n` +
        `Hay ${total} ${total === 1 ? 'gremio configurado' : 'gremios configurados'}. Publica el botón con **/registro-panel** en el canal de bienvenida.`,
    );
  } catch (e) {
    await responder(/10 gremios/.test(String(e.message)) ? 'Como mucho 10 gremios por servidor.' : 'Algo ha fallado. Prueba otra vez en un momento.');
  }
}

export async function ver(env, i) {
  if (!puedeGestionar(i)) return editarRespuesta(i.token, { content: 'Solo quien puede gestionar roles ve la configuración.' });
  const gs = await rpc(env, 'bot_registro_gremios', { p_servidor: i.guild_id });
  if (!gs.length) return editarRespuesta(i.token, { content: 'No hay ningún gremio configurado. Usa **/registro-gremio**.' });
  const lineas = gs.map(
    (g) =>
      `• **${limpio(g.nombre)}** (${NOMBRE_JUEGO[g.juego]}) → <@&${g.rol}> · ${g.miembros} registrados` +
      `${g.apodo ? ' · cambia el apodo' : ''}${g.avisos ? ` · avisos en <#${g.avisos}>` : ''}`,
  );
  const protegidos = await rpc(env, 'bot_registro_protegidos', { p_servidor: i.guild_id }).catch(() => []);
  if (protegidos.length) lineas.push(`Roles protegidos (no se quitan al salir del gremio): ${protegidos.map((r) => `<@&${r}>`).join(', ')}`);
  return editarRespuesta(i.token, { content: lineas.join('\n'), allowed_mentions: { parse: [] } });
}

export async function proteger(env, i) {
  if (!puedeGestionar(i)) return editarRespuesta(i.token, { content: 'Solo quien puede gestionar roles cambia los roles protegidos.' });
  const rol = String(opcion(i, 'rol') || '');
  const quitar = Boolean(opcion(i, 'quitar'));
  let lista;
  try {
    lista = await rpc(env, 'bot_registro_proteger', { p_servidor: i.guild_id, p_rol: rol, p_quitar: quitar });
  } catch (e) {
    return editarRespuesta(i.token, { content: /20 roles/.test(String(e.message)) ? 'Como mucho 20 roles protegidos.' : 'Algo ha fallado. Prueba otra vez en un momento.' });
  }
  return editarRespuesta(i.token, {
    content:
      (quitar ? `<@&${rol}> ya no está protegido.` : `Hecho: <@&${rol}> no se quita a nadie al salir del gremio; el resto de roles, sí.`) +
      `\nRoles protegidos: ${lista.length ? lista.map((r) => `<@&${r}>`).join(', ') : 'ninguno'}.`,
    allowed_mentions: { parse: [] },
  });
}

export async function panel(env, i) {
  if (!puedeGestionar(i)) return editarRespuesta(i.token, { content: 'Solo quien puede gestionar roles publica el panel.' });
  const gs = await rpc(env, 'bot_registro_gremios', { p_servidor: i.guild_id });
  if (!gs.length) return editarRespuesta(i.token, { content: 'Primero configura un gremio con **/registro-gremio**.' });
  const nombres = gs.map((g) => `**${limpio(g.nombre)}**`).join(', ');
  try {
    await discord(env, 'POST', `/channels/${i.channel_id}/messages`, {
      embeds: [
        {
          title: 'Registro del gremio',
          description:
            `Pulsa **Registrarme** y escribe el nombre de tu personaje en Albion.\n\n` +
            `Si estás en ${nombres}, te doy el rol al momento. Si sales del gremio, los roles se quitan solos.\n\n` +
            `*Si acabas de entrar al gremio y no te reconoce, espera un rato: el juego tarda en actualizarlo.*`,
          color: 0xffb547,
        },
      ],
      components: [{ type: 1, components: [{ type: 2, style: 1, label: 'Registrarme', custom_id: 'reg', emoji: { name: '📝' } }] }],
    });
  } catch {
    return editarRespuesta(i.token, { content: 'No puedo escribir en este canal: dale al bot permiso para ver el canal y enviar mensajes.' });
  }
  return editarRespuesta(i.token, { content: 'Panel publicado.' });
}

/** Botón «Registrarme»: ventana para escribir el personaje (se responde al momento, sin esperar). */
export const ventana = () => ({
  type: 9,
  data: {
    custom_id: 'regm',
    title: 'Registro del gremio',
    components: [
      { type: 1, components: [{ type: 4, custom_id: 'nombre', label: 'Nombre de tu personaje en Albion', style: 1, min_length: 2, max_length: 16, required: true }] },
    ],
  },
});

export async function registrar(env, i) {
  const responder = (content) => editarRespuesta(i.token, { content, allowed_mentions: { parse: [] } });
  const servidor = i.guild_id;
  const u = usuario(i);
  const nombre = String(i.data.components?.[0]?.components?.[0]?.value || '').trim();
  if (!/^[A-Za-z0-9]{2,16}$/.test(nombre)) return responder('Ese nombre no parece de Albion: solo letras y números, sin espacios.');
  const gs = await rpc(env, 'bot_registro_gremios', { p_servidor: servidor });
  if (!gs.length) return responder('En este servidor aún no hay ningún gremio configurado.');

  // El personaje, en cada servidor del juego que use algún gremio configurado.
  let pj = null;
  try {
    for (const juego of [...new Set(gs.map((g) => g.juego))]) {
      const d = await albion(juego, `search?q=${encodeURIComponent(nombre)}`);
      const p = (d.players || []).find((x) => String(x.Name).toLowerCase() === nombre.toLowerCase());
      if (p && (!pj || gs.some((g) => g.gremio === p.GuildId))) pj = { ...p, juego };
    }
  } catch {
    return responder('El servidor de Albion no contesta. Prueba otra vez en un momento.');
  }
  if (!pj) return responder(`No encuentro a **${limpio(nombre)}** en Albion. Escríbelo exactamente como en el juego.`);
  const g = gs.find((x) => x.gremio === pj.GuildId);
  if (!g)
    return responder(
      `**${limpio(pj.Name)}** no está en ${gs.map((x) => `**${limpio(x.nombre)}**`).join(', ')} (en el juego aparece ${pj.GuildName ? `en **${limpio(pj.GuildName)}**` : 'sin gremio'}). ` +
        'Si acabas de entrar, el juego tarda un rato en actualizarlo: prueba más tarde.',
    );

  const r = await rpc(env, 'bot_registrar', { p_servidor: servidor, p_usuario: u, p_jugador: pj.Id, p_nombre: String(pj.Name).slice(0, 40), p_gremio: g.gremio });
  if (r && r.error === 'ocupado') return responder(`**${limpio(pj.Name)}** ya lo registró otra persona de este servidor. Si es tu personaje, avisa a un oficial.`);
  const antes = r && r.antes && r.antes !== g.gremio ? gs.find((x) => x.gremio === r.antes) : null;
  if (antes && antes.rol !== g.rol) await quitarRol(env, servidor, u, antes.rol);
  try {
    await discord(env, 'PUT', `/guilds/${servidor}/members/${u}/roles/${g.rol}`);
  } catch {
    await rpc(env, 'bot_registro_baja', { p_servidor: servidor, p_usuarios: [u] }).catch(() => undefined);
    return responder('No he podido darte el rol: avisa a un oficial (el rol del bot tiene que estar por encima del de miembro).');
  }
  // El apodo no se puede cambiar al dueño del servidor ni a quien está por encima del bot: se ignora.
  if (g.apodo) await discord(env, 'PATCH', `/guilds/${servidor}/members/${u}`, { nick: String(pj.Name).slice(0, 32) }).catch(() => undefined);
  await avisar(env, g.avisos, `✅ <@${u}> se ha registrado como **${limpio(pj.Name)}** (${limpio(g.nombre)}).`);
  return responder(`Listo, **${limpio(pj.Name)}**: ya tienes el rol de **${limpio(g.nombre)}**.`);
}

export async function borrar(env, i) {
  if (!puedeGestionar(i)) return editarRespuesta(i.token, { content: 'Solo quien puede gestionar roles quita registros.' });
  const u = String(opcion(i, 'usuario') || '');
  const b = await rpc(env, 'bot_registro_baja', { p_servidor: i.guild_id, p_usuarios: [u] });
  if (!b.length) return editarRespuesta(i.token, { content: `<@${u}> no estaba registrado.`, allowed_mentions: { parse: [] } });
  await quitarRol(env, i.guild_id, u, b[0].rol);
  return editarRespuesta(i.token, { content: `Hecho: he quitado el registro de **${limpio(b[0].nombre)}** a <@${u}> y su rol.`, allowed_mentions: { parse: [] } });
}

/**
 * Cada 3 horas, por gremio: quien está registrado y ya no sale en la lista de miembros del juego
 * pierde todos sus roles menos los protegidos. Devuelve cuántas peticiones ha gastado (Cloudflare deja unas 50 por llamada).
 */
export async function comprobarBajas(env, presupuesto) {
  let gastadas = 1;
  const pendientes = await rpc(env, 'bot_registro_pendientes', {}).catch(() => []);
  for (const g of pendientes) {
    if (gastadas >= presupuesto - 3) break;
    if (!g.miembros.length) continue;
    gastadas++;
    let lista;
    try {
      lista = await albion(g.juego, `guilds/${g.gremio}/members`);
    } catch {
      continue; // el juego no contesta: en 3 horas otra vez
    }
    // Por si el juego devuelve una lista vacía o a medias: no se quita el rol a casi todos de golpe.
    if (!Array.isArray(lista) || !lista.length) continue;
    const ids = new Set(lista.map((p) => p.Id));
    const fuera = g.miembros.filter((m) => !ids.has(m.jugador));
    if (!fuera.length) continue;
    if (fuera.length >= 5 && fuera.length > g.miembros.length / 2) {
      gastadas++;
      await avisar(env, g.avisos, `⚠️ El juego dice que ${fuera.length} de los ${g.miembros.length} registrados de **${limpio(g.nombre)}** ya no están. Parece un fallo del juego, así que no quito ningún rol; lo miro otra vez en 3 horas.`);
      continue;
    }
    // Al salir del gremio se le quitan todos los roles menos los protegidos. El bot no puede quitar los
    // que gestiona una integración (p. ej. «Server Booster»), ni @everyone, ni los que están por encima del suyo.
    let quitables;
    try {
      gastadas += 2;
      const [roles, yo] = await Promise.all([discord(env, 'GET', `/guilds/${g.servidor}/roles`), discord(env, 'GET', `/guilds/${g.servidor}/members/${APP_DISCORD}`)]);
      const alto = Math.max(0, ...roles.filter((r) => yo.roles.includes(r.id)).map((r) => r.position));
      quitables = new Set(roles.filter((r) => r.id !== g.servidor && !r.managed && r.position < alto).map((r) => r.id));
    } catch {
      continue; // Discord no contesta (o el bot ya no está en el servidor): en 3 horas otra vez
    }
    const protegidos = new Set(g.protegidos || []);
    const caben = Math.max(0, Math.floor((presupuesto - gastadas - 3) / 2));
    const revisados = fuera.slice(0, caben);
    const ahora = [];
    let reintentar = revisados.length < fuera.length;
    for (const m of revisados) {
      gastadas++;
      const miembro = await discord(env, 'GET', `/guilds/${g.servidor}/members/${m.usuario}`).catch((e) => (e.estado === 404 ? null : undefined));
      if (miembro === undefined) {
        reintentar = true; // Discord no contesta: en la siguiente pasada
        continue;
      }
      // null: ya no está en el servidor de Discord; solo se borra su registro.
      if (miembro) {
        const actuales = miembro.roles || [];
        const quedan = actuales.filter((r) => !quitables.has(r) || protegidos.has(r));
        if (quedan.length !== actuales.length) {
          gastadas++;
          await discord(env, 'PATCH', `/guilds/${g.servidor}/members/${m.usuario}`, { roles: quedan }).catch(() => quitarRol(env, g.servidor, m.usuario, g.rol));
        }
      }
      ahora.push({ ...m, sigue: Boolean(miembro) });
    }
    gastadas++;
    if (!ahora.length && !reintentar) continue;
    await rpc(env, 'bot_registro_baja', { p_servidor: g.servidor, p_usuarios: ahora.map((m) => m.usuario), p_otra_vez: reintentar }).catch(() => undefined);
    const avisados = ahora.filter((m) => m.sigue);
    if (avisados.length) {
      gastadas++;
      await avisar(
        env,
        g.avisos,
        `👋 Ya no están en **${limpio(g.nombre)}**, les he quitado los roles (menos los protegidos): ${avisados.map((m) => `<@${m.usuario}> (${limpio(m.nombre)})`).join(', ')}.`,
      );
    }
  }
  return gastadas;
}
