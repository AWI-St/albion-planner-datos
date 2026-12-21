// Lo que comparten las funciones de Cloudflare Pages (functions/): hablar con Supabase y con Discord,
// y pintar la lista de una raid como mensaje de Discord.
//
// Variables de entorno (Cloudflare Pages › Settings › Variables, todas como «Secret» salvo la clave pública):
//   SUPABASE_SECRETA       clave secreta de Supabase (sb_secret_…): solo para las funciones «bot_*»
//   DISCORD_BOT_TOKEN      token del bot (Discord Developer Portal › Bot)
//   DISCORD_CLAVE_PUBLICA  «Public Key» de la aplicación de Discord (comprueba que las peticiones son de Discord)
//   DISCORD_OPINIONES      webhook del canal donde llegan las opiniones de la app

export const WEB = 'https://albion-planner.pages.dev';
export const SUPABASE = 'https://ecxsdhrcjmzzygefslzp.supabase.co';
// Pública por diseño (la misma que usa la página de apuntarse).
export const PUBLICABLE = 'sb_publishable_a2dq5UIdfGq71RWzmOj3CA_xaEk1KUV';
export const APP_DISCORD = '1583014817281609800';
const API = 'https://discord.com/api/v10';
const NARANJA = 0xffb547;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const json = (datos, estado = 200, extra = {}) =>
  new Response(JSON.stringify(datos), {
    status: estado,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
  });

// La app (otra «web» para el navegador del móvil) puede llamar a estas funciones.
export const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type' };
export const preflight = () => new Response(null, { status: 204, headers: CORS });

/** Llama a una función de Supabase. Con «secreta», como servicio (solo las funciones «bot_*»). */
export async function rpc(env, nombre, args, secreta = true) {
  const clave = secreta ? env.SUPABASE_SECRETA : PUBLICABLE;
  if (!clave) throw new Error('Falta SUPABASE_SECRETA');
  const r = await fetch(`${SUPABASE}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? null : r.json();
}

/** Petición a la API de Discord como el bot. Si Discord pide esperar (429), espera una vez. */
export async function discord(env, metodo, ruta, cuerpo) {
  for (let intento = 0; intento < 2; intento++) {
    const r = await fetch(`${API}${ruta}`, {
      method: metodo,
      headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    if (r.status === 429 && intento === 0) {
      const d = await r.json().catch(() => ({}));
      await new Promise((ok) => setTimeout(ok, Math.min(5000, (d.retry_after ?? 1) * 1000)));
      continue;
    }
    if (!r.ok) {
      const e = new Error(`Discord ${r.status}: ${(await r.text()).slice(0, 200)}`);
      e.estado = r.status;
      throw e;
    }
    return r.status === 204 ? null : r.json();
  }
}

/** Respuesta a un comando (con el token de la interacción, vale 15 minutos). */
export const editarRespuesta = (token, cuerpo) =>
  fetch(`${API}/webhooks/${APP_DISCORD}/${token}/messages/@original`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });

const unix = (iso) => Math.floor(Date.parse(iso) / 1000);
export const corta = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
// Que nadie pueda formatear ni mencionar con su nombre.
export const limpio = (t) => String(t).replace(/[\\*_~`|>#@<:[\]()]/g, (c) => `\\${c}`);

export const enlaceApuntarse = (v) => (v.clave ? `${WEB}/a/${v.id}#${v.clave}` : null);

/** «19:00 UTC» */
export const horaUtc = (iso) => new Date(iso).toLocaleTimeString('es-ES', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }) + ' UTC';

export const ESTADOS = {
  preparacion: '🟡 **Raid en preparación**',
  iniciada: '🟢 **Raid iniciada**',
  finalizada: '🔴 **Raid finalizada**',
};

/** Los huecos de la raid en orden, numerados del 1 en adelante. */
export function huecos(v) {
  const d = v.datos || {};
  const quien = new Map((v.apuntados || []).map((a) => [a.hueco, a]));
  const out = [];
  for (const b of d.builds || []) {
    const n = Math.max(1, b.cantidad || 1);
    for (let i = 0; i < n; i++) out.push({ n: out.length + 1, hueco: `${b.id}:${i}`, build: b, quien: quien.get(`${b.id}:${i}`) || null });
  }
  return out;
}

/** Lo que queda por cubrir, por nombre de grupo («2 Tanks · 1 Healers»); '' si no falta nadie. */
export function faltan(v) {
  const grupos = (v.datos && v.datos.grupos) || [];
  const cuenta = new Map();
  for (const h of huecos(v)) {
    if (h.quien) continue;
    const nombre = String((grupos[h.build.grupo] || {}).nombre || 'Party').trim();
    const k = nombre.toLowerCase();
    const c = cuenta.get(k);
    if (c) c.n++;
    else cuenta.set(k, { nombre, n: 1 });
  }
  return [...cuenta.values()].map((x) => `**${x.n}** ${limpio(x.nombre)}`).join(' · ');
}

/** Lo que lleva quien está en un hueco: la build o su alternativa. */
export const llevaDe = (b, quien) => (quien && quien.alt && b.alt ? b.alt : b);

/** Botones para elegir el arma en un rol con alternativa (solo los ve quien lo lleva). */
export function botonesArma(v, h) {
  const b = h.build;
  if (!b.alt || !h.quien) return [];
  const nombre = (x) => ((x.piezas || [])[0] || (x === b ? 'la principal' : 'la alternativa'));
  return [
    {
      type: 1,
      components: [b, b.alt].map((x, k) => ({
        type: 2,
        style: !!h.quien.alt === !!k ? 1 : 2,
        label: corta(`${!!h.quien.alt === !!k ? '✓ Llevo' : 'Llevar'} ${nombre(x)}`, 80),
        custom_id: `arm:${v.id}:${k}`,
      })),
    },
  ];
}

/** La build de un hueco, entera (con sus swaps), para enseñársela a quien la lleva. */
export function tarjetaBuild(v, h) {
  const g = ((v.datos && v.datos.grupos) || [])[h.build.grupo];
  const lleva = llevaDe(h.build, h.quien);
  const equipo = lleva.equipo || lleva.piezas || [];
  const lineas = equipo.map((l) => {
    const k = l.indexOf(': ');
    return k > 0 ? `**${limpio(l.slice(0, k))}:** ${limpio(l.slice(k + 2))}` : `• ${limpio(l)}`;
  });
  return {
    title: corta(`${h.n}. ${h.build.nombre}${g && g.nombre ? ` · ${g.nombre}` : ''}`, 256),
    description: corta(lineas.join('\n') || 'El caller no ha detallado el equipo de esta build.', 4000),
    color: g && /^#[0-9a-f]{6}$/i.test(g.color) ? parseInt(g.color.slice(1), 16) : NARANJA,
  };
}

const persona = (a) => (a.discord ? `<@${a.discord}> · ${limpio(a.nombre)}` : `**${limpio(a.nombre)}**`) + tarde(a);

/** Quien entró con la raid ya iniciada: desde cuándo lo pidió hasta que el caller le dio rol. */
function tarde(a) {
  if (a.confirmado) return ` · 🕒 *entró tarde* <t:${unix(a.creado)}:t>–<t:${unix(a.confirmado)}:t>`;
  return '';
}

/**
 * La lista de la raid como mensajes de Discord: el primero lleva el ping, la salida (hora UTC y
 * lugar) y el estado; luego un bloque por grupo con un renglón por rol (🟢 cubierto o 🟡 libre, la
 * build y quién va) y los apuntados sin rol. El equipo entero está en «Ver mi build». El último lleva los botones.
 */
export function mensajesRaid(v) {
  const d = v.datos || {};
  const lista = huecos(v);
  const grupos = (d.grupos || []).map((g) => ({ nombre: g.nombre, parte: g.parte || 0, lineas: [] }));
  if (!grupos.length) grupos.push({ nombre: 'Party', parte: 0, lineas: [] });
  for (const h of lista) {
    const b = h.build;
    // En un rol con dos armas, la que lleva quien va.
    const arma = b.alt && h.quien ? (llevaDe(b, h.quien).piezas || [])[0] : null;
    const linea = `${h.quien ? '🟢' : '🟡'} \`${String(h.n).padStart(2, ' ')}\` **${limpio(b.nombre)}**${arma ? ` · ${limpio(arma)}` : ''} — ${h.quien ? persona(h.quien) : '*libre*'}`;
    (grupos[b.grupo] || grupos[0]).lineas.push(corta(linea, 400));
  }
  const multi = (d.partes || []).length > 1;
  const embeds = [];
  for (const g of grupos) {
    if (!g.lineas.length) continue;
    const parte = multi ? d.partes[g.parte] : null;
    const titulo = corta(`${parte ? `${parte.nombre} · ` : ''}${g.nombre}`, 256);
    // Un bloque admite 4096 letras: si no cabe, se parte.
    let trozo = [];
    for (const l of g.lineas) {
      if ([...trozo, l].join('\n').length > 4000) embeds.push({ title: titulo, description: trozo.join('\n'), color: NARANJA }), (trozo = []);
      trozo.push(l);
    }
    if (trozo.length) embeds.push({ title: titulo, description: trozo.join('\n'), color: NARANJA });
  }
  // Los que aún no tienen rol.
  const sinRol = (v.candidatos || []).filter((c) => !c.hueco);
  if (sinRol.length)
    embeds.push({
      title: `Apuntados sin rol todavía (${sinRol.length})`,
      description: corta(sinRol.map((c) => (c.discord ? `<@${c.discord}> · ${limpio(c.nombre)}` : `**${limpio(c.nombre)}**`)).join('\n'), 4000),
      color: 0x8a8f98,
    });

  const apuntados = (v.apuntados || []).length;
  const hora = d.hora && !Number.isNaN(Date.parse(d.hora)) ? d.hora : null;
  const cabecera = [
    // Título destacado del caller, en grande (encabezado de Discord).
    d.titular ? `# ${corta(limpio(d.titular).replace(/\n/g, ' '), 80)}` : null,
    `${v.rol ? `<@&${v.rol}> ` : ''}**${limpio(d.nombre || 'Raid')}**`,
    [hora ? `🕒 Salida: **${horaUtc(hora)}** (<t:${unix(hora)}:R>)` : null, d.lugar ? `📍 **${limpio(d.lugar)}**` : null].filter(Boolean).join(' · '),
    `${d.reparto === 'split' ? '💰 Split de loot' : '🛡️ Reequipo'} · **${(v.candidatos || []).length}** apuntados · **${apuntados}/${lista.length}** roles repartidos${v.estado ? ` · ${ESTADOS[v.estado] || ''}` : ''}`,
    v.abierta && lista.length ? (faltan(v) ? `🔎 Por cubrir: ${corta(faltan(v), 300)}` : '✅ **Party completa**') : null,
    !v.abierta ? '**Inscripciones cerradas**' : 'Pulsa **Apuntarme** y di qué puedes llevar: el caller reparte los roles.',
    d.nota ? `> ${corta(limpio(d.nota), 400).replace(/\n/g, '\n> ')}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  // Hasta 10 bloques y unas 6000 letras por mensaje.
  const mensajes = [{ content: corta(cabecera, 2000), embeds: [] }];
  let letras = 0;
  for (const e of embeds) {
    const t = e.title.length + e.description.length;
    let m = mensajes[mensajes.length - 1];
    if (m.embeds.length >= 10 || letras + t > 5800) mensajes.push((m = { content: '', embeds: [] })), (letras = 0);
    m.embeds.push(e);
    letras += t;
  }
  const url = enlaceApuntarse(v);
  const botones = [
    ...(v.abierta
      ? [
          { type: 2, style: 1, label: 'Apuntarme', custom_id: `apu:${v.id}` },
          { type: 2, style: 2, label: 'Quitarme', custom_id: `qui:${v.id}` },
        ]
      : []),
    { type: 2, style: 2, label: 'Ver mi build', custom_id: `mib:${v.id}` },
    ...(url && v.abierta ? [{ type: 2, style: 5, label: 'Ver en la web', url }] : []),
  ];
  mensajes[mensajes.length - 1].components = [{ type: 1, components: botones }];
  return mensajes.slice(0, 10);
}

/**
 * Publica o actualiza la lista (en el canal donde se escribió /startraid). Si hacen falta más o menos
 * mensajes que antes, añade o borra los del final. «ping»: menciona el rol (solo al publicarla).
 */
export async function pintar(env, v, ping = false) {
  const nuevos = mensajesRaid(v);
  const ids = [...(v.mensajes || [])];
  const out = [];
  for (let i = 0; i < nuevos.length; i++) {
    const cuerpo = { ...nuevos[i], allowed_mentions: ping && i === 0 && v.rol ? { roles: [v.rol] } : { parse: [] } };
    let m = null;
    if (ids[i]) m = await discord(env, 'PATCH', `/channels/${v.canal}/messages/${ids[i]}`, cuerpo).catch((e) => (e.estado === 404 ? null : Promise.reject(e)));
    if (!m) m = await discord(env, 'POST', `/channels/${v.canal}/messages`, cuerpo);
    out.push(m.id);
  }
  for (const sobra of ids.slice(nuevos.length)) await discord(env, 'DELETE', `/channels/${v.canal}/messages/${sobra}`).catch(() => undefined);
  if (out.join() !== ids.join()) await rpc(env, 'bot_guardar', { p_id: v.id, p_cambios: { mensajes: out } });
  v.mensajes = out;
  return out;
}

/** Si el estado de la raid ha cambiado (en preparación, iniciada, finalizada), lo dice en el hilo. */
export async function anunciar(env, v) {
  if (!v.hilo || !v.estado || v.estado === v.anunciado || !ESTADOS[v.estado]) return;
  // Se marca antes de escribir: si llegan dos avisos a la vez, solo se escribe una vez (casi siempre).
  await rpc(env, 'bot_guardar', { p_id: v.id, p_cambios: { anunciado: v.estado } });
  v.anunciado = v.estado;
  const d = v.datos || {};
  const extra =
    v.estado === 'preparacion'
      ? [d.hora ? `Salida: **${horaUtc(d.hora)}** (<t:${unix(d.hora)}:R>)` : null, d.lugar ? `desde **${limpio(d.lugar)}**` : null].filter(Boolean).join(' ')
      : v.estado === 'finalizada'
        ? 'El informe saldrá aquí.'
        : '';
  await discord(env, 'POST', `/channels/${v.hilo}/messages`, { content: `${ESTADOS[v.estado]}${extra ? `\n${extra}` : ''}`, allowed_mentions: { parse: [] } });
}

/**
 * Borra de Discord una raid borrada: los mensajes de la lista y el hilo, si lo abrió el bot (si no, el
 * hilo era del servidor y se deja). Si Discord no deja borrar el hilo, lo archiva y lo cierra.
 * Lo que ya no existe se da por borrado. Devuelve cuántas peticiones ha hecho.
 */
export async function borrarDeDiscord(env, x) {
  let peticiones = 0;
  const intentar = async (metodo, ruta, cuerpo) => {
    peticiones++;
    try {
      await discord(env, metodo, ruta, cuerpo);
      return true;
    } catch (e) {
      return e.estado === 404;
    }
  };
  for (const m of x.mensajes || []) await intentar('DELETE', `/channels/${x.canal}/messages/${m}`);
  if (x.hilo && x.hilo_propio && !(await intentar('DELETE', `/channels/${x.hilo}`))) await intentar('PATCH', `/channels/${x.hilo}`, { archived: true, locked: true });
  return peticiones;
}

/** Recoge la cola de raids borradas y las quita de Discord, sin pasar de «max» peticiones. */
export async function procesarBorrados(env, max) {
  let usadas = 1;
  const lista = await rpc(env, 'bot_por_borrar', { p_max: Math.max(1, Math.floor(max / 4)) }).catch(() => []);
  for (const x of lista || []) usadas += await borrarDeDiscord(env, x);
  return usadas;
}
