// Informe de raid publicado desde la app: …/informe/#<id>.<clave>. Solo lectura.
(() => {
  'use strict';
  const CFG = window.ALBION_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, texto) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (texto != null) e.textContent = texto;
    return e;
  };
  const tono = (estado) => (estado === 'revisar' ? 'revisar' : estado === 'build' ? 'build' : '');
  const fallo = (texto) => {
    $('estado').replaceChildren(el('p', 'aviso', texto));
  };

  async function cargar() {
    const m = /^#([0-9a-f-]{36})\.([0-9a-f]{48})$/i.exec(location.hash);
    if (!m) return fallo('Este enlace está incompleto. Pide al organizador que lo vuelva a compartir.');
    let r;
    try {
      r = await fetch(`${CFG.url}/rest/v1/rpc/ver_informe`, {
        method: 'POST',
        headers: { apikey: CFG.key, Authorization: `Bearer ${CFG.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_id: m[1], p_clave: m[2] }),
      });
    } catch {
      return fallo('No hay conexión. Prueba otra vez en un momento.');
    }
    if (!r.ok) return fallo('No se encuentra el informe: puede que haya caducado (duran 90 días) o que el enlace esté mal.');
    const { datos, actualizado } = await r.json();
    pintar(datos, actualizado);
  }

  function seccion(titulo) {
    const h = el('h2', null, titulo);
    $('informe').append(h);
  }

  function pintar(d, actualizado) {
    const a = $('informe');
    document.title = `${d.titulo} · Informe de raid`;
    a.append(el('h1', null, d.titulo), el('p', 'sub', [d.servidor, d.cuando, d.tier ? `Tier ${d.tier}` : null, d.reparto === 'split' ? 'Split de loot' : 'Reequipo'].filter(Boolean).join(' · ')));
    const tiles = el('div', 'tiles');
    for (const [n, t] of d.resumen || []) {
      const x = el('div', 'tile');
      x.append(el('b', null, n), el('span', null, t));
      tiles.append(x);
    }
    a.append(tiles);
    for (const av of d.avisos || []) a.append(el('p', 'aviso', av));

    seccion('Muertes de la party');
    if (!(d.muertes || []).length) a.append(el('p', 'peq', 'Nadie de la party murió.'));
    for (const x of d.muertes || []) {
      const c = el('div', 'muerte');
      c.append(el('strong', tono(x.estado), x.nombre), el('p', 'peq', x.linea));
      for (const f of x.fallos || []) c.append(el('p', `peq ${tono(f.estado)}`, f.texto));
      if (x.perdido) c.append(el('p', 'peq', `Perdió: ${x.perdido}`));
      a.append(c);
    }

    if (d.reparto === 'split' && d.split) {
      seccion('Split de loot');
      const s = el('div', 'split');
      for (const [k, v] of [
        ['Loot total', d.split.loot],
        ['Coste de reparación', `− ${d.split.reparacion}`],
        ['Jugadores que entran', d.split.jugadores],
      ])
        s.append(el('span', null, k), el('span', 'v', v));
      a.append(s);
      const p = el('div', 'porjugador');
      p.append(el('span', 'peq', 'Para cada jugador'), el('b', null, d.split.porJugador));
      a.append(p, el('p', 'peq', `Entran en el reparto: ${(d.split.nombres || []).join(', ') || 'nadie'}.`));
      // Los que entraron con la raid iniciada, aparte.
      if ((d.split.tarde || []).length) {
        a.append(el('p', 'peq', 'Entraron tarde (pidió – confirmado):'));
        for (const t of d.split.tarde) a.append(el('p', 'peq', `${t.nombre} · ${t.horas} · ${t.parte} · ${t.plata}`));
      }
    } else {
      seccion('Reequipar');
      if (!(d.reequipo || []).length) a.append(el('p', 'peq', 'No hay nada que reequipar.'));
      for (const x of d.reequipo || []) {
        const f = el('div', 'fila');
        const izq = el('div');
        izq.append(el('div', null, x.texto));
        const q = el('div', 'q');
        (x.quien || []).forEach((p, i) => {
          if (i) q.append(', ');
          q.append(el('span', tono(p.estado), p.nombre));
        });
        izq.append(q);
        f.append(izq, el('b', null, x.precio));
        a.append(f);
      }
      if ((d.reequipo || []).length) a.append(el('p', 'total', d.total), el('p', 'leyenda', d.notaReequipo));
    }

    seccion('Por jugador');
    const t = el('table');
    const cab = el('tr');
    for (const h of ['Jugador', 'K', 'A', 'M']) cab.append(el('th', null, h));
    t.append(cab);
    for (const j of d.jugadores || []) {
      const tr = el('tr', j.fuera ? 'fuera' : '');
      const nom = el('td', tono(j.estado), j.nombre);
      if (j.fuera) nom.append(el('span', 'etq', d.reparto === 'split' ? '(fuera del reparto)' : '(sin reequipo)'));
      tr.append(nom, el('td', null, String(j.k)), el('td', null, String(j.a)), el('td', null, String(j.m)));
      t.append(tr);
    }
    a.append(t, el('p', 'leyenda', 'Solo cuentan las peleas contra jugadores. K: golpe final; A: participó en la kill; «—»: no se encontró en el juego.'));

    if (d.reparto !== 'split' && (d.porJugador || []).length) {
      seccion('Reequipo por jugador');
      for (const p of d.porJugador) {
        const c = el('div', 'pj');
        c.append(el('strong', tono(p.estado), p.nombre));
        if (p.nota) c.append(el('p', 'peq revisar', p.nota));
        const ul = el('ul');
        for (const it of p.items || []) ul.append(el('li', tono(it.estado), it.texto));
        c.append(ul);
        a.append(c);
      }
      a.append(el('p', 'leyenda', 'Naranja: revisar a mano (sin build, o por debajo del tier de la party: se apunta con el tier que llevaba). Ámbar: no es de su build.'));
    }
    a.append(el('p', 'pie', `Actualizado: ${new Date(actualizado).toLocaleString('es-ES')} · Albion Planner`));
    $('estado').hidden = true;
    a.hidden = false;
  }

  window.addEventListener('hashchange', () => location.reload());
  cargar();
})();
