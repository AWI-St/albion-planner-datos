// Cloudflare Pages (/api/icono/<objeto>.png?size=217&quality=1): icono de un objeto, para la versión
// web de la app. El servidor de iconos de Albion no permite que otra web lea la imagen para dibujarla
// en el PNG de la composición; desde aquí sale con el mismo origen. Solo iconos, con caché.

const NOMBRE = /^[A-Za-z0-9_@]{2,80}\.png$/;

export async function onRequestGet({ params, request, waitUntil }) {
  let nombre = String(params.nombre || '');
  try {
    nombre = decodeURIComponent(nombre);
  } catch {
    /* se queda como venía */
  }
  if (!NOMBRE.test(nombre)) return new Response('No válido', { status: 400 });
  const url = new URL(request.url);
  const size = Math.min(Math.max(Number(url.searchParams.get('size')) || 217, 16), 217);
  const cache = caches.default;
  const clave = new Request(`https://cache.local/icono/${nombre}?size=${size}`);
  const guardado = await cache.match(clave);
  if (guardado) return guardado;
  let r;
  try {
    r = await fetch(`https://render.albiononline.com/v1/item/${encodeURIComponent(nombre)}?size=${size}&quality=1`, { signal: AbortSignal.timeout(8000) });
  } catch {
    return new Response('Sin respuesta', { status: 502 });
  }
  if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) return new Response('No encontrado', { status: r.status === 404 ? 404 : 502 });
  const resp = new Response(r.body, {
    headers: { 'Content-Type': r.headers.get('content-type'), 'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff' },
  });
  waitUntil(cache.put(clave, resp.clone()));
  return resp;
}
