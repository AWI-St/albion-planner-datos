// Página para apuntarse a una composición de Albion Planner sin tener la app.
// El enlace es …/apuntarse/#<id>.<clave>: lo que va tras «#» no se envía a ningún servidor.
// Todo lo que escriben otros se pinta como texto (textContent), nunca como HTML.
//
// Pensada para ir al grano: se pinta al momento lo último visto (si ya se abrió antes), un toque en
// un sitio libre apunta (el nombre se pide solo la primera vez, ahí mismo) y el cambio se ve antes
// de que conteste el servidor. La lista se refresca sola y solo se repinta si algo ha cambiado.
//
// También se puede entrar con Discord (opcional): el nombre queda en la cuenta, la misma de la app.
// Al volver de Discord la dirección trae la sesión tras «#»; se usa una vez para leer o crear el
// perfil, se borra de la dirección al momento y no se guarda.
(() => {
  'use strict';
  const CFG = window.ALBION_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const VUELTA = 'albion.apuntarse.vuelta.v1';
  const DISCORD = 'albion.apuntarse.discord.v1';

  // ¿Volvemos de Discord? Recuperar el enlace de la convocatoria y quedarse con la sesión.
  let vuelta = null;
  let token = null;
  if (/[#&](access_token|error)=/.test(location.hash)) {
    const p = new URLSearchParams(location.hash.slice(1));
    token = p.get('access_token');
    // En localStorage y no en sessionStorage: en el móvil, Discord suele abrir su app y volver en
    // una pestaña nueva, que no ve la sessionStorage de la anterior. Vale 30 minutos.
    try {
      vuelta = JSON.parse(localStorage.getItem(VUELTA) || 'null');
      if (vuelta && Date.now() - (vuelta.t || 0) > 30 * 60_000) vuelta = null;
    } catch {
      /* nada */
    }
    localStorage.removeItem(VUELTA);
    history.replaceState(null, '', location.pathname + location.search + ((vuelta && vuelta.hash) || ''));
    if (!token) vuelta = { ...(vuelta || {}), error: p.get('error_description') || 'No se pudo entrar con Discord.' };
  }
  const m = /^#([0-9a-f-]{36})\.([0-9a-f]{48})$/i.exec(location.hash);
  const estado = $('estado');

  $('abrir-app').href = `es.albionplanner.app://apuntarse/${location.hash}`;

  const fallo = (t) => {
    estado.className = 'fallo';
    estado.textContent = t;
    estado.hidden = false;
    $('app').hidden = true;
  };
  if (!m) {
    if (token) return fallo('Has entrado con Discord, pero no sabemos a qué convocatoria ibas. Vuelve a abrir el enlace que te pasaron.');
    return fallo('Este enlace está incompleto. Pide al organizador que te lo vuelva a pasar.');
  }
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

  // Refresco ligero: se manda la huella de la party que ya tenemos y, si no ha cambiado,
  // solo vuelven los apuntados (~1 KB en vez de toda la party). Si el servidor aún no
  // tiene esa función, se usa la consulta completa de siempre.
  let ligera = true;
  async function cargar() {
    try {
      let v = null;
      if (ligera) {
        try {
          const tengo = vista && vista.datos && vista.huella ? vista.huella : null;
          const r = await rpc('ver_apuntados', { p_id: id, p_clave: clave, p_dispositivo: dispositivo, p_huella: tengo });
          v = r.datos ? r : { ...r, datos: vista.datos };
        } catch (e) {
          if (!/could not find the function/i.test(e.message)) throw e;
          ligera = false;
        }
      }
      if (!v) v = await rpc('ver_convocatoria', { p_id: id, p_clave: clave, p_dispositivo: dispositivo });
      poner(v, false);
    } catch (e) {
      if (/no válido/.test(e.message)) {
        localStorage.removeItem(CACHE);
        fallo('Este enlace ya no existe o el organizador lo ha cambiado. Pídele el nuevo.');
      } else if (!vista) fallo(e.message);
    }
  }

  // Cambia la lista al momento y luego lo confirma con el servidor (si falla, se vuelve a lo real).
  async function accion(fn, args, provisional, ok, luego) {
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
      if (luego) luego();
      // Si la raid está vinculada a Discord, el bot actualiza allí la lista.
      fetch('/api/discord/actualizar', { method: 'POST', body: JSON.stringify({ id: args.p_id }) }).catch(() => undefined);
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

  /** «21:43» en la hora de quien mira. */
  const horaLocal = (iso) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

  function apuntar(hueco, nombre) {
    localStorage.setItem(NOMBRE, nombre);
    const mio = vista.apuntados.find((a) => a.mio);
    const otros = vista.apuntados.filter((a) => !a.mio);
    const provisional = { ...vista, apuntados: [...otros, { hueco, nombre, mio: true, pendiente: true }] };
    const mismo = mio && mio.hueco === hueco;
    const ok = vista.iniciada && !mismo
      ? `La raid ya ha empezado: el organizador tiene que confirmarte en ${sitio(vista, hueco)}.`
      : mismo ? `Ahora sales como «${nombre}».` : mio ? `Te has cambiado a ${sitio(vista, hueco)}.` : `¡Listo! Vas de ${sitio(vista, hueco)}.`;
    accion('apuntarse', { p_id: id, p_clave: clave, p_hueco: hueco, p_nombre: nombre, p_dispositivo: dispositivo }, provisional, ok, () => {
      if (!mismo) verBuild(hueco);
    });
  }

  // ---------- el caller reparte los roles: decir qué puedes llevar ----------

  const COMODIN = '*';
  const MAX_OPCIONES = 10;
  // Lo marcado y aún sin guardar, en orden de preferencia (null: nada tocado).
  let elegidas = null;
  const yoCandidato = (v) => (v.candidatos || []).find((c) => c.mio);
  const guardadas = (v) => {
    const yo = yoCandidato(v);
    return (yo && yo.opciones) || [];
  };
  const existe = (v, o) => o === COMODIN || v.datos.builds.some((b) => b.id === o);
  const marcadas = (v) => (elegidas || guardadas(v)).filter((o) => existe(v, o));
  const nombreOpcion = (v, o) => (o === COMODIN ? 'Lo que haga falta' : (v.datos.builds.find((b) => b.id === o) || {}).nombre || '');

  function marcar(o) {
    const l = marcadas(vista);
    if (l.includes(o)) elegidas = l.filter((x) => x !== o);
    // «Lo que haga falta» va siempre al final.
    else if (l.length >= MAX_OPCIONES) return aviso(`Como mucho ${MAX_OPCIONES} opciones.`);
    else elegidas = o !== COMODIN && l[l.length - 1] === COMODIN ? [...l.slice(0, -1), o, COMODIN] : [...l, o];
    pintar();
  }

  function proponer(nombre, opciones) {
    localStorage.setItem(NOMBRE, nombre);
    const yo = yoCandidato(vista);
    const mio = { id: 'yo', hueco: null, ...(yo || {}), nombre, opciones, mio: true };
    const provisional = {
      ...vista,
      candidatos: yo ? vista.candidatos.map((c) => (c.mio ? mio : c)) : [...(vista.candidatos || []), mio],
      apuntados: vista.apuntados.map((a) => (a.mio ? { ...a, nombre } : a)),
    };
    const ok = yo ? 'Guardado.' : '¡Listo! El caller te dará un rol.';
    accion('proponerse', { p_id: id, p_clave: clave, p_nombre: nombre, p_dispositivo: dispositivo, p_opciones: opciones }, provisional, ok, () => (elegidas = null));
  }

  function enviarOpciones() {
    const l = marcadas(vista);
    if (!l.length) return aviso('Marca al menos una build.');
    const n = miNombre();
    if (n) proponer(n, l);
    else pedirNombre('Apuntarte a la raid', 'Apuntarme', (nombre) => proponer(nombre, l));
  }

  function quitarme() {
    elegidas = null;
    const provisional = { ...vista, apuntados: vista.apuntados.filter((a) => !a.mio), candidatos: (vista.candidatos || []).filter((c) => !c.mio) };
    accion('desapuntarse', { p_id: id, p_clave: clave, p_dispositivo: dispositivo }, provisional, 'Te has quitado de la raid.');
  }

  // ---------- la build que te toca ----------

  // Solo informa: se cierra con «Vale» y no cambia nada.
  function verBuild(hueco) {
    const b = vista && buildDe(vista, hueco);
    if (!b) return;
    $('build-titulo').textContent = `Vas de ${b.nombre}`;
    const ul = $('build-lista');
    ul.replaceChildren();
    if (b.equipo && b.equipo.length) {
      for (const l of b.equipo) {
        const i = l.indexOf(': ');
        const li = el('li');
        if (i > 0) li.append(el('span', 'k', l.slice(0, i)), ' ', l.slice(i + 2));
        else li.textContent = l;
        ul.append(li);
      }
    } else ul.append(el('li', 'muted', 'El organizador no ha detallado el equipo de esta build.'));
    $('build-cambio').hidden = !vista.abierta || vista.modo === 'caller';
    $('build').hidden = false;
    $('build-ok').focus();
  }
  $('build-ok').onclick = () => ($('build').hidden = true);
  $('build').onclick = (e) => e.target === $('build') && ($('build').hidden = true);

  // ---------- hoja para el nombre ----------

  let alAceptar = null;
  let huecoPedido = null;
  function pedirNombre(titulo, boton, hecho, valor, hueco) {
    $('hoja-titulo').textContent = titulo;
    $('hoja-si').textContent = boton;
    const input = $('nombre');
    input.value = valor != null ? valor : miNombre();
    alAceptar = hecho;
    huecoPedido = hueco == null ? null : hueco;
    // CFG.discord: se activa cuando la dirección de esta página está permitida en Supabase (si no, Discord no vuelve aquí).
    $('discord-caja').hidden = !CFG.discord || !!localStorage.getItem(DISCORD);
    $('hoja').hidden = false;
    setTimeout(() => input.focus(), 50);
  }
  const cerrarHoja = () => {
    $('hoja').hidden = true;
    alAceptar = null;
  };
  $('hoja-no').onclick = cerrarHoja;
  $('hoja').onclick = (e) => e.target === $('hoja') && cerrarHoja();
  // ---------- ¿existe ese nombre en Albion? ----------

  const CONFIRMADO = 'albion.apuntarse.confirmado.v1';
  async function comprobar(n) {
    try {
      const r = await fetch(`/api/jugador?nombre=${encodeURIComponent(n)}`, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error();
      return await r.json();
    } catch {
      return { encontrado: false, error: true };
    }
  }

  // Si Albion no lo conoce (o no contesta), se pregunta si está bien escrito: «Sí» sigue, «No» vuelve a la hoja.
  async function validar(n, seguir, volver) {
    if (n === localStorage.getItem(CONFIRMADO)) return seguir(n);
    const r = await comprobar(n);
    if (r.encontrado) {
      localStorage.setItem(CONFIRMADO, n);
      return seguir(n);
    }
    $('confirma-titulo').textContent = r.error ? 'No hemos podido comprobar tu nombre' : 'No encontramos ese nombre en Albion';
    $('confirma-texto').textContent = r.error
      ? 'Albion no contesta ahora mismo. ¿Seguro que te llamas así en el juego?'
      : '¿Seguro que te llamas así en el juego?';
    $('confirma-nombre').textContent = n;
    $('hoja').hidden = true;
    $('confirma').hidden = false;
    $('confirma-si').focus();
    $('confirma-si').onclick = () => {
      $('confirma').hidden = true;
      localStorage.setItem(CONFIRMADO, n);
      seguir(n);
    };
    $('confirma-no').onclick = () => {
      $('confirma').hidden = true;
      volver(n);
    };
  }

  // Sin <form>: la política de seguridad de la página (form-action 'none') bloquea enviarlos.
  let comprobando = false;
  const aceptar = async () => {
    const n = $('nombre').value.trim();
    if (!n) {
      $('nombre').focus();
      return;
    }
    if (comprobando) return;
    comprobando = true;
    const boton = $('hoja-si');
    const texto = boton.textContent;
    boton.textContent = 'Comprobando…';
    boton.disabled = true;
    const f = alAceptar;
    const titulo = $('hoja-titulo').textContent;
    const hueco = huecoPedido;
    try {
      await validar(
        n,
        (ok) => {
          cerrarHoja();
          if (f) f(ok);
        },
        (mal) => {
          // Volver a la hoja con lo escrito, para corregirlo.
          pedirNombre(titulo, texto, f, mal, hueco);
          $('nombre').select();
        },
      );
    } finally {
      boton.textContent = texto;
      boton.disabled = false;
      comprobando = false;
    }
  };
  $('hoja-si').onclick = aceptar;
  $('nombre').addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), aceptar()));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !$('hoja').hidden && cerrarHoja());

  function tocarLibre(hueco) {
    const n = miNombre();
    if (n) return apuntar(hueco, n);
    pedirNombre(`Apuntarte de ${sitio(vista, hueco)}`, 'Apuntarme', (nombre) => apuntar(hueco, nombre), undefined, hueco);
  }

  // ---------- entrar con Discord ----------

  $('discord').onclick = () => {
    if (!CFG.url) return;
    // Lo escrito no se pierde: se guarda antes de ir a Discord.
    const escrito = $('nombre').value.trim();
    if (escrito) localStorage.setItem(NOMBRE, escrito);
    localStorage.setItem(VUELTA, JSON.stringify({ hash: location.hash, hueco: $('hoja').hidden ? null : huecoPedido, elegidas, t: Date.now() }));
    $('discord').disabled = true;
    $('discord').textContent = 'Abriendo Discord…';
    location.href = `${CFG.url}/auth/v1/authorize?provider=discord&redirect_to=${encodeURIComponent(location.origin + location.pathname)}`;
  };

  // Con la sesión recién llegada: el perfil de la cuenta. Si ya tiene nombre se usa (si no había uno
  // escrito); si no tiene, se le pone el escrito. La sesión no se guarda.
  async function trasDiscord() {
    const h = { apikey: CFG.key, Authorization: `Bearer ${token}` };
    const u = await fetch(`${CFG.url}/auth/v1/user`, { headers: h }).then((r) => (r.ok ? r.json() : null));
    if (!u || !u.id) throw new Error('No se pudo entrar con Discord.');
    const perfil = await fetch(`${CFG.url}/rest/v1/perfiles?select=alias&id=eq.${encodeURIComponent(u.id)}`, { headers: h }).then((r) =>
      r.ok ? r.json() : [],
    );
    let alias = perfil[0] && perfil[0].alias;
    const escrito = miNombre();
    if (!alias && /^[A-Za-z0-9_]{3,24}$/.test(escrito)) {
      const r = await fetch(`${CFG.url}/rest/v1/perfiles`, {
        method: 'POST',
        headers: { ...h, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ id: u.id, alias: escrito }),
      });
      if (r.ok) alias = escrito;
    }
    if (!escrito && alias) localStorage.setItem(NOMBRE, alias);
    localStorage.setItem(DISCORD, alias || '1');
    token = null;
  }

  // ---------- pintar ----------

  function pintar() {
    const v = vista;
    estado.hidden = true;
    $('app').hidden = false;
    document.title = `${v.datos.nombre} · Apuntarse`;
    $('titulo').textContent = v.datos.nombre;
    $('titular').hidden = !v.datos.titular;
    $('titular').textContent = v.datos.titular || '';

    const total = v.datos.builds.reduce((s, b) => s + Math.max(1, b.cantidad), 0);
    const libres = Math.max(0, total - v.apuntados.length);
    const quedan = libres === 0 ? 'No quedan sitios libres' : libres === 1 ? 'Queda 1 sitio libre' : `Quedan ${libres} sitios libres de ${total}`;
    const caller = v.modo === 'caller';
    const gente = (v.candidatos || []).length;
    if (caller) $('resumen').textContent = `${gente === 1 ? '1 apuntado' : `${gente} apuntados`} para ${total} sitios · ${v.abierta ? `Cierra el ${cuando(v.caduca)}` : 'Inscripciones cerradas'}`;
    else $('resumen').textContent = v.abierta ? `${quedan} · Cierra el ${cuando(v.caduca)}` : 'El organizador ha cerrado las inscripciones.';
    // Lo que falta por cubrir, por grupo (sumando los del mismo nombre de todas las partys).
    const cogidos = new Set(v.apuntados.map((a) => a.hueco));
    const faltan = new Map();
    for (const b of v.datos.builds) {
      const g = v.datos.grupos[b.grupo];
      const nombre = ((g && g.nombre) || 'Party').trim();
      for (let i = 0; i < Math.max(1, b.cantidad || 1); i++) {
        if (cogidos.has(`${b.id}:${i}`)) continue;
        const k = nombre.toLowerCase();
        const f = faltan.get(k) || { nombre, color: color(g && g.color), n: 0 };
        f.n++;
        faltan.set(k, f);
      }
    }
    const caja = $('faltan');
    caja.hidden = !v.abierta || !faltan.size;
    caja.replaceChildren(el('span', 'faltan-t', caller ? 'Por cubrir' : 'Faltan'));
    for (const f of faltan.values()) {
      const s = el('span', 'falta', f.nombre);
      s.style.setProperty('--g', f.color);
      s.prepend(el('strong', null, String(f.n)), ' ');
      caja.append(s);
    }
    $('reparto').hidden = !v.datos.reparto && !v.datos.hora && !v.datos.lugar;
    const salida = v.datos.hora || v.datos.lugar
      ? `Salida: ${[
          v.datos.hora &&
            `${new Date(v.datos.hora).toLocaleString('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} UTC`,
          v.datos.lugar,
        ]
          .filter(Boolean)
          .join(' · ')} · `
      : '';
    $('reparto').textContent = salida + (v.datos.reparto === 'split' ? 'Reparto: split de loot (a partes iguales)' : 'Reparto: reequipo (se repone lo que pierdas)');
    $('nota').hidden = !v.datos.nota;
    $('nota').textContent = v.datos.nota || '';

    $('barra').hidden = true;
    if (caller) return pintarCaller(v);

    // Tu sitio, arriba del todo.
    const mio = v.apuntados.find((a) => a.mio);
    const yo = $('yo');
    yo.replaceChildren();
    yo.hidden = !mio;
    if (mio) {
      const t = el('p', 'yo-texto');
      if (mio.espera) {
        yo.classList.add('espera');
        t.append(el('span', 'yo-check', '⏳'), ' Pendiente: el organizador tiene que confirmarte para ir de ', el('strong', null, sitio(v, mio.hueco)), ' como ', el('strong', null, mio.nombre));
      } else {
        yo.classList.remove('espera');
        t.append(el('span', 'yo-check', '✓'), ' Vas de ', el('strong', null, sitio(v, mio.hueco)), ' como ', el('strong', null, mio.nombre));
      }
      yo.append(t);
      const bs = el('div', 'yo-botones');
      const vb = el('button', 'sec', 'Ver mi build');
      vb.onclick = () => verBuild(mio.hueco);
      bs.append(vb);
      yo.append(bs);
      if (v.abierta) {
        const cn = el('button', 'sec', 'Cambiar nombre');
        cn.onclick = () => pedirNombre('Cambiar tu nombre', 'Guardar', (n) => apuntar(mio.hueco, n));
        const q = el('button', 'sec peligro', 'Quitarme');
        q.onclick = quitarme;
        bs.append(cn, q);
      }
    }

    const ayuda = $('ayuda');
    ayuda.replaceChildren();
    if (v.abierta) {
      if (v.iniciada && !mio) ayuda.textContent = 'La raid ya ha empezado: si te apuntas, el organizador tiene que confirmarte.';
      else if (mio) ayuda.textContent = '¿Prefieres otro rol? Toca un sitio libre y te cambias.';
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
              const fila = el('div', `hueco ocupado${a.mio ? ' mio' : ''}${a.pendiente ? ' pendiente' : ''}${a.espera ? ' espera' : ''}`);
              fila.append(el('span', null, a.nombre));
              if (a.mio) fila.append(el('em', null, a.pendiente ? 'apuntando…' : a.espera ? 'tú · pendiente' : 'tú'));
              else if (a.espera) fila.append(el('em', null, '⏳ pendiente'));
              else if (a.confirmado) fila.append(el('em', null, `entró ${horaLocal(a.creado)}–${horaLocal(a.confirmado)}`));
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

  // El caller reparte: marcas lo que puedes llevar y la lista enseña cómo va quedando la party.
  function pintarCaller(v) {
    const cand = yoCandidato(v);
    const mio = v.apuntados.find((a) => a.mio);
    const lista = marcadas(v);
    const cambios = JSON.stringify(lista) !== JSON.stringify(guardadas(v).filter((o) => existe(v, o)));

    const yo = $('yo');
    yo.replaceChildren();
    yo.hidden = !cand && !mio;
    yo.classList.toggle('espera', !mio);
    if (cand || mio) {
      const t = el('p', 'yo-texto');
      const nombre = el('strong', null, (mio || cand).nombre);
      if (mio) t.append(el('span', 'yo-check', '✓'), ' El caller te ha puesto de ', el('strong', null, sitio(v, mio.hueco)), ', ', nombre);
      else t.append(el('span', 'yo-check', '⏳'), ' Estás apuntado como ', nombre, '. El caller te dará un rol.');
      yo.append(t);
      const bs = el('div', 'yo-botones');
      const poner = (texto, hacer, cls) => {
        const b = el('button', cls || 'sec', texto);
        b.onclick = hacer;
        bs.append(b);
      };
      if (mio) poner('Ver mi build', () => verBuild(mio.hueco));
      if (v.abierta && cand) poner('Cambiar nombre', () => pedirNombre('Cambiar tu nombre', 'Guardar', (n) => proponer(n, guardadas(vista))));
      if (v.abierta) poner('Quitarme', quitarme, 'sec peligro');
      yo.append(bs);
    }

    $('ayuda').textContent = v.abierta
      ? 'Toca todo lo que puedas llevar, empezando por lo que prefieres. El caller reparte los roles. Lo que marcas solo lo veis el caller y tú.'
      : '';

    const caja = $('lista');
    caja.replaceChildren();
    const ocupados = new Map(v.apuntados.map((a) => [a.hueco, a]));
    const opcion = (o, contenido) => {
      const n = lista.indexOf(o);
      const b = el('button', `opcion${n >= 0 ? ' si' : ''}`);
      b.disabled = !v.abierta;
      b.setAttribute('aria-pressed', String(n >= 0));
      b.append(...contenido, el('span', 'orden', n >= 0 ? (o === COMODIN ? '✓' : String(n + 1)) : '+'));
      b.onclick = () => marcar(o);
      return b;
    };
    if (v.abierta) caja.append(opcion(COMODIN, [el('span', 'opcion-n', 'Lo que haga falta'), el('span', 'muted pequeno', 'Me adapto a lo que pida el caller')]));
    const partes = v.datos.partes || [];
    v.datos.grupos.forEach((g, gi) => {
      if (partes.length > 1 && (gi === 0 || (v.datos.grupos[gi - 1].parte || 0) !== (g.parte || 0))) {
        caja.append(el('h2', 'party', (partes[g.parte || 0] || {}).nombre || ''));
      }
      const sec = el('section', 'grupo');
      sec.style.setProperty('--g', color(g.color));
      sec.append(el('h2', null, g.nombre));
      for (const b of v.datos.builds.filter((x) => x.grupo === gi)) {
        const c = el('div', 'build eleg');
        const nombre = el('span', 'opcion-n', b.nombre);
        if (b.cantidad > 1) nombre.append(el('span', 'n', ` ×${b.cantidad}`));
        c.append(opcion(b.id, [b.arma ? icono(b.arma) : el('span', 'sin'), nombre]));
        const puestos = [];
        for (let i = 0; i < Math.max(1, b.cantidad || 1); i++) {
          const a = ocupados.get(`${b.id}:${i}`);
          if (a) puestos.push(el('span', `puesto${a.mio ? ' mio' : ''}`, a.mio ? `${a.nombre} (tú)` : a.nombre));
        }
        if (puestos.length) {
          const p = el('div', 'puestos');
          p.append(...puestos);
          c.append(p);
        }
        sec.append(c);
      }
      caja.append(sec);
    });
    const esperan = (v.candidatos || []).filter((c) => !c.hueco);
    if (esperan.length) {
      const sec = el('section', 'grupo');
      sec.append(el('h2', null, `Apuntados sin rol todavía (${esperan.length})`));
      const p = el('div', 'puestos');
      for (const c of esperan) p.append(el('span', `puesto${c.mio ? ' mio' : ''}`, c.mio ? `${c.nombre} (tú)` : c.nombre));
      sec.append(p);
      caja.append(sec);
    }

    // Abajo, siempre a la vista, mientras haya algo que enviar.
    const barra = $('barra');
    barra.hidden = !v.abierta || !cambios;
    if (!barra.hidden) {
      $('barra-texto').textContent = lista.length ? lista.map((o) => nombreOpcion(v, o)).join(' › ') : 'No has marcado nada';
      const s = $('barra-si');
      s.textContent = cand ? 'Guardar cambios' : 'Apuntarme';
      s.disabled = !lista.length;
    }
  }
  $('barra-si').onclick = enviarOpciones;

  function pintarSesion() {
    const s = localStorage.getItem(DISCORD);
    const p = $('sesion');
    p.hidden = !s;
    if (!s) return;
    p.replaceChildren(s === '1' ? 'Has entrado con Discord · ' : `Has entrado con Discord como ${s} · `);
    const salir = el('button', 'enlace', 'salir');
    salir.onclick = () => {
      localStorage.removeItem(DISCORD);
      pintarSesion();
    };
    p.append(salir);
  }

  // Al volver de Discord: perfil, y si se iba a apuntar, seguir donde lo dejó (comprobando el nombre).
  async function alVolver() {
    if (vuelta && vuelta.error) aviso(vuelta.error);
    if (token) {
      try {
        await trasDiscord();
        aviso('¡Has entrado con Discord!');
      } catch (e) {
        aviso(e.message);
      }
    }
    pintarSesion();
    const hueco = vuelta && vuelta.hueco;
    const eran = vuelta && vuelta.elegidas;
    if (!hueco && !(eran && eran.length)) return;
    while (!vista) await new Promise((r) => setTimeout(r, 150));
    if (!hueco) {
      // Lo que había marcado antes de ir a Discord: sigue ahí y solo falta pulsar «Apuntarme».
      elegidas = eran;
      return pintar();
    }
    const n = miNombre();
    const pedir = (v) => pedirNombre(`Apuntarte de ${sitio(vista, hueco)}`, 'Apuntarme', (nombre) => apuntar(hueco, nombre), v, hueco);
    if (n) validar(n, (ok) => apuntar(hueco, ok), pedir);
    else pedir();
  }

  // Lo último visto, al instante; luego lo real.
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) || 'null');
    if (c && c.datos) poner(c, true);
  } catch {
    /* nada */
  }
  cargar();
  alVolver();
  const refrescar = () => document.visibilityState === 'visible' && !ocupado && $('hoja').hidden && $('confirma').hidden && $('build').hidden && cargar();
  setInterval(refrescar, 8000);
  document.addEventListener('visibilitychange', refrescar);
})();
