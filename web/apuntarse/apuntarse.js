// Página para apuntarse a una composición de Albion Planner sin tener la app.
// El enlace es …/apuntarse/#<id>.<clave>: lo que va tras «#» no se envía a ningún servidor.
// Todo lo que escriben otros se pinta como texto (textContent), nunca como HTML.
(() => {
  'use strict';
  const CFG = window.ALBION_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const m = /^#([0-9a-f-]{36})\.([0-9a-f]{48})$/i.exec(location.hash);
  const estado = $('estado');

  $('abrir-app').href = `es.albionplanner.app://apuntarse/${location.hash}`;

  if (!m) {
    estado.textContent = 'Enlace incompleto. Pide al organizador que te lo vuelva a enviar.';
    return;
  }
  if (!CFG.url || !CFG.key) {
    estado.textContent = 'Los enlaces para apuntarse estarán disponibles pronto.';
    return;
  }
  const [, id, clave] = m;

  // Id aleatorio de este navegador: ocupa un hueco y solo puede cambiar el suyo.
  let dispositivo = localStorage.getItem('albion.dispositivo.v1');
  if (!dispositivo) localStorage.setItem('albion.dispositivo.v1', (dispositivo = crypto.randomUUID()));
  const nombre = $('nombre');
  nombre.value = localStorage.getItem('albion.apuntarse.nombre.v1') || '';
  nombre.addEventListener('change', () => localStorage.setItem('albion.apuntarse.nombre.v1', nombre.value.trim()));
  nombre.addEventListener('input', () => vista && pintar(vista));

  async function rpc(fn, args) {
    let r;
    try {
      r = await fetch(`${CFG.url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: CFG.key, Authorization: `Bearer ${CFG.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      });
    } catch {
      throw new Error('Sin conexión. Prueba otra vez.');
    }
    const text = await r.text();
    const data = text ? JSON.parse(text) : null;
    if (!r.ok) throw new Error((data && data.message) || 'Algo ha fallado. Prueba otra vez.');
    return data;
  }

  let avisoT;
  function aviso(t) {
    const a = $('aviso');
    a.textContent = t;
    a.hidden = false;
    clearTimeout(avisoT);
    avisoT = setTimeout(() => (a.hidden = true), 3000);
  }

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const icono = (arma) => {
    const [i, e] = arma.split('@');
    const img = el('img');
    img.src = `https://render.albiononline.com/v1/item/${encodeURIComponent(e ? `${i}@${e}` : i)}.png?size=64`;
    img.alt = '';
    img.loading = 'lazy';
    return img;
  };
  const fecha = (iso) => new Date(iso).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#cccccc');

  let vista = null;
  let ocupado = false;

  async function cargar() {
    try {
      vista = await rpc('ver_convocatoria', { p_id: id, p_clave: clave, p_dispositivo: dispositivo });
      pintar(vista);
    } catch (e) {
      if (!vista) estado.textContent = /no válido/.test(e.message) ? 'Este enlace no existe o lo han cambiado. Pide el enlace nuevo al organizador.' : e.message;
    }
  }

  async function accion(fn, args, ok) {
    if (ocupado) return;
    ocupado = true;
    try {
      await rpc(fn, args);
      aviso(ok);
    } catch (e) {
      aviso(e.message);
    } finally {
      ocupado = false;
      await cargar();
    }
  }

  function apuntar(hueco) {
    const n = nombre.value.trim();
    if (!n) {
      aviso('Escribe primero tu nombre');
      nombre.focus();
      return;
    }
    localStorage.setItem('albion.apuntarse.nombre.v1', n);
    const yaEstaba = vista.apuntados.some((a) => a.mio);
    accion('apuntarse', { p_id: id, p_clave: clave, p_hueco: hueco, p_nombre: n, p_dispositivo: dispositivo }, yaEstaba ? 'Te has cambiado de hueco' : 'Te has apuntado');
  }

  function pintar(v) {
    estado.hidden = true;
    $('app').hidden = false;
    document.title = `${v.datos.nombre} · Apuntarse`;
    $('titulo').textContent = v.datos.nombre;
    $('caduca').textContent = v.abierta ? `Abierto hasta el ${fecha(v.caduca)}` : 'El organizador ha cerrado las inscripciones.';
    $('nota').hidden = !v.datos.nota;
    $('nota').textContent = v.datos.nota || '';
    const mio = v.apuntados.find((a) => a.mio);
    $('ayuda').textContent = !v.abierta ? '' : mio ? 'Toca otro hueco libre para cambiarte.' : 'Toca un hueco libre para apuntarte.';

    const cambiar = $('cambiar');
    const n = nombre.value.trim();
    cambiar.hidden = !(mio && n && n !== mio.nombre && v.abierta);
    cambiar.textContent = `Cambiar mi nombre a «${n}»`;
    cambiar.onclick = () => apuntar(mio.hueco);

    const ocupados = new Map(v.apuntados.map((a) => [a.hueco, a]));
    const lista = $('lista');
    lista.replaceChildren();
    const partes = v.datos.partes || [];
    v.datos.grupos.forEach((g, gi) => {
      // Con varias partys, el nombre de cada una antes de sus grupos.
      if (partes.length > 1 && (gi === 0 || (v.datos.grupos[gi - 1].parte || 0) !== (g.parte || 0))) {
        lista.append(el('h2', 'party', (partes[g.parte || 0] || {}).nombre || ''));
      }
      const sec = el('section', 'grupo');
      sec.style.setProperty('--g', color(g.color));
      sec.append(el('h2', null, g.nombre));
      v.datos.builds
        .filter((b) => b.grupo === gi)
        .forEach((b) => {
          const caja = el('div', 'build');
          const cab = el('div', 'cab');
          cab.append(b.arma ? icono(b.arma) : el('span', 'sin'), el('span', null, b.nombre));
          if (b.cantidad > 1) cab.append(el('span', 'n', `×${b.cantidad}`));
          caja.append(cab);
          for (let i = 0; i < Math.max(1, b.cantidad); i++) {
            const h = `${b.id}:${i}`;
            const a = ocupados.get(h);
            if (a) {
              const fila = el('div', `hueco ocupado${a.mio ? ' mio' : ''}`);
              const quien = el('span', null, a.nombre);
              if (a.mio) quien.append(' ', el('em', null, '(tú)'));
              fila.append(quien);
              if (a.mio && v.abierta) {
                const q = el('button', 'quitar', 'Quitarme');
                q.onclick = () => accion('desapuntarse', { p_id: id, p_clave: clave, p_dispositivo: dispositivo }, 'Te has quitado');
                fila.append(q);
              }
              caja.append(fila);
            } else if (v.abierta) {
              const libre = el('button', 'hueco libre', 'Libre · apuntarme');
              libre.onclick = () => apuntar(h);
              caja.append(libre);
            } else caja.append(el('div', 'hueco libre', 'Libre'));
          }
          sec.append(caja);
        });
      lista.append(sec);
    });
  }

  cargar();
  setInterval(() => document.visibilityState === 'visible' && cargar(), 8000);
})();
