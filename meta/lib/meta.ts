// Cuenta qué equipo lleva la gente con cada arma, a partir de las kills de la API del juego.
// Lo usan la tarea horaria de GitHub y el script que saca la foto local (Node), y la app (tipos).
// Sin dependencias: solo TypeScript.

/** Tamaño de la pelea según el grupo del asesino. */
export type Size = 'solo' | 'pequeno' | 'grande';

export const SLOT_KEYS = {
  offhand: 'OffHand',
  head: 'Head',
  armor: 'Armor',
  shoes: 'Shoes',
  cape: 'Cape',
  potion: 'Potion',
  food: 'Food',
  mount: 'Mount',
} as const;

export type MetaSlot = keyof typeof SLOT_KEYS;

/** Una fila de conteo: cuántas veces se vio `objeto` en `ranura` con `arma` en peleas de tamaño `tam`. */
export interface UseRow {
  arma: string;
  tam: Size;
  ranura: MetaSlot | '_total';
  objeto: string;
  usos: number;
  /** Suma del poder de objeto (solo en las filas _total), para la media. */
  ip: number;
}

/** «T8_2H_DUALSWORD@3» → «2H_DUALSWORD». Las comidas y pociones también pierden el tier. */
export function baseId(type: string | undefined | null): string | null {
  if (!type) return null;
  return type.split('@')[0].replace(/^T\d_/, '');
}

export function sizeOf(groupMembers: number): Size {
  if (groupMembers <= 1) return 'solo';
  if (groupMembers <= 7) return 'pequeno';
  return 'grande';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

/** Cuenta los equipos de una lista de eventos. Devuelve filas sumables. */
export function countEvents(events: Raw[]): UseRow[] {
  const rows = new Map<string, UseRow>();
  const add = (arma: string, tam: Size, ranura: UseRow['ranura'], objeto: string, ip = 0) => {
    const key = `${arma}|${tam}|${ranura}|${objeto}`;
    const r = rows.get(key);
    if (r) {
      r.usos++;
      r.ip += ip;
    } else rows.set(key, { arma, tam, ranura, objeto, usos: 1, ip });
  };

  for (const e of events) {
    const tam = sizeOf(e.groupMemberCount ?? 1);
    const seen = new Set<string>();
    const people: Raw[] = [e.Killer, e.Victim, ...(e.Participants ?? [])];
    for (const p of people) {
      if (!p?.Id || seen.has(p.Id)) continue;
      seen.add(p.Id);
      const eq = p.Equipment ?? {};
      const arma = baseId(eq.MainHand?.Type);
      if (!arma) continue;
      add(arma, tam, '_total', '', Math.round(p.AverageItemPower ?? 0));
      for (const [ranura, k] of Object.entries(SLOT_KEYS) as [MetaSlot, string][]) {
        add(arma, tam, ranura, baseId(eq[k]?.Type) ?? '');
      }
    }
  }
  return [...rows.values()];
}

export interface WeaponMeta {
  /** Equipos vistos con esta arma. */
  n: number;
  /** Poder de objeto medio. */
  ip: number;
  /** Por ranura: [objeto, usos] de más a menos usado. Objeto vacío = ranura vacía. */
  slots: Partial<Record<MetaSlot, [string, number][]>>;
}

export interface MetaSnapshot {
  /** Cuándo se generó (ms). */
  at: number;
  /** Kills contadas. */
  events: number;
  /** arma → tamaño → datos. */
  weapons: Record<string, Partial<Record<Size, WeaponMeta>>>;
}

/** Junta filas de conteo en el formato que consume la app. Se quedan los `top` objetos por ranura. */
export function toSnapshot(rows: UseRow[], events: number, top = 6, at = Date.now()): MetaSnapshot {
  const weapons: MetaSnapshot['weapons'] = {};
  for (const r of rows) {
    const w = (weapons[r.arma] ??= {});
    const m = (w[r.tam] ??= { n: 0, ip: 0, slots: {} });
    if (r.ranura === '_total') {
      m.n += r.usos;
      m.ip += r.ip;
    } else (m.slots[r.ranura] ??= []).push([r.objeto, r.usos]);
  }
  for (const w of Object.values(weapons))
    for (const m of Object.values(w)) {
      if (!m) continue;
      m.ip = m.n ? Math.round(m.ip / m.n) : 0;
      for (const k of Object.keys(m.slots) as MetaSlot[]) m.slots[k] = m.slots[k]!.sort((a, b) => b[1] - a[1]).slice(0, top);
    }
  return { at, events, weapons };
}
