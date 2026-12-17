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
const corta = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
// Que nadie pueda formatear ni mencionar con su nombre.
const limpio = (t) => String(t).replace(/[\\*_~`|>#@<:[\]()]/g, (c) => `\\${c}`);

export const enlaceApuntarse = (v) => (v.clave ? `${WEB}/a/${v.id}#${v.clave}` : null);

/** La lista de la raid como mensaje de Discord: un bloque por grupo, un renglón por hueco. */
export function mensajeRaid(v) {
  const d = v.datos || {};
  const quien = new Map((v.apuntados || []).map((a) => [a.hueco, a.nombre]));
  let total = 0;
  const grupos = (d.grupos || []).map((g) => ({ nombre: g.nombre, parte: g.parte || 0, lineas: [] }));
  for (const b of d.builds || []) {
    const n = Math.max(1, b.cantidad || 1);
    for (let i = 0; i < n; i++) {
      total++;
      const nombre = quien.get(`${b.id}:${i}`);
      const linea = `${n > 1 ? `${limpio(b.nombre)} ${i + 1}` : limpio(b.nombre)} — ${nombre ? `**${limpio(nombre)}**` : '*libre*'}`;
      (grupos[b.grupo] || grupos[0] || (grupos[0] = { nombre: 'Party', parte: 0, lineas: [] })).lineas.push(linea);
    }
  }
  const multi = (d.partes || []).length > 1;
  const fields = grupos
    .filter((g) => g.lineas.length)
    .slice(0, 25)
    .map((g) => {
      const parte = multi ? d.partes[g.parte] : null;
      return { name: corta(`${parte ? `${parte.nombre} · ` : ''}${g.nombre}`, 256), value: corta(g.lineas.join('\n'), 1024), inline: false };
    });
  const apuntados = (v.apuntados || []).length;
  const info = [
    `**Reparto:** ${d.reparto === 'split' ? 'split de loot' : 'reequipo'}`,
    d.hora ? `**Raid:** <t:${unix(d.hora)}:F> (<t:${unix(d.hora)}:R>)` : null,
    `**${apuntados} de ${total}** apuntados`,
    v.abierta ? `Se cierra <t:${unix(v.caduca)}:R>` : '**Inscripciones cerradas**',
  ].filter(Boolean);
  if (d.nota) info.push('', corta(limpio(d.nota), 600));
  const url = enlaceApuntarse(v);
  return {
    embeds: [{ title: corta(d.nombre || 'Raid', 256), url: url || undefined, color: NARANJA, description: info.join('\n'), fields, footer: { text: 'Albion Planner' } }],
    components:
      url && v.abierta ? [{ type: 1, components: [{ type: 2, style: 5, label: 'Apuntarse', url }] }] : [],
    allowed_mentions: { parse: [] },
  };
}
