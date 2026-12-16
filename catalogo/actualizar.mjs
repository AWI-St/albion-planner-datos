// Catálogo de objetos publicado en GitHub Pages (catalogo/catalogo.json + catalogo/version.json).
// La app lo descarga cuando cambia, así los objetos nuevos de cada parche aparecen sin publicar
// otro APK.
//
// Cada hora se vuelve a publicar la web entera (por el meta), así que este paso:
//  - normalmente copia el catálogo ya publicado;
//  - lo reconstruye desde ao-bin-dumps si se pide (FORZAR=1, una vez por semana) o si no existe.
//    Si el resultado es igual al publicado, se conserva el anterior (misma fecha: la app no
//    descarga nada).
//
// Variables: SITIO_URL, SALIDA (por defecto «sitio»), FORZAR, RAW_DIR (pruebas: volcados locales).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildCatalog } from './lib.mjs';

const SITIO = process.env.SITIO_URL?.replace(/\/$/, '');
const OUT = join(process.env.SALIDA ?? 'sitio', 'catalogo');
const FORZAR = process.env.FORZAR === '1';
const RAW = process.env.RAW_DIR;
const DUMPS = 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master';

async function getJson(url) {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

async function dump(path, local) {
  if (RAW) return JSON.parse(readFileSync(join(RAW, local), 'utf8'));
  const r = await fetch(`${DUMPS}/${path}`);
  if (!r.ok) throw new Error(`ao-bin-dumps ${path}: ${r.status}`);
  return r.json();
}

function write(catalog) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'catalogo.json'), JSON.stringify(catalog));
  writeFileSync(join(OUT, 'version.json'), JSON.stringify({ generated: catalog.generated, objetos: catalog.items.length }));
}

const prev = SITIO ? await getJson(`${SITIO}/catalogo/catalogo.json`) : null;

if (prev && !FORZAR) {
  write(prev);
  console.log(`catálogo: se mantiene el publicado (${prev.items.length} objetos, ${prev.generated})`);
} else {
  try {
    const { catalog } = buildCatalog(await dump('items.json', 'items.json'), await dump('formatted/items.json', 'items-formatted.json'));
    // Un catálogo mucho más pequeño que el anterior es señal de un volcado roto: no se publica.
    if (prev && catalog.items.length < prev.items.length * 0.9) throw new Error(`solo ${catalog.items.length} objetos (antes ${prev.items.length})`);
    const same = prev && JSON.stringify(prev.items) === JSON.stringify(catalog.items);
    write(same ? prev : catalog);
    console.log(same ? `catálogo: sin cambios (${prev.items.length} objetos)` : `catálogo: nuevo, ${catalog.items.length} objetos`);
  } catch (e) {
    console.error(`catálogo: no se pudo reconstruir (${e.message})`);
    if (prev) write(prev); // se mantiene el anterior
    else process.exit(1);
  }
}
