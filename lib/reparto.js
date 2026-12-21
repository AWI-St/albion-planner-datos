// Raids en las que el caller reparte los roles: en Discord, «Apuntarme» pregunta qué puedes llevar
// (primero lo que prefieres y luego todo lo demás) y el caller da el rol desde su tablero, en la app o la web.
//
//   pre:<raid>:<k>  menú «tu rol preferido» (empieza de cero)
//   mas:<raid>:<k>  menú «qué más puedes llevar» (varios a la vez)
//   fill:<raid>     botón «Lo que haga falta»
//   otra:<raid>     botón «Cambiar mi preferido»
import { corta, editarRespuesta, huecos, limpio, pintar, rpc } from './discord.js';

export const COMODIN = '*';
const MAXIMO = 10; // opciones por persona (el mismo límite que la base de datos)


/** Los apuntados que aún no tienen rol. */
export const sinRol = (v) => (v.candidatos || []).filter((c) => !c.hueco);

const buildsDe = (v) => (v.datos && v.datos.builds) || [];
const nombreOpcion = (v, o) => (o === COMODIN ? 'lo que haga falta' : buildsDe(v).find((b) => b.id === o)?.nombre);

/** «**Arco largo**, Maza, lo que haga falta»: lo preferido, en negrita. */
export const textoOpciones = (v, opciones) =>
  (opciones || [])
    .map((o) => nombreOpcion(v, o))
    .filter(Boolean)
    .map((n, k) => (k ? limpio(n) : `**${limpio(n)}**`))
    .join(', ');

/** Las builds por bloques de 25 (el máximo de un menú), hasta 4 menús. */
function bloques(v) {
  const bs = buildsDe(v);
  const out = [];
  for (let k = 0; k < bs.length && out.length < 4; k += 25) out.push(bs.slice(k, k + 25));
  return out;
}

function opcionDe(v, b, elegidas = []) {
  const grupos = (v.datos && v.datos.grupos) || [];
  const g = grupos[b.grupo];
  const partes = (v.datos && v.datos.partes) || [];
  const detalle = [partes.length > 1 && g ? partes[g.parte || 0]?.nombre : '', g && g.nombre, (b.piezas || []).map((x, k) => (!k && b.alt && (b.alt.piezas || [])[0] ? `${x} o ${b.alt.piezas[0]}` : x)).join(' · ')].filter(Boolean).join(' · ');
  return { label: corta(String(b.nombre || 'Build'), 100), description: corta(detalle || ' ', 100), value: b.id, ...(elegidas.includes(b.id) ? { default: true } : {}) };
}

const boton = (label, custom_id, style = 2) => ({ type: 2, style, label, custom_id });

/** Primer paso: lo que prefiere llevar. */
export function menuPreferido(v) {
  return {
    content: '¿Qué rol **prefieres**? Luego podrás marcar todo lo demás que sepas llevar. El caller reparte los roles.',
    embeds: [],
    components: [
      ...bloques(v).map((bs, k) => ({
        type: 1,
        components: [{ type: 3, custom_id: `pre:${v.id}:${k}`, placeholder: k ? 'Más roles…' : 'Tu rol preferido', options: bs.map((b) => opcionDe(v, b)) }],
      })),
      { type: 1, components: [boton('Lo que haga falta', `fill:${v.id}`)] },
    ],
  };
}

/** Segundo paso, ya apuntado: qué más puede llevar. */
export function menuMas(v, nombre, opciones) {
  const [preferida] = opciones;
  const menus = bloques(v)
    .map((bs, k) => ({ k, bs: bs.filter((b) => b.id !== preferida) }))
    .filter((x) => x.bs.length)
    .map(({ k, bs }) => ({
      type: 1,
      components: [
        {
          type: 3,
          custom_id: `mas:${v.id}:${k}`,
          placeholder: k ? 'Más roles…' : '¿Qué más puedes llevar?',
          min_values: 0,
          max_values: Math.min(bs.length, MAXIMO - 1),
          options: bs.map((b) => opcionDe(v, b, opciones.slice(0, MAXIMO))),
        },
      ],
    }));
  return {
    content: `✅ Apuntado como **${limpio(nombre)}**. Puedes llevar: ${textoOpciones(v, opciones)}.\nEl caller te dará el rol: lo verás en la lista y con **Ver mi build**.`,
    embeds: [],
    components: [
      ...menus,
      {
        type: 1,
        components: [...(opciones.includes(COMODIN) ? [] : [boton('Y lo que haga falta', `fill:${v.id}`)]), boton('Cambiar mi preferido', `otra:${v.id}`)],
      },
    ],
  };
}

/** Las opciones nuevas según lo que se ha pulsado. */
export function nuevasOpciones(v, accion, k, valores, antes) {
  if (accion === 'pre') return valores.slice(0, 1);
  if (accion === 'fill') return [...antes.filter((o) => o !== COMODIN).slice(0, MAXIMO - 1), COMODIN];
  // «mas»: cada menú manda sobre sus builds; la preferida y las de los otros menús se quedan.
  const suyas = new Set((bloques(v)[k] || []).map((b) => b.id));
  const [preferida, ...resto] = antes;
  const conserva = resto.filter((o) => o !== COMODIN && !suyas.has(o));
  const lista = [...new Set([preferida, ...conserva, ...valores].filter(Boolean))];
  return antes.includes(COMODIN) && preferida !== COMODIN ? [...lista.slice(0, MAXIMO - 1), COMODIN] : lista.slice(0, MAXIMO);
}

/** Cualquiera de los menús y botones de apuntarse. */
export async function elegir(env, i, { accion, id, k, usuario, nombre }) {
  const v = await rpc(env, 'bot_ver', { p_id: id }).catch(() => null);
  if (!v || !v.canal) return editarRespuesta(i.token, { content: 'Esta raid ya no está en Discord.', components: [] });
  if (!v.abierta) return editarRespuesta(i.token, { content: 'Las inscripciones están cerradas.', components: [] });
  const yo = (v.candidatos || []).find((c) => c.discord === usuario);
  if (accion === 'apu') return editarRespuesta(i.token, yo ? menuMas(v, yo.nombre, yo.opciones || []) : menuPreferido(v));
  if (accion === 'otra') return editarRespuesta(i.token, menuPreferido(v));
  const opciones = nuevasOpciones(v, accion, k, (i.data.values || []).map(String), (yo && yo.opciones) || []);
  const r = await rpc(env, 'bot_proponerse', { p_id: id, p_discord: usuario, p_nombre: nombre, p_opciones: opciones }).catch(() => null);
  if (!r || r.error) return editarRespuesta(i.token, { content: (r && r.error) || 'Algo ha fallado. Prueba otra vez.', components: [] });
  await editarRespuesta(i.token, menuMas(v, r.nombre, r.opciones));
  // La lista del canal solo cambia si es nuevo o se ha cambiado el nombre (lo que puede llevar no se publica).
  if (!yo || yo.nombre !== r.nombre) await pintar(env, await rpc(env, 'bot_ver', { p_id: id })).catch(() => undefined);
}

/** «Ver mi build» de quien aún no tiene rol, o null si no está en la lista. */
export function esperandoRol(v, usuario) {
  const yo = sinRol(v).find((c) => c.discord === usuario);
  return yo ? `Estás apuntado y puedes llevar: ${textoOpciones(v, yo.opciones)}.\n⏳ El caller aún no te ha dado un rol: cuando lo haga, aquí verás su build.` : null;
}

/** Cuántos apuntados y cuántos roles repartidos. */
export function resumen(v) {
  const lista = huecos(v);
  return `**${(v.candidatos || []).length}** apuntados · **${lista.filter((h) => h.quien).length}/${lista.length}** roles repartidos`;
}
