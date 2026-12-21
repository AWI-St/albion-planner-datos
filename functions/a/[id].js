// Cloudflare Pages (/a/<id>#<clave>): el enlace para apuntarse a una raid.
// Discord, WhatsApp… piden esta página sin lo que va tras «#» y enseñan la tarjeta (título, sitios
// libres, reparto, hora de salida y lugar). El navegador de quien lo abre salta a /apuntarse/ con la clave, que nunca
// llega al servidor.
import { rpc, UUID, WEB } from '../../lib/discord.js';

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fecha = (iso) =>
  new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(new Date(iso));

export async function onRequestGet({ params }) {
  const id = String(params.id || '');
  let t = null;
  if (UUID.test(id)) {
    try {
      t = await rpc({}, 'tarjeta_convocatoria', { p_id: id }, false);
    } catch {
      t = null;
    }
  }
  const titulo = t ? `${t.nombre || 'Raid'} · Apúntate` : 'Apuntarse a una raid · Albion Planner';
  const partes = [];
  if (t) {
    partes.push(t.abierta ? (t.modo === 'caller' ? `${t.candidatos} apuntados para ${t.total} sitios` : `${Math.max(0, t.total - t.apuntados)} de ${t.total} sitios libres`) : 'Inscripciones cerradas');
    partes.push(t.reparto === 'split' ? 'Split de loot' : 'Reequipo');
    if (t.hora) partes.push(`Salida el ${fecha(t.hora)} UTC`);
    if (t.lugar) partes.push(`desde ${String(t.lugar).slice(0, 60)}`);
  }
  const descripcion = partes.length ? partes.join(' · ') : 'Elige tu rol en la party de Albion Online.';
  const nonce = crypto.randomUUID().replace(/-/g, '');
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="Albion Planner">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descripcion)}">
<meta property="og:image" content="${WEB}/icono.png">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#ffb547">
<meta name="robots" content="noindex">
<style>body{background:#0d0e12;color:#e8e8ec;font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0}a{color:#ffb547}</style>
</head><body>
<p><a id="ir" href="/apuntarse/">Abrir la página para apuntarse</a></p>
<script nonce="${nonce}">
var c = location.hash.slice(1);
var u = '/apuntarse/' + (/^[0-9a-f]{48}$/i.test(c) ? '#' + ${JSON.stringify(id)} + '.' + c : '');
document.getElementById('ir').href = u;
location.replace(u);
</script>
</body></html>`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'Content-Security-Policy': `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'`,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
