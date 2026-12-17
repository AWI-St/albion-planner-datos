// Catálogo reducido de objetos para la app (equipo de combate y de recolección, consumibles, pescado y monturas), a partir de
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
  // «bag»: no se elige en las builds, pero así las bolsas tienen nombre en las muertes y el informe de raid.
  const SLOTS = new Set(['mainhand', 'offhand', 'head', 'armor', 'shoes', 'cape', 'bag', 'potion', 'food', 'mount']);

  // Categorías de tienda que no se usan en builds.
  // Ojo: no excluir "head" (es la categoría de casi todos los cascos).
  // «gathering» (gorros, botas, atuendos, mochilas y herramientas de recolección) y el pescado para comer
  // (que va en «crafting») sí entran: hay builds que los usan.
  const EXCLUDED_SHOP = new Set(['vanity', 'crafting']);
  const EXCLUDED_SUB = new Set(['guilds']);

  function asArray(x) {
    return x == null ? [] : Array.isArray(x) ? x : [x];
  }

  // Objetos sin icono en render.albiononline.com (404): no publicados o retirados.
  const NO_ICON = new Set([
    'T4_2H_IRONGAUNTLETS_HELL', 'T5_2H_IRONGAUNTLETS_HELL', 'T6_2H_IRONGAUNTLETS_HELL',
    'T7_2H_IRONGAUNTLETS_HELL', 'T8_2H_IRONGAUNTLETS_HELL', 'UNIQUE_MOUNT_GIANTSTAG_FOUNDER_EPIC',
  ]);

  // Pescado crudo que se come (va en la ranura de comida).
  function isFish(it) {
    return it['@slottype'] === 'food' && it['@shopsubcategory1'] === 'fish';
  }

  // Categoría con la que se agrupa en el buscador: la de recolección lleva delante «gathering_».
  function categoryOf(it) {
    const c = it['@shopsubcategory1'];
    return it['@shopcategory'] === 'gathering' ? `gathering_${c}` : c;
  }

  function excluded(it) {
    const id = it['@uniquename'];
    if (NO_ICON.has(id)) return true;
    if (/TEST|PROTOTYPE|GAMEMASTER|VANITY|_NONTRADABLE|TELLAFRIEND/.test(id)) return true;
    if (EXCLUDED_SHOP.has(it['@shopcategory']) && !isFish(it)) return true;
    // Cebos y demás de recolección que no van en ninguna ranura ya quedan fuera por la ranura.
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
        c: categoryOf(it),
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


  renameSpecials(out);

  const missing = [...SLOTS].filter((s) => !stats[s]);
  if (missing.length) throw new Error(`Faltan objetos en las ranuras: ${missing.join(', ')}`);
  return { catalog: { generated: new Date().toISOString(), items: out }, stats };
}

const ES_AFFIX = /^(.*\S)\s+(del|de la|de los)\s+(principiante|novato|obrero|iniciado|adepto|experto|maestro|gran maestro|anciano)$/i;
const EN_AFFIX = /^(Beginner's|Novice's|Journeyman's|Adept's|Expert's|Master's|Grandmaster's|Elder's)\s+(.*)$/;

/**
 * Algunos objetos tienen en un tier un nombre propio en vez del de su arma (el gran hacha T8 es
 * «La mano de Khor», el libro de hechizos T8 «Diario de Rosalia»). Se les pone el nombre normal
 * de su tier («Gran hacha del anciano») a partir del mismo objeto en otro tier.
 */
function renameSpecials(items) {
  const byId = new Map(items.map((it) => [it.id, it]));
  // Cómo se escribe el tier en cada idioma, según los demás objetos de ese tier.
  const words = { es: new Map(), en: new Map() };
  const count = (m, t, w) => {
    const k = `${t}|${w}`;
    m.set(k, (m.get(k) ?? 0) + 1);
  };
  for (const it of items) {
    const es = ES_AFFIX.exec(it.es);
    if (es) count(words.es, it.t, `${es[2]} ${es[3]}`);
    const en = EN_AFFIX.exec(it.en);
    if (en) count(words.en, it.t, en[1]);
  }
  const best = (m, t) => [...m].filter(([k]) => k.startsWith(`${t}|`)).sort((a, b) => b[1] - a[1])[0]?.[0].split('|')[1];

  for (const it of items) {
    const m = /^T(\d)_(.+)$/.exec(it.id);
    if (!m) continue;
    const siblings = [1, 2, 3, 4, 5, 6, 7, 8].filter((t) => t !== it.t).map((t) => byId.get(`T${t}_${m[2]}`)).filter(Boolean);
    if (!ES_AFFIX.test(it.es)) {
      const sib = siblings.map((x) => ES_AFFIX.exec(x.es)).find(Boolean);
      const w = best(words.es, it.t);
      if (sib && w) it.es = `${sib[1]} ${w}`;
    }
    if (!EN_AFFIX.test(it.en)) {
      const sib = siblings.map((x) => EN_AFFIX.exec(x.en)).find(Boolean);
      const w = best(words.en, it.t);
      if (sib && w) it.en = `${w} ${sib[2]}`;
    }
  }
}
