// Catálogo reducido de objetos para la app (equipo de combate, consumibles y monturas), a partir de
// los volcados de ao-bin-dumps. Lo usan la tarea semanal de GitHub y scripts/build-catalog.mjs.

/** @param {any} itemsDump contenido de ao-bin-dumps/items.json  @param {any[]} formatted ao-bin-dumps/formatted/items.json */
export function buildCatalog(itemsDump, formatted) {
  const items = itemsDump.items;
  // Nombres por id (sin @encantamiento).
  const names = new Map();
  for (const f of formatted) {
    const n = f.LocalizedNames;
    if (!n || f.UniqueName.includes('@')) continue;
    names.set(f.UniqueName, { es: n['ES-ES'], en: n['EN-US'] });
  }

  const COLLECTIONS = ['weapon', 'transformationweapon', 'equipmentitem', 'consumableitem', 'mount'];
  const SLOTS = new Set(['mainhand', 'offhand', 'head', 'armor', 'shoes', 'cape', 'potion', 'food', 'mount']);

  // Categorías de tienda que no son equipo de combate.
  // Ojo: no excluir "head" (es la categoría de casi todos los cascos).
  const EXCLUDED_SHOP = new Set(['vanity', 'gathering', 'crafting']);
  const EXCLUDED_SUB = new Set(['guilds']);

  function asArray(x) {
    return x == null ? [] : Array.isArray(x) ? x : [x];
  }

  // Objetos sin icono en render.albiononline.com (404): no publicados o retirados.
  const NO_ICON = new Set([
    'T4_2H_IRONGAUNTLETS_HELL', 'T5_2H_IRONGAUNTLETS_HELL', 'T6_2H_IRONGAUNTLETS_HELL',
    'T7_2H_IRONGAUNTLETS_HELL', 'T8_2H_IRONGAUNTLETS_HELL', 'UNIQUE_MOUNT_GIANTSTAG_FOUNDER_EPIC',
  ]);

  function excluded(it) {
    const id = it['@uniquename'];
    if (NO_ICON.has(id)) return true;
    if (/TEST|PROTOTYPE|GAMEMASTER|VANITY|_NONTRADABLE|TELLAFRIEND/.test(id)) return true;
    if (EXCLUDED_SHOP.has(it['@shopcategory'])) return true;
    if (EXCLUDED_SUB.has(it['@shopsubcategory1'])) return true;
    // UNIQUE_* son cosméticos, salvo algunas monturas raras.
    if (id.startsWith('UNIQUE_') && it['@slottype'] !== 'mount') return true;
    // Pociones: solo las de la categoría «potions» (fuera fuegos artificiales y eventos).
    if (it['@slottype'] === 'potion' && it['@shopsubcategory1'] !== 'potions') return true;
    // Capas «other»: decorativas y estandartes de arena, sin uso en combate.
    if (it['@slottype'] === 'cape' && it['@shopsubcategory1'] === 'other') return true;
    return false;
  }

  const out = [];
  const stats = {};
  for (const col of COLLECTIONS) {
    for (const it of items[col] ?? []) {
      const slot = it['@slottype'];
      if (!SLOTS.has(slot) || excluded(it)) continue;
      const id = it['@uniquename'];
      const name = names.get(id);
      if (!name || (!name.es && !name.en)) continue;

      const ench = asArray(it.enchantments?.enchantment)
        .map((e) => Number(e['@enchantmentlevel']))
        .filter((n) => n > 0)
        .sort((a, b) => a - b);

      const entry = {
        id,
        s: slot,
        t: Number(it['@tier']),
        c: it['@shopsubcategory1'],
        es: name.es ?? name.en,
        en: name.en ?? name.es,
      };
      if (ench.length) entry.e = ench.at(-1); // encantamiento máximo; 1..e disponibles
      if (it['@twohanded'] === 'true') entry.h = 1;
      out.push(entry);
      stats[slot] = (stats[slot] ?? 0) + 1;
    }
  }

  out.sort((a, b) => a.s.localeCompare(b.s) || a.c.localeCompare(b.c) || a.t - b.t || a.id.localeCompare(b.id));


  const missing = [...SLOTS].filter((s) => !stats[s]);
  if (missing.length) throw new Error(`Faltan objetos en las ranuras: ${missing.join(', ')}`);
  return { catalog: { generated: new Date().toISOString(), items: out }, stats };
}
