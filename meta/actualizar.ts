// Tarea horaria de GitHub: lee las últimas kills de cada servidor, las suma al conteo del día y
// publica el meta de los últimos 7 días en GitHub Pages (meta/<servidor>.json), que lee la app.
//
// No guarda nada en el repositorio: el estado (conteos por día y última kill vista) se lee de la
// propia web publicada y se vuelve a publicar entero en cada pasada.
//
// Variables:
//   SITIO_URL   web publicada (de donde se lee el estado). Sin ella se empieza de cero.
//   ESTADO_DIR  para pruebas: leer el estado de una carpeta local en vez de la web.
//   SALIDA      carpeta donde se escribe la web nueva (por defecto «sitio»).
//   SERVIDORES  para pruebas: lista separada por comas (por defecto los tres).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { countEvents, toSnapshot, type UseRow } from './lib/meta.ts';
import { isServerId, SERVER_IDS, SERVERS, type ServerId } from './lib/servers.ts';

const SITIO = process.env.SITIO_URL?.replace(/\/$/, '');
const LOCAL = process.env.ESTADO_DIR;
const OUT = process.env.SALIDA ?? 'sitio';
const ONLY = process.env.SERVIDORES?.split(',').filter(isServerId);
const DAYS = 7;
/** La API no deja ir más atrás de offset 1000. */
const MAX_OFFSET = 1000;

type Packed = [string, string, string, string, number, number];
interface Day {
  kills: number;
  filas: Packed[];
}
type Estado = Partial<Record<ServerId, { ultimo: number; at: number }>>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function read<T>(path: string): Promise<T | null> {
  if (LOCAL) {
    const f = `${LOCAL}/${path}`;
    return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : null;
  }
  if (!SITIO) return null;
  try {
    const r = await fetch(`${SITIO}/${path}`, { cache: 'no-store' });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

function write(path: string, data: unknown) {
  const f = `${OUT}/${path}`;
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(data));
}

const pack = (rows: UseRow[]): Packed[] => rows.map((r) => [r.arma, r.tam, r.ranura, r.objeto, r.usos, r.ip]);
const unpack = (filas: Packed[]): UseRow[] =>
  filas.map(([arma, tam, ranura, objeto, usos, ip]) => ({ arma, tam, ranura, objeto, usos, ip }) as UseRow);

/** Suma listas de filas con la misma clave. */
function sum(lists: UseRow[][]): UseRow[] {
  const out = new Map<string, UseRow>();
  for (const list of lists)
    for (const r of list) {
      const k = `${r.arma}|${r.tam}|${r.ranura}|${r.objeto}`;
      const x = out.get(k);
      if (x) {
        x.usos += r.usos;
        x.ip += r.ip;
      } else out.set(k, { ...r });
    }
  return [...out.values()];
}

const dayKey = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);

/** Kills más nuevas que `ultimo`, de la más reciente hacia atrás. */
async function newEvents(srv: ServerId, ultimo: number) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out = new Map<number, any>();
  for (let offset = 0; offset <= MAX_OFFSET; offset += 50) {
    const url = `${SERVERS[srv].gameinfo}/events?limit=51&offset=${offset}`;
    let res = await fetch(url, { headers: { 'User-Agent': 'albion-planner-meta' } });
    for (let i = 0; res.status === 429 && i < 3; i++) {
      await sleep(30_000);
      res = await fetch(url, { headers: { 'User-Agent': 'albion-planner-meta' } });
    }
    if (!res.ok) {
      if (out.size) break; // nos quedamos con lo leído
      throw new Error(`API ${res.status}`);
    }
    const page = (await res.json()) as { EventId: number }[];
    for (const e of page) if (e.EventId > ultimo) out.set(e.EventId, e);
    // Ya llegamos a lo visto en la pasada anterior.
    if (!page.length || page.some((e) => e.EventId <= ultimo)) break;
    await sleep(400);
  }
  return out;
}

const estado = (await read<Estado>('meta/estado.json')) ?? {};
let failed = 0;

for (const srv of ONLY?.length ? ONLY : SERVER_IDS) {
  const ultimo = estado[srv]?.ultimo ?? 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let events = new Map<number, any>();
  try {
    events = await newEvents(srv, ultimo);
  } catch (e) {
    failed++;
    console.error(`${srv}: no se pudieron leer kills (${(e as Error).message}); se mantiene lo publicado`);
  }

  const days: Day[] = [];
  for (let i = 0; i < DAYS; i++) {
    const key = dayKey(i);
    let day = await read<Day>(`meta/dias/${srv}/${key}.json`);
    if (i === 0 && events.size) {
      const prev = day ?? { kills: 0, filas: [] };
      day = { kills: prev.kills + events.size, filas: pack(sum([unpack(prev.filas), countEvents([...events.values()])])) };
    }
    if (!day) continue;
    write(`meta/dias/${srv}/${key}.json`, day);
    days.push(day);
  }

  const rows = sum(days.map((d) => unpack(d.filas)));
  const kills = days.reduce((n, d) => n + d.kills, 0);
  if (rows.length) write(`meta/${srv}.json`, toSnapshot(rows, kills));
  if (events.size) estado[srv] = { ultimo: Math.max(ultimo, ...events.keys()), at: Date.now() };
  console.log(`${srv}: ${events.size} kills nuevas, ${kills} en ${days.length} días`);
}

write('meta/estado.json', estado);
writeFileSync(`${OUT}/.nojekyll`, '');
// Solo falla la tarea si no salió ningún servidor (así GitHub avisa por correo).
if (failed === (ONLY?.length || SERVER_IDS.length)) process.exit(1);
