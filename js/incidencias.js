(function moduloIncidencias() {
  const VISTA = 'view-reportar-incidencia';
  const VISTA_TEC = 'view-panel-tecnico';
  const ESTADO_BLOQUEADO = 'bloqueado_mantenimiento';
  const ESTADOS_ACTIVOS = ['abierta', 'en_proceso'];
  const ETIQ_ESTADO = { abierta: 'Abierta', en_proceso: 'En proceso', cerrada: 'Cerrada' };

  let equipos = [];
  let activas = [];
  let equipoPreseleccionado = null;
  let partes = [];
  let nombresPerfil = {};
  let ctxResolver = null;
  let tokenCarga = 0;

  const puedeGestionar = () => esAdminReal() || ['tecnico', 'administrador'].includes(App.perfil?.rol);

  registrarVista(VISTA, { requiereAprobada: true, onEnter: entrarIncidencias });
  registrarVista(VISTA_TEC, { requiereAprobada: true, onEnter: entrarPanel });

  App.hooksLogin.push(() => {
    suscribirTabla('incidencias_rt', 'incidencias', () => {
      if (App.vistaActual === VISTA) cargarIncidencias();
      if (App.vistaActual === VISTA_TEC) cargarPartes();
    });
    suscribirTabla('equipos_inc_rt', 'equipos', async () => {
      if (App.vistaActual === VISTA_TEC) { await cargarEquipos(); renderPartes(); return; }
      if (App.vistaActual === VISTA) { await cargarEquipos(); rellenarEquipos(); renderActivas(); }
    });
  });

  App.hooksLogout.push(() => {
    equipos = [];
    activas = [];
    equipoPreseleccionado = null;
    partes = [];
    nombresPerfil = {};
    ctxResolver = null;
    cerrarDialogo($('#dlg-resolver'));
  });

  // Botón "Reportar Avería" desde la ficha del equipo
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-reportar-averia]');
    if (!b) return;
    equipoPreseleccionado = b.dataset.reportarAveria;
    navigateTo(VISTA);
  });

  async function cargarEquipos() {
    if (!App.user) return;
    const { data, error } = await db.from('equipos').select('id,codigo,nombre,estado').order('codigo');
    if (error) return manejarError(error, 'No se pudieron cargar los equipos');
    equipos = data || [];
  }

  function rellenarEquipos() {
    const sel = $('#inc-equipo');
    const previo = equipoPreseleccionado || sel.value;
    sel.innerHTML = '<option value="">Selecciona un equipo…</option>' + equipos.map(e =>
      `<option value="${esc(e.id)}">${esc(e.codigo)} · ${esc(e.nombre)}${e.estado === ESTADO_BLOQUEADO ? ' (bloqueado)' : ''}</option>`
    ).join('');
    if (previo && equipos.some(e => e.id === previo)) sel.value = previo;
    equipoPreseleccionado = null;
    actualizarInfoEquipo();
  }

  function actualizarInfoEquipo() {
    const caja = $('#inc-info-equipo');
    const id = $('#inc-equipo').value;
    const eq = equipos.find(e => e.id === id);
    if (!eq) { caja.hidden = true; caja.innerHTML = ''; return; }

    const previas = activas.filter(i => i.equipo_id === id);
    let html = '';
    if (eq.estado === ESTADO_BLOQUEADO) {
      html += '<div class="inc-aviso err" role="status"><p><strong>Este equipo ya está bloqueado por mantenimiento</strong> y no admite reservas.</p></div>';
    }
    if (previas.length) {
      html += `<div class="inc-aviso" role="status"><p><strong>Ya hay ${previas.length} ${plural(previas.length, 'incidencia activa', 'incidencias activas')} para este equipo.</strong> Comprueba que no sea la misma avería:</p><ul>${
        previas.map(i => `<li>${esc(i.descripcion.length > 110 ? i.descripcion.slice(0, 110) + '…' : i.descripcion)} <span class="muted">(${esc(i.estado.replace('_', ' '))}, ${esc(formatearFecha(i.created_at))})</span></li>`).join('')
      }</ul></div>`;
    }
    caja.innerHTML = html;
    caja.hidden = !html;
  }

  $('#inc-equipo').addEventListener('change', actualizarInfoEquipo);

  async function entrarIncidencias() {
    await Promise.all([cargarEquipos(), cargarIncidencias()]);
    rellenarEquipos();
  }

  async function cargarIncidencias() {
    if (!App.user) return;
    const { data, error } = await db
      .from('incidencias')
      .select('*, equipos(codigo,nombre,estado)')
      .in('estado', ESTADOS_ACTIVOS)
      .order('created_at', { ascending: false });
    if (error) return manejarError(error, 'No se pudieron cargar las incidencias');
    activas = data || [];
    renderActivas();
    actualizarInfoEquipo();
  }

  function renderActivas() {
    const ul = $('#lista-incidencias');
    $('#inc-total').textContent = activas.length ? `(${activas.length})` : '';
    if (!activas.length) {
      ul.innerHTML = '<li class="vacio">No hay incidencias activas.</li>';
      return;
    }
    ul.innerHTML = activas.map(i => {
      const estadoEq = equipos.find(e => e.id === i.equipo_id)?.estado || i.equipos?.estado;
      const bloqueado = estadoEq === ESTADO_BLOQUEADO;
      let acciones = '';
      if (puedeGestionar()) {
        if (!bloqueado) acciones += `<button type="button" class="btn mini peligro" data-inc="bloquear" data-id="${esc(i.id)}" data-equipo="${esc(i.equipo_id)}">Bloquear Equipo</button>`;
        if (i.estado === 'abierta') acciones += `<button type="button" class="btn mini" data-inc="tomar" data-id="${esc(i.id)}">Tomar</button>`;
        if (i.estado === 'en_proceso') acciones += `<button type="button" class="btn mini" data-inc="cerrar" data-id="${esc(i.id)}">Cerrar</button>`;
      }
      return `<li>
        <span class="piloto ${i.es_grave ? 'err' : 'warn'}">${esc(i.estado.replace('_', ' '))}</span>
        <div>
          <strong>${esc(i.equipos?.codigo)} · ${esc(i.equipos?.nombre)}</strong>
          <div class="inc-meta">
            <span class="${i.es_grave ? 'badge-bloqueado' : 'badge-ocupado'}">${i.es_grave ? 'Grave' : 'Leve'}</span>
            ${bloqueado ? '<span class="badge-bloqueado">Equipo bloqueado</span>' : ''}
          </div>
          <div class="sub">${esc(i.descripcion)}</div>
          <div class="sub">${esc(formatearFecha(i.created_at))}</div>
        </div>
        <div class="inc-item-acciones">${acciones}</div>
      </li>`;
    }).join('');
  }

  async function bloquearEquipo(equipoId) {
    const { data, error } = await db
      .from('equipos')
      .update({ estado: ESTADO_BLOQUEADO })
      .eq('id', equipoId)
      .neq('estado', ESTADO_BLOQUEADO)
      .select('id');
    if (error) { manejarError(error, 'No se pudo bloquear el equipo'); return 'error'; }
    if (!data.length) {
      const { data: eq } = await db.from('equipos').select('estado').eq('id', equipoId).maybeSingle();
      return eq?.estado === ESTADO_BLOQUEADO ? 'ya_bloqueado' : 'denegado';
    }
    const local = equipos.find(e => e.id === equipoId);
    if (local) local.estado = ESTADO_BLOQUEADO;
    return 'bloqueado';
  }

  // El bloqueo automático por incidencia grave y la auditoría se ejecutan en servidor (trigger SQL)
  $('#form-incidencia').addEventListener('submit', async e => {
    e.preventDefault();
    const equipoId = $('#inc-equipo').value;
    const descripcion = $('#inc-desc').value.trim();
    const gravedad = $('input[name="inc-gravedad"]:checked')?.value;
    if (!equipoId) return mostrarAlerta('Selecciona el equipo afectado.', 'aviso');
    if (descripcion.length < 10) return mostrarAlerta('Describe el fallo con más detalle (mínimo 10 caracteres).', 'aviso');
    if (!gravedad) return mostrarAlerta('Indica la gravedad de la incidencia.', 'aviso');
    const esGrave = gravedad === 'grave';

    const btn = $('#form-incidencia button[type="submit"]');
    btn.disabled = true;
    try {
      const { error } = await db.from('incidencias').insert({
        equipo_id: equipoId,
        reportador_id: App.user.id,
        descripcion,
        es_grave: esGrave,
        estado: 'abierta'
      });
      if (error) return manejarError(error, 'No se pudo registrar la incidencia');

      mostrarAlerta(
        esGrave
          ? 'Parte grave registrado. El equipo ha quedado bloqueado automáticamente.'
          : 'Parte de incidencia registrado.',
        'exito'
      );
      e.target.reset();
      await Promise.all([cargarEquipos(), cargarIncidencias()]);
      rellenarEquipos();
    } finally {
      btn.disabled = false;
    }
  });

  $('#lista-incidencias').addEventListener('click', async e => {
    const b = e.target.closest('[data-inc]');
    if (!b || !puedeGestionar()) return;
    const accion = b.dataset.inc;
    const id = b.dataset.id;

    if (accion === 'bloquear') {
      if (!confirm('¿Bloquear este equipo? No admitirá nuevas reservas hasta su rehabilitación técnica.')) return;
      b.disabled = true;
      const r = await bloquearEquipo(b.dataset.equipo);
      if (r === 'bloqueado') mostrarAlerta('Equipo bloqueado.', 'exito');
      else if (r === 'ya_bloqueado') mostrarAlerta('El equipo ya estaba bloqueado.', 'aviso');
      else if (r === 'denegado') mostrarAlerta('No tienes permisos para bloquear este equipo.', 'error');
      renderActivas();
      return;
    }
    if (accion === 'tomar') await tomarParte(id);
    else if (accion === 'cerrar') await abrirResolver(id);
  });

  // --- PANEL TÉCNICO ---
  async function entrarPanel() {
    if (!puedeGestionar()) return;
    await Promise.all([cargarEquipos(), cargarPartes()]);
    renderPartes();
  }

  async function cargarPartes() {
    if (!App.user || !puedeGestionar()) return;
    const token = ++tokenCarga;
    const estado = $('#tec-filtro-estado').value;
    let q = db.from('incidencias').select('*, equipos(codigo,nombre,estado)').order('created_at', { ascending: false }).limit(200);
    if (estado) q = q.eq('estado', estado);

    const { data, error } = await q;
    if (token !== tokenCarga) return;
    if (error) return manejarError(error, 'No se pudieron cargar los partes');

    const ids = [...new Set((data || []).flatMap(i => [i.reportador_id, i.tecnico_id]).filter(Boolean))];
    if (ids.length) {
      const { data: ps } = await db.from('perfiles').select('id,nombre').in('id', ids);
      (ps || []).forEach(p => { nombresPerfil[p.id] = p.nombre; });
    }
    if (token !== tokenCarga) return;
    partes = data || [];
    renderPartes();
  }

  $('#tec-filtro-estado').addEventListener('change', cargarPartes);
  const nombreDe = id => id ? (nombresPerfil[id] || `Usuario ${String(id).slice(0, 8)}`) : '—';

  function renderPartes() {
    const ul = $('#lista-partes');
    $('#tec-total').textContent = `${partes.length} ${plural(partes.length, 'parte', 'partes')}`;
    if (!partes.length) {
      ul.innerHTML = '<li class="vacio">No hay partes con este filtro.</li>';
      return;
    }
    ul.innerHTML = partes.map(i => {
      const estadoEq = equipos.find(e => e.id === i.equipo_id)?.estado || i.equipos?.estado;
      const bloqueado = estadoEq === ESTADO_BLOQUEADO;
      let acciones = '';
      if (i.estado === 'abierta') acciones += `<button type="button" class="btn mini" data-tec="tomar" data-id="${esc(i.id)}">Asignarme y poner en proceso</button>`;
      if (i.estado === 'en_proceso') acciones += `<button type="button" class="btn mini" data-tec="resolver" data-id="${esc(i.id)}">Redactar solución y cerrar</button>`;
      if (i.estado !== 'cerrada' && !bloqueado) acciones += `<button type="button" class="btn mini peligro" data-tec="bloquear" data-id="${esc(i.id)}" data-equipo="${esc(i.equipo_id)}">Bloquear Equipo</button>`;
      if (i.estado === 'cerrada' && bloqueado) acciones += `<button type="button" class="btn mini sec" data-tec="reactivar" data-id="${esc(i.id)}" data-equipo="${esc(i.equipo_id)}">Reactivar equipo</button>`;

      return `<li>
        <span class="piloto ${i.estado === 'cerrada' ? 'ok' : 'warn'}">${esc(ETIQ_ESTADO[i.estado] || i.estado)}</span>
        <div>
          <strong>${esc(i.equipos?.codigo)} · ${esc(i.equipos?.nombre)}</strong>
          <div class="inc-meta">
            <span class="${i.es_grave ? 'badge-bloqueado' : 'badge-ocupado'}">${i.es_grave ? 'Grave' : 'Leve'}</span>
            ${bloqueado ? '<span class="badge-bloqueado">Equipo bloqueado</span>' : ''}
          </div>
          <div class="sub">${esc(i.descripcion)}</div>
          <div class="sub">Reportado por ${esc(nombreDe(i.reportador_id))} · ${esc(formatearFecha(i.created_at))}</div>
          ${i.tecnico_id ? `<div class="sub">Técnico asignado: ${esc(nombreDe(i.tecnico_id))}</div>` : ''}
          ${i.estado === 'cerrada' ? `<div class="tec-solucion"><strong>Cerrada ${esc(formatearFecha(i.closed_at))}.</strong> ${esc(i.solucion_aplicada || '')}</div>` : ''}
        </div>
        <div class="inc-item-acciones">${acciones}</div>
      </li>`;
    }).join('');
  }

  async function refrescarTodo() {
    await cargarEquipos();
    rellenarEquipos();
    if (App.vistaActual === VISTA_TEC) await cargarPartes();
    await cargarIncidencias();
  }

  async function tomarParte(id) {
    if (!puedeGestionar()) return;
    const { data, error } = await db
      .from('incidencias')
      .update({ estado: 'en_proceso', tecnico_id: App.user.id })
      .eq('id', id)
      .eq('estado', 'abierta')
      .select('id');
    if (error) return manejarError(error, 'No se pudo asignar el parte');
    if (!data.length) {
      mostrarAlerta('Este parte ya no está abierto.', 'aviso');
      return refrescarTodo();
    }
    mostrarAlerta('Parte asignado y en proceso.', 'exito');
    await refrescarTodo();
  }

  async function gravesActivas(equipoId, excluirId) {
    let q = db.from('incidencias').select('id,descripcion').eq('equipo_id', equipoId).eq('es_grave', true).in('estado', ESTADOS_ACTIVOS);
    if (excluirId) q = q.neq('id', excluirId);
    const { data, error } = await q;
    if (error) { manejarError(error, 'No se pudo comprobar incidencias graves'); return null; }
    return data || [];
  }

  async function reactivarEquipo(equipoId, incidenciaId) {
    const graves = await gravesActivas(equipoId, incidenciaId);
    if (graves === null) return 'error';
    if (graves.length) return 'pendientes';

    const { data, error } = await db
      .from('equipos')
      .update({ estado: 'disponible' })
      .eq('id', equipoId)
      .eq('estado', ESTADO_BLOQUEADO)
      .select('id');
    if (error) { manejarError(error, 'No se pudo reactivar el equipo'); return 'error'; }
    if (!data.length) {
      const { data: eq } = await db.from('equipos').select('estado').eq('id', equipoId).maybeSingle();
      return eq && eq.estado !== ESTADO_BLOQUEADO ? 'ya_activo' : 'denegado';
    }
    const local = equipos.find(e => e.id === equipoId);
    if (local) local.estado = 'disponible';
    return 'reactivado';
  }

  function avisoReactivacion(r) {
    if (r === 'reactivado') mostrarAlerta('Equipo reactivado: vuelve a admitir reservas.', 'exito');
    else if (r === 'ya_activo') mostrarAlerta('El equipo ya no estaba bloqueado.', 'aviso');
    else if (r === 'pendientes') mostrarAlerta('No se reactiva el equipo: quedan incidencias graves abiertas sobre él.', 'aviso', 7000);
    else if (r === 'denegado') mostrarAlerta('No tienes permisos para reactivar este equipo.', 'error');
  }

  const dlgResolver = $('#dlg-resolver');
  async function abrirResolver(id) {
    if (!puedeGestionar()) return;
    const { data: inc, error } = await db.from('incidencias').select('*, equipos(id,codigo,nombre,estado)').eq('id', id).maybeSingle();
    if (error) return manejarError(error, 'No se pudo cargar el parte');
    if (!inc || inc.estado === 'cerrada') { mostrarAlerta('Este parte ya está cerrado.', 'aviso'); return refrescarTodo(); }
    if (inc.estado !== 'en_proceso') return mostrarAlerta('Asígnate el parte (en proceso) antes de cerrarlo.', 'aviso');

    const bloqueado = inc.equipos?.estado === ESTADO_BLOQUEADO;
    const otras = bloqueado ? await gravesActivas(inc.equipo_id, inc.id) : [];
    if (otras === null) return;
    ctxResolver = { id: inc.id, equipoId: inc.equipo_id, bloqueado };

    $('#dlg-resolver-resumen').innerHTML = `<strong>${esc(inc.equipos?.codigo)} · ${esc(inc.equipos?.nombre)}</strong><br>${esc(inc.descripcion)}`;
    $('#tec-solucion').value = '';
    const bloque = $('#tec-bloque-reactivar');
    if (!bloqueado) {
      bloque.hidden = true;
      bloque.innerHTML = '';
    } else if (otras.length) {
      bloque.innerHTML = `<div class="inc-aviso" role="status"><p><strong>El equipo seguirá bloqueado:</strong> quedan ${otras.length} ${plural(otras.length, 'incidencia grave abierta', 'incidencias graves abiertas')}.</p><ul>${
        otras.map(o => `<li>${esc(o.descripcion.length > 100 ? o.descripcion.slice(0, 100) + '…' : o.descripcion)}</li>`).join('')
      }</ul></div>`;
      bloque.hidden = false;
    } else {
      bloque.innerHTML = '<label class="tec-reactivar" for="tec-reactivar"><input type="checkbox" id="tec-reactivar"><span>¿El equipo está listo? Reactivar equipo a estado Disponible</span></label>';
      bloque.hidden = false;
    }
    abrirDialogo(dlgResolver);
    $('#tec-solucion').focus();
  }

  dlgResolver.addEventListener('close', () => { ctxResolver = null; });
  dlgResolver.addEventListener('click', e => { if (e.target === dlgResolver) cerrarDialogo(dlgResolver); });
  $('#btn-resolver-x').addEventListener('click', () => cerrarDialogo(dlgResolver));
  $('#btn-resolver-cancelar').addEventListener('click', () => cerrarDialogo(dlgResolver));

  $('#form-resolver').addEventListener('submit', async e => {
    e.preventDefault();
    if (!ctxResolver || !puedeGestionar()) return;
    const { id, equipoId, bloqueado } = ctxResolver;
    const solucion = $('#tec-solucion').value.trim();
    if (solucion.length < 10) return mostrarAlerta('Describe la solución con más detalle (mínimo 10 caracteres).', 'aviso');

    const reactivar = bloqueado && !!$('#tec-reactivar')?.checked;
    const btn = $('#btn-resolver-confirmar');
    btn.disabled = true;
    try {
      const { data, error } = await db
        .from('incidencias')
        .update({ estado: 'cerrada', solucion_aplicada: solucion, closed_at: new Date().toISOString() })
        .eq('id', id)
        .eq('estado', 'en_proceso')
        .select('id');
      if (error) return manejarError(error, 'No se pudo cerrar la incidencia');
      if (!data.length) { mostrarAlerta('El parte ya no está en proceso.', 'aviso'); cerrarDialogo(dlgResolver); return refrescarTodo(); }

      cerrarDialogo(dlgResolver);
      mostrarAlerta('Incidencia cerrada.', 'exito');
      if (reactivar) avisoReactivacion(await reactivarEquipo(equipoId, id));
      else if (bloqueado) mostrarAlerta('El equipo sigue bloqueado. Puedes reactivarlo desde el panel.', 'aviso');
      await refrescarTodo();
    } finally {
      btn.disabled = false;
    }
  });

  $('#lista-partes').addEventListener('click', async e => {
    const b = e.target.closest('[data-tec]');
    if (!b || !puedeGestionar()) return;
    const accion = b.dataset.tec;
    const id = b.dataset.id;

    if (accion === 'tomar') { b.disabled = true; return tomarParte(id); }
    if (accion === 'resolver') return abrirResolver(id);
    if (accion === 'bloquear') {
      if (!confirm('¿Bloquear este equipo? No admitirá nuevas reservas hasta su reactivación.')) return;
      b.disabled = true;
      const r = await bloquearEquipo(b.dataset.equipo);
      if (r === 'bloqueado') mostrarAlerta('Equipo bloqueado.', 'exito');
      else if (r === 'ya_bloqueado') mostrarAlerta('El equipo ya estaba bloqueado.', 'aviso');
      else if (r === 'denegado') mostrarAlerta('No tienes permisos para bloquear este equipo.', 'error');
      return renderPartes();
    }
    if (accion === 'reactivar') {
      if (!confirm('¿El equipo está listo? Se reactivará a estado Disponible.')) return;
      b.disabled = true;
      avisoReactivacion(await reactivarEquipo(b.dataset.equipo, null));
      await refrescarTodo();
    }
  });
})();