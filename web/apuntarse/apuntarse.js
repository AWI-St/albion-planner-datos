// Página para apuntarse a una composición de Albion Planner sin tener la app.
// El enlace es …/apuntarse/#<id>.<clave>: lo que va tras «#» no se envía a ningún servidor.
// Todo lo que escriben otros se pinta como texto (textContent), nunca como HTML.
//
// Pensada para ir al grano: se pinta al momento lo último visto (si ya se abrió antes), un toque en
// un sitio libre apunta (el nombre se pide solo la primera vez, ahí mismo) y el cambio se ve antes
// de que conteste el servidor. La lista se refresca sola y solo se repinta si algo ha cambiado.
(() => {
  'use strict';
  const CFG = window.ALBION_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const m = /^#([0-9a-f-]{36})\.([0-9a-f]{48})$/i.exec(location.hash);
  const estado = $('estado');

  $('abrir-app').href = `es.albionplanner.app://apuntarse/${location.hash}`;

  const fallo = (t) => {
    estado.className = 'fallo';
    estado.textContent = t;
    estado.hidden = false;
    $('app').hidden = true;
  };
  if (!m) return fallo('Este enlace está incompleto. Pide al organizador que te lo vuelva a pasar.');
  if (!CFG.url || !CFG.key) return fallo('Los enlaces para apuntarse estarán disponibles pronto.');
  const [, id, clave] = m;

  // Id aleatorio de este navegador: ocupa un sitio y solo puede cambiar el suyo.
  let dispositivo = localStorage.getItem('albion.dispositivo.v1');
  if (!dispositivo) localStorage.setItem('albion.dispositivo.v1', (dispositivo = crypto.randomUUID()));
  const NOMBRE = 'albion.apuntarse.nombre.v1';
  const CACHE = `albion.apuntarse.vista.${id}`;
  const miNombre = () => (localStorage.getItem(NOMBRE) || '').trim();

  async function rpc(fn, args) {
    let r;
    try {
      r = await fetch(`${CFG.url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: CFG.key, Authorization: `Bearer ${CFG.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      });
    } catch {
      throw new Error('No hay conexión. Prueba otra vez en un momento.');
    }
    const text = await r.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* respuesta rara */
    }
    if (!r.ok) throw new Error((data && data.message) || 'Algo ha fallado. Prueba otra vez.');
    return data;
  }

  let avisoT;
  function aviso(t) {
    const a = $('aviso');
    a.textContent = t;
    a.hidden = false;
    clearTimeout(avisoT);
    avisoT = setTimeout(() => (a.hidden = true), 3500);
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
    img.width = img.height = 40;
    img.decoding = 'async';
    return img;
  };
  const cuando = (iso) => {
    const d = new Date(iso);
    const dia = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    return `${dia} a las ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
  };
  const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#cccccc');
  const buildDe = (v, hueco) => v.datos.builds.find((b) => b.id === hueco.split(':')[0]);
  const sitio = (v, hueco) => {
    const b = buildDe(v, hueco);
    if (!b) return 'tu sitio';
    const g = v.datos.grupos[b.grupo];
    return g && g.nombre ? `${b.nombre} (${g.nombre})` : b.nombre;
  };

  let vista = null;
  let firma = '';
  let ocupado = false;

  // ---------- datos ----------

  function poner(v, desdeCache) {
    const f = JSON.stringify(v);
    if (f === firma) return;
    firma = f;
    vista = v;
    if (!desdeCache) {
      try {
        localStorage.setItem(CACHE, f);
      } catch {
        /* sin espacio: da igual */
      }
    }
    pintar();
  }

  async function cargar() {
    try {
      poner(await rpc('ver_convocatoria', { p_id: id, p_clave: clave, p_dispositivo: dispositivo }), false);
    } catch (e) {
      if (/no válido/.test(e.message)) {
        localStorage.removeItem(CACHE);
        fallo('Este enlace ya no existe o el organizador lo ha cambiado. Pídele el nuevo.');
      } else if (!vista) fallo(e.message);
    }
  }

  // Cambia la lista al momento y luego lo confirma con el servidor (si falla, se vuelve a lo real).
  async function accion(fn, args, provisional, ok) {
    if (ocupado) return;
    ocupado = true;
    const antes = vista;
    if (provisional) {
      vista = provisional;
      pintar();
    }
    try {
      await rpc(fn, args);
      aviso(ok);
    } catch (e) {
      vista = antes;
      pintar();
      aviso(e.message);
    } finally {
      ocupado = false;
      firma = '';
      await cargar();
    }
  }

  function apuntar(hueco, nombre) {
    localStorage.setItem(NOMBRE, nombre);
    const mio = vista.apuntados.find((a) => a.mio);
    const otros = vista.apuntados.filter((a) => !a.mio);
    const provisional = { ...vista, apuntados: [...otros, { hueco, nombre, mio: true, pendiente: true }] };
    const ok =
      mio && mio.hueco === hueco ? `Ahora sales como «${nombre}».` : mio ? `Te has cambiado a ${sitio(vista, hueco)}.` : `¡Listo! Vas de ${sitio(vista, hueco)}.`;
    accion('apuntarse', { p_id: id, p_clave: clave, p_hueco: hueco, p_nombre: nombre, p_dispositivo: dispositivo }, provisional, ok);
  }

  function quitarme() {
    const provisional = { ...vista, apuntados: vista.apuntados.filter((a) => !a.mio) };
    accion('desapuntarse', { p_id: id, p_clave: clave, p_dispositivo: dispositivo }, provisional, 'Te has quitado. Tu sitio queda libre.');
  }

  // ---------- hoja para el nombre ----------

  let alAceptar = null;
  function pedirNombre(titulo, boton, hecho) {
    $('hoja-titulo').textContent = titulo;
    $('hoja-si').textContent = boton;
    const input = $('nombre');
    input.value = miNombre();
    alAceptar = hecho;
    $('hoja').hidden = false;
    setTimeout(() => input.focus(), 50);
  }
  const cerrarHoja = () => {
    $('hoja').hidden = true;
    alAceptar = null;
  };
  $('hoja-no').onclick = cerrarHoja;
  $('hoja').onclick = (e) => e.target === $('hoja') && cerrarHoja();
  // Sin <form>: la política de seguridad de la página (form-action 'none') bloquea enviarlos.
  const aceptar = () => {
    const n = $('nombre').value.trim();
    if (!n) {
      $('nombre').focus();
      return;
    }
    const f = alAceptar;
    cerrarHoja();
    if (f) f(n);
  };
  $('hoja-si').onclick = aceptar;
  $('nombre').addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), aceptar()));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !$('hoja').hidden && cerrarHoja());

  function tocarLibre(hueco) {
    const n = miNombre();
    if (n) return apuntar(hueco, n);
    pedirNombre(`Apuntarte de ${sitio(vista, hueco)}`, 'Apuntarme', (nombre) => apuntar(hueco, nombre));
  }

  // ---------- pintar ----------

  function pintar() {
    const v = vista;
    estado.hidden = true;
    $('app').hidden = false;
    document.title = `${v.datos.nombre} · Apuntarse`;
    $('titulo').textContent = v.datos.nombre;

    const total = v.datos.builds.reduce((s, b) => s + Math.max(1, b.cantidad), 0);
    const libres = Math.max(0, total - v.apuntados.length);
    const quedan = libres === 0 ? 'No quedan sitios libres' : libres === 1 ? 'Queda 1 sitio libre' : `Quedan ${libres} sitios libres de ${total}`;
    $('resumen').textContent = v.abierta ? `${quedan} · Cierra el ${cuando(v.caduca)}` : 'El organizador ha cerrado las inscripciones.';
    $('nota').hidden = !v.datos.nota;
    $('nota').textContent = v.datos.nota || '';

    // Tu sitio, arriba del todo.
    const mio = v.apuntados.find((a) => a.mio);
    const yo = $('yo');
    yo.replaceChildren();
    yo.hidden = !mio;
    if (mio) {
      const t = el('p', 'yo-texto');
      t.append(el('span', 'yo-check', '✓'), ' Vas de ', el('strong', null, sitio(v, mio.hueco)), ' como ', el('strong', null, mio.nombre));
      yo.append(t);
      if (v.abierta) {
        const bs = el('div', 'yo-botones');
        const cn = el('button', 'sec', 'Cambiar nombre');
        cn.onclick = () => pedirNombre('Cambiar tu nombre', 'Guardar', (n) => apuntar(mio.hueco, n));
        const q = el('button', 'sec peligro', 'Quitarme');
        q.onclick = quitarme;
        bs.append(cn, q);
        yo.append(bs);
      }
    }

    const ayuda = $('ayuda');
    ayuda.replaceChildren();
    if (v.abierta) {
      if (mio) ayuda.textContent = '¿Prefieres otro rol? Toca un sitio libre y te cambias.';
      else if (libres === 0) ayuda.textContent = 'Está todo cogido. Si alguien se quita, aparecerá aquí.';
      else {
        const n = miNombre();
        ayuda.append(n ? 'Toca un sitio libre y listo. Te apuntas como ' : 'Toca un sitio libre para apuntarte.');
        if (n) {
          ayuda.append(el('strong', null, n), ' · ');
          const c = el('button', 'enlace', 'cambiar');
          c.onclick = () => pedirNombre('¿Cómo te llamas en el juego?', 'Guardar', (nn) => (localStorage.setItem(NOMBRE, nn), pintar()));
          ayuda.append(c);
        }
      }
    }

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
              const fila = el('div', `hueco ocupado${a.mio ? ' mio' : ''}${a.pendiente ? ' pendiente' : ''}`);
              fila.append(el('span', null, a.nombre));
              if (a.mio) fila.append(el('em', null, a.pendiente ? 'apuntando…' : 'tú'));
              caja.append(fila);
            } else if (v.abierta) {
              const libre = el('button', 'hueco libre');
              libre.append(el('span', null, 'Libre'), el('span', 'pillo', mio ? 'Cambiarme aquí' : 'Apuntarme'));
              libre.onclick = () => tocarLibre(h);
              caja.append(libre);
            } else caja.append(el('div', 'hueco libre cerrado', 'Libre'));
          }
          sec.append(caja);
        });
      lista.append(sec);
    });
  }

  // Lo último visto, al instante; luego lo real.
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) || 'null');
    if (c && c.datos) poner(c, true);
  } catch {
    /* nada */
  }
  cargar();
  const refrescar = () => document.visibilityState === 'visible' && !ocupado && $('hoja').hidden && cargar();
  setInterval(refrescar, 8000);
  document.addEventListener('visibilitychange', refrescar);
})();
