(function moduloNotificaciones() {
  const VISTA = 'view-notificaciones';
  const NOTIF_MAX = 100;
  const NOTIF_SONDEO_MS = 30000;

  const TIPOS_NOTIF = {
    cuenta_aprobada:        { etiqueta: 'Cuenta',     vista: 'view-mi-perfil',           destino: 'Mi perfil' },
    cuenta_rechazada:       { etiqueta: 'Cuenta',     vista: 'view-mi-perfil',           destino: 'Mi perfil' },
    reserva_creada:         { etiqueta: 'Reserva',    vista: 'view-mis-reservas',        destino: 'Mis reservas' },
    reserva_cancelada:      { etiqueta: 'Reserva',    vista: 'view-mis-reservas',        destino: 'Mis reservas' },
    reserva_desplazada:     { etiqueta: 'Reserva',    vista: 'view-mis-reservas',        destino: 'Mis reservas' },
    incidencia_registrada:  { etiqueta: 'Incidencia', vista: 'view-reportar-incidencia', destino: 'Incidencias' },
    incidencia_actualizada: { etiqueta: 'Incidencia', vista: 'view-reportar-incidencia', destino: 'Incidencias' },
    incidencia_cerrada:     { etiqueta: 'Incidencia', vista: 'view-reportar-incidencia', destino: 'Incidencias' },
    incidencia_nueva:       { etiqueta: 'Incidencia', vista: 'view-panel-tecnico',       destino: 'Panel técnico' }
  };

  const N = { items: [], sinLeer: 0, filtro: 'todas', abierta: null, cargado: false, sondeo: null, aviso: null, recarga: null };
  const dlgDetalle = $('#modal-notif-detalle');

  const infoTipo = n => TIPOS_NOTIF[n.tipo] || { etiqueta: 'Aviso', vista: null, destino: '' };
  const destinoNotif = n => { const t = infoTipo(n); return t.vista && puedeAcceder(t.vista) ? t : null; };

  registrarVista(VISTA, { onEnter: entrarNotificaciones });

  App.hooksLogin.push(iniciarNotificaciones);
  App.hooksLogout.push(reiniciarNotificaciones);

  function pintarContador() {
    const n = N.sinLeer;
    const txt = n > 99 ? '99+' : String(n);
    const c = $('#campana-contador');
    if (c) { c.textContent = txt; c.hidden = n === 0; }
    const b = $('#btn-campana');
    if (b) b.setAttribute('aria-label', n === 0 ? 'Notificaciones, sin avisos nuevos' : `Notificaciones, ${n} sin leer`);
  }

  function alertaVisual(texto) {
    const b = $('#btn-campana');
    if (!b) return;
    b.classList.remove('alerta');
    void b.offsetWidth;
    b.classList.add('alerta');
    clearTimeout(N.aviso);
    N.aviso = setTimeout(() => b.classList.remove('alerta'), 4000);
    const live = $('#campana-live');
    if (live) live.textContent = texto ? `Nueva notificación: ${texto}` : 'Nueva notificación';
  }

  async function cargarNotificaciones() {
    if (!App.user) return;
    const uid = App.user.id;
    const [lista, cuenta] = await Promise.all([
      db.from('notificaciones').select('*').eq('usuario_id', uid).order('created_at', { ascending: false }).limit(NOTIF_MAX),
      db.from('notificaciones').select('id', { count: 'exact', head: true }).eq('usuario_id', uid).eq('leida', false)
    ]);
    if (!App.user || App.user.id !== uid) return;
    if (lista.error) return manejarError(lista.error, 'No se pudieron cargar los avisos');

    const previos = new Set(N.items.map(n => n.id));
    const nuevos = N.cargado ? (lista.data || []).filter(n => !n.leida && !previos.has(n.id)) : [];
    N.items = lista.data || [];
    N.cargado = true;
    N.sinLeer = cuenta.error ? N.items.filter(n => !n.leida).length : (cuenta.count ?? 0);

    pintarContador();
    renderNotificaciones();
    if (N.abierta) pintarDetalle();
    if (nuevos.length) {
      alertaVisual(nuevos[0].titulo);
      mostrarAlerta(nuevos.length === 1 ? (nuevos[0].titulo || 'Nueva notificación') : `Tienes ${nuevos.length} avisos nuevos`, 'aviso');
    }
  }

  function recargarDiferido() {
    clearTimeout(N.recarga);
    N.recarga = setTimeout(cargarNotificaciones, 300);
  }

  function alCambioNotificacion(payload) {
    const nueva = payload.new;
    const tipo = payload.eventType;
    if (tipo === 'INSERT') {
      if (N.items.some(n => n.id === nueva.id)) return;
      N.items.unshift(nueva);
      if (N.items.length > NOTIF_MAX) N.items.pop();
      if (!nueva.leida) {
        N.sinLeer++;
        alertaVisual(nueva.titulo);
        mostrarAlerta(nueva.titulo || 'Nueva notificación', 'aviso');
      }
      pintarContador();
    } else if (tipo === 'UPDATE') {
      const i = N.items.findIndex(n => n.id === nueva.id);
      if (i === -1) return recargarDiferido();
      const antes = N.items[i];
      N.items[i] = { ...antes, ...nueva };
      if (!antes.leida && nueva.leida) N.sinLeer = Math.max(0, N.sinLeer - 1);
      else if (antes.leida && !nueva.leida) N.sinLeer++;
      pintarContador();
    } else if (tipo === 'DELETE') {
      const i = N.items.findIndex(n => n.id === payload.old?.id);
      if (i === -1) return recargarDiferido();
      if (!N.items[i].leida) N.sinLeer = Math.max(0, N.sinLeer - 1);
      N.items.splice(i, 1);
      pintarContador();
    }
    if (App.vistaActual === VISTA) renderNotificaciones();
    if (N.abierta) pintarDetalle();
  }

  function iniciarSondeo() { if (!N.sondeo) N.sondeo = setInterval(cargarNotificaciones, NOTIF_SONDEO_MS); }
  function pararSondeo() { clearInterval(N.sondeo); N.sondeo = null; }

  function suscribirNotificaciones() {
    cancelarSuscripcion('notificaciones');
    const uid = App.user.id;
    let primera = true;
    const canal = db.channel('rt-notificaciones-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notificaciones', filter: `usuario_id=eq.${uid}` }, alCambioNotificacion)
      .subscribe(estado => {
        if (App.canales.notificaciones !== canal) return;
        if (estado === 'SUBSCRIBED') {
          pararSondeo();
          if (!primera) cargarNotificaciones();
          primera = false;
        } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(estado)) {
          iniciarSondeo();
        }
      });
    App.canales.notificaciones = canal;
  }

  async function iniciarNotificaciones() {
    reiniciarNotificaciones();
    if (!App.user) return;
    suscribirNotificaciones();
    await cargarNotificaciones();
  }

  function reiniciarNotificaciones() {
    pararSondeo();
    clearTimeout(N.aviso);
    clearTimeout(N.recarga);
    cancelarSuscripcion('notificaciones');
    Object.assign(N, { items: [], sinLeer: 0, filtro: 'todas', abierta: null, cargado: false });
    $('#btn-campana')?.classList.remove('alerta');
    const live = $('#campana-live');
    if (live) live.textContent = '';
    cerrarDialogo(dlgDetalle);
    pintarContador();
    renderNotificaciones();
  }

  function entrarNotificaciones() {
    cerrarDialogo(dlgDetalle);
    renderNotificaciones();
    cargarNotificaciones();
  }

  function renderNotificaciones() {
    const ul = $('#lista-notificaciones');
    if (!ul) return;
    const lista = N.filtro === 'no-leidas' ? N.items.filter(n => !n.leida) : N.items;
    $('#notif-resumen').textContent = N.sinLeer ? `· ${N.sinLeer} sin leer` : '';
    $('#notif-filtro-n').textContent = N.sinLeer ? `(${N.sinLeer})` : '';
    $('#btn-leer-todas').disabled = N.sinLeer === 0;
    $$('#view-notificaciones [data-filtro]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filtro === N.filtro)));

    if (!lista.length) {
      ul.innerHTML = `<li class="vacio">${N.items.length
        ? 'No tienes avisos sin leer.'
        : 'No tienes avisos todavía.'}</li>`;
      return;
    }
    ul.innerHTML = lista.map(n => `<li class="notif-item ${n.leida ? '' : 'noleida'}">
      <span class="piloto ${n.leida ? '' : 'warn'}">${n.leida ? 'leído' : 'nuevo'}</span>
      <button type="button" class="notif-abrir" data-abrir="${esc(n.id)}">
        <span class="titulo">${esc(n.titulo)}</span>
        <span class="sub extracto">${esc(n.mensaje)}</span>
        <span class="sub">${esc(infoTipo(n).etiqueta)} · ${esc(formatearFecha(n.created_at))}</span>
      </button>
      <div>${n.leida ? '' : `<button type="button" class="btn mini sec" data-leer="${esc(n.id)}">Marcar leída</button>`}</div>
    </li>`).join('');
  }

  async function marcarLeida(id) {
    if (!App.user) return false;
    const previo = N.items.find(n => n.id === id);
    if (!previo || previo.leida) return true;
    const { data, error } = await db
      .from('notificaciones')
      .update({ leida: true })
      .eq('id', id)
      .eq('usuario_id', App.user.id)
      .select('id');
    if (error) { manejarError(error, 'No se pudo marcar como leído'); return false; }
    if (!data.length) return false;
    const actual = N.items.find(n => n.id === id);
    if (actual && !actual.leida) {
      actual.leida = true;
      N.sinLeer = Math.max(0, N.sinLeer - 1);
    }
    pintarContador();
    renderNotificaciones();
    return true;
  }

  function pintarDetalle() {
    const n = N.items.find(x => x.id === N.abierta);
    if (!n) return cerrarDialogo(dlgDetalle);
    const dest = destinoNotif(n);
    $('#notif-det-titulo').textContent = n.titulo || 'Aviso';
    $('#notif-det-mensaje').textContent = n.mensaje || '';
    $('#notif-det-fecha').textContent = formatearFecha(n.created_at);
    $('#notif-det-tipo').textContent = infoTipo(n).etiqueta;
    const est = $('#notif-det-estado');
    est.className = 'piloto' + (n.leida ? '' : ' warn');
    est.textContent = n.leida ? 'leído' : 'nuevo';
    $('#notif-det-leer').hidden = !!n.leida;
    const ir = $('#notif-det-ir');
    ir.hidden = !dest;
    if (dest) {
      ir.textContent = `Ir a ${dest.destino}`;
      ir.dataset.vista = dest.vista;
    }
  }

  function abrirDetalle(id) {
    if (!N.items.some(n => n.id === id)) return;
    N.abierta = id;
    pintarDetalle();
    abrirDialogo(dlgDetalle);
  }

  dlgDetalle.addEventListener('close', () => {
    const id = N.abierta;
    N.abierta = null;
    if (id) $(`#lista-notificaciones [data-abrir="${CSS.escape(id)}"]`)?.focus();
  });
  dlgDetalle.addEventListener('click', e => { if (e.target === dlgDetalle) cerrarDialogo(dlgDetalle); });
  $('#notif-det-x').addEventListener('click', () => cerrarDialogo(dlgDetalle));
  $('#notif-det-cerrar').addEventListener('click', () => cerrarDialogo(dlgDetalle));
  $('#notif-det-leer').addEventListener('click', async () => { if (N.abierta && await marcarLeida(N.abierta)) pintarDetalle(); });
  $('#notif-det-ir').addEventListener('click', e => {
    const v = e.currentTarget.dataset.vista;
    cerrarDialogo(dlgDetalle);
    if (v) navigateTo(v);
  });

  $('#lista-notificaciones').addEventListener('click', async e => {
    const leer = e.target.closest('[data-leer]');
    if (leer) {
      leer.disabled = true;
      const id = leer.dataset.leer;
      if (!(await marcarLeida(id))) { leer.disabled = false; return; }
      $(`#lista-notificaciones [data-abrir="${CSS.escape(id)}"]`)?.focus();
      return;
    }
    const abrir = e.target.closest('[data-abrir]');
    if (abrir) abrirDetalle(abrir.dataset.abrir);
  });

  $('#view-notificaciones .notif-filtros').addEventListener('click', e => {
    const b = e.target.closest('[data-filtro]');
    if (!b) return;
    N.filtro = b.dataset.filtro;
    renderNotificaciones();
  });

  $('#btn-leer-todas').addEventListener('click', async () => {
    if (!App.user || N.sinLeer === 0) return;
    const btn = $('#btn-leer-todas');
    btn.disabled = true;
    const { data, error } = await db
      .from('notificaciones')
      .update({ leida: true })
      .eq('usuario_id', App.user.id)
      .eq('leida', false)
      .select('id');
    if (error) { renderNotificaciones(); return manejarError(error, 'No se pudieron marcar los avisos'); }
    N.items.forEach(n => { n.leida = true; });
    N.sinLeer = 0;
    pintarContador();
    renderNotificaciones();
    if (N.abierta) pintarDetalle();
    const k = data.length;
    mostrarAlerta(`${k} ${plural(k, 'aviso marcado como leído', 'avisos marcados como leídos')}.`, 'exito');
  });
})();
