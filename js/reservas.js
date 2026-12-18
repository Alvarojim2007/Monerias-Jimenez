(function moduloReservas() {
  const VISTA = 'view-mis-reservas';
  const MS_2H = 2 * 60 * 60 * 1000;
  const ESTADOS_ACTIVOS = ['confirmada', 'pendiente_prioridad'];
  const ETIQ_ESTADO = {
    confirmada: 'Confirmada',
    pendiente_prioridad: 'Sujeta a prioridad UCO',
    cancelada: 'Cancelada',
    desplazada_uco: 'Desplazada por UCO'
  };

  let items = [];
  let tabActiva = 'activas';
  let editando = null;
  let origenBtn = null;

  const pad2 = n => String(n).padStart(2, '0');
  const fechaLocal = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const horaLocal = d => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const esProximaActiva = r => ESTADOS_ACTIVOS.includes(r.estado) && new Date(r.fecha_fin) > new Date();
  const dentroDePlazo = r => (new Date(r.fecha_inicio).getTime() - Date.now()) >= MS_2H;

  function pintarBannerPrioridad() {
    const el = $('#misres-banner-prioridad');
    if (!el) return;
    if (!App.user || !App.perfil) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    const uco = String(App.perfil.vinculacion || '').toUpperCase() === 'UCO';
    el.className = `banner-prioridad ${uco ? 'uco' : 'externo'}`;
    el.innerHTML = uco
      ? `<span>Perfil UCO — Prioridad Institucional Activa</span><span class="badge-uco">Prioridad UCO</span>`
      : `<span>Perfil Externo — Sujeto a prioridad UCO hasta 24h antes</span><span class="badge-externo">Reserva Externa</span>`;
    el.hidden = false;
  }

  registrarVista(VISTA, {
    requiereAprobada: true,
    onEnter: () => {
      pintarBannerPrioridad();
      cargarMisReservas();
    }
  });

  App.hooksLogin.push(async () => {
    suscribirTabla('mis_reservas', 'reservas', () => {
      if (App.vistaActual === VISTA) cargarMisReservas();
    }, `usuario_id=eq.${App.user.id}`);
  });

  App.hooksLogout.push(() => {
    cerrarDialogo($('#modal-modres'));
    items = [];
    const ul = $('#lista-mis-reservas');
    if (ul) ul.innerHTML = '';
    pintarBannerPrioridad();
  });

  App.hooksCambioSimulacion.push(() => {
    if (App.vistaActual === VISTA) pintarBannerPrioridad();
  });

  async function cargarMisReservas() {
    if (!App.user) return;
    const { data, error } = await db
      .from('reservas')
      .select('id,equipo_id,fecha_inicio,fecha_fin,estado,prioridad_uco,created_at,updated_at,equipos(id,codigo,nombre,laboratorio,estado,hora_apertura,hora_cierre)')
      .eq('usuario_id', App.user.id)
      .order('fecha_inicio', { ascending: false });
    if (error) return manejarError(error, 'No se pudieron cargar tus reservas');
    items = data || [];
    renderMisReservas();
  }

  function renderMisReservas() {
    const ul = $('#lista-mis-reservas');
    if (!ul) return;

    const activas = items.filter(esProximaActiva).sort((a, b) => new Date(a.fecha_inicio) - new Date(b.fecha_inicio));
    const historial = items.filter(r => !esProximaActiva(r));

    $('#misres-cnt-activas').textContent = `(${activas.length})`;
    $('#misres-cnt-historial').textContent = `(${historial.length})`;
    $$('#view-mis-reservas [data-misres-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.misresTab === tabActiva)));

    const lista = tabActiva === 'activas' ? activas : historial;
    if (!lista.length) {
      ul.innerHTML = `<li class="vacio">${tabActiva === 'activas'
        ? 'No tienes reservas próximas o activas en este momento.'
        : 'No hay reservas pasadas, canceladas ni desplazadas en tu historial.'}</li>`;
      return;
    }

    ul.innerHTML = lista.map(r => {
      const activa = esProximaActiva(r);
      const enPlazo = activa && dentroDePlazo(r);
      const pasadaConfirmada = !activa && ESTADOS_ACTIVOS.includes(r.estado);
      const etiquetaEstado = pasadaConfirmada ? 'Finalizada' : (ETIQ_ESTADO[r.estado] || r.estado);
      const clasePiloto = r.estado === 'confirmada' ? 'ok' : r.estado === 'desplazada_uco' ? 'err' : r.estado === 'cancelada' ? '' : 'warn';
      const badgePrioridad = r.prioridad_uco
        ? '<span class="badge-uco">Prioridad UCO</span>'
        : '<span class="badge-externo">Reserva Externa</span>';

      let controles = '';
      if (activa) {
        controles = enPlazo
          ? `<button type="button" class="btn mini sec" data-res-accion="modificar" data-id="${esc(r.id)}">Modificar horario</button>
             <button type="button" class="btn mini peligro" data-res-accion="cancelar" data-id="${esc(r.id)}">Cancelar</button>`
          : `<span class="misres-plazo">Plazo superado (&lt;2h antes del inicio)</span>
             <button type="button" class="btn mini sec" disabled>Modificar horario</button>
             <button type="button" class="btn mini peligro" disabled>Cancelar</button>`;
      }

      return `<li>
        <span class="piloto ${clasePiloto}">${esc(etiquetaEstado)}</span>
        <div>
          <strong>${esc(r.equipos?.codigo)} · ${esc(r.equipos?.nombre)}</strong>
          <span class="reserva-badges">${badgePrioridad}</span>
          <div class="sub">${esc(r.equipos?.laboratorio || '')}</div>
          <div class="sub">${esc(formatearFecha(r.fecha_inicio))} → ${esc(formatearFecha(r.fecha_fin))}</div>
        </div>
        <div class="misres-acciones">${controles}</div>
      </li>`;
    }).join('');
  }

  // --- Modal modificar reserva (<dialog>) ---
  const dlgMod = $('#modal-modres');
  const alertaMod = $('#modres-alerta');

  function mostrarAlertaMod(msg) {
    alertaMod.textContent = msg;
    alertaMod.hidden = false;
  }
  const ocultarAlertaMod = () => { alertaMod.textContent = ''; alertaMod.hidden = true; };

  function abrirModalMod(r, btn) {
    if (!dentroDePlazo(r)) {
      return mostrarAlerta('Plazo superado: solo puedes modificar una reserva con al menos 2 horas de antelación.', 'aviso');
    }
    editando = r;
    origenBtn = btn;
    const ini = new Date(r.fecha_inicio);
    const fin = new Date(r.fecha_fin);
    const ap = String(r.equipos?.hora_apertura || '08:00').slice(0, 5);
    const ci = String(r.equipos?.hora_cierre || '20:00').slice(0, 5);

    $('#modres-resumen').innerHTML = `
      <div><strong>Equipo</strong>${esc(r.equipos?.codigo)} · ${esc(r.equipos?.nombre)}</div>
      <div><strong>Laboratorio</strong>${esc(r.equipos?.laboratorio || '—')}</div>
      <div><strong>Horario operativo</strong>${esc(ap)} – ${esc(ci)}</div>
    `;
    $('#modres-fecha').value = fechaLocal(ini);
    $('#modres-hora-inicio').value = horaLocal(ini);
    $('#modres-hora-fin').value = horaLocal(fin);
    $('#modres-ayuda').textContent = `Horario permitido: ${ap} – ${ci}. Se comprobará automáticamente que no existan solapamientos.`;
    ocultarAlertaMod();

    abrirDialogo(dlgMod);
    $('#modres-fecha').focus();
  }

  dlgMod.addEventListener('close', () => {
    editando = null;
    ocultarAlertaMod();
    if (origenBtn && document.contains(origenBtn)) origenBtn.focus();
    origenBtn = null;
  });
  dlgMod.addEventListener('click', e => {
    if (e.target === dlgMod && !$('#btn-modres-guardar').disabled) cerrarDialogo(dlgMod);
  });
  $('#btn-modres-x').addEventListener('click', () => cerrarDialogo(dlgMod));
  $('#btn-modres-cancelar').addEventListener('click', () => cerrarDialogo(dlgMod));

  async function cancelarReserva(r, btn) {
    if (!dentroDePlazo(r)) {
      return mostrarAlerta('Plazo superado: solo puedes cancelar una reserva con al menos 2 horas de antelación.', 'aviso');
    }
    if (!confirm(`¿Seguro que deseas cancelar la reserva de ${r.equipos?.codigo} · ${r.equipos?.nombre} del ${formatearFecha(r.fecha_inicio)}?`)) return;

    btn.disabled = true;
    const { error } = await db.rpc('hu10_cancelar_reserva', { p_reserva_id: r.id });
    if (error) {
      btn.disabled = false;
      return mostrarAlerta(error.message || 'No se pudo cancelar la reserva.', 'error', 6000);
    }
    mostrarAlerta('Reserva cancelada. La franja ha quedado libre.', 'exito');
    await cargarMisReservas();
  }

  $('#view-mis-reservas .misres-tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-misres-tab]');
    if (!b) return;
    tabActiva = b.dataset.misresTab;
    renderMisReservas();
  });

  $('#btn-recargar-mis-reservas').addEventListener('click', cargarMisReservas);

  $('#lista-mis-reservas').addEventListener('click', e => {
    const b = e.target.closest('[data-res-accion]');
    if (!b || b.disabled) return;
    const r = items.find(x => x.id === b.dataset.id);
    if (!r) return;
    if (b.dataset.resAccion === 'modificar') abrirModalMod(r, b);
    else if (b.dataset.resAccion === 'cancelar') cancelarReserva(r, b);
  });

  $('#form-modificar-reserva').addEventListener('submit', async e => {
    e.preventDefault();
    if (!editando) return;
    ocultarAlertaMod();

    const f = $('#modres-fecha').value;
    const hi = $('#modres-hora-inicio').value;
    const hf = $('#modres-hora-fin').value;
    if (!f || !hi || !hf) return mostrarAlertaMod('Completa la fecha, la hora de inicio y la hora de fin.');

    const [y, m, d] = f.split('-').map(Number);
    const [h1, m1] = hi.split(':').map(Number);
    const [h2, m2] = hf.split(':').map(Number);
    const dtIni = new Date(y, m - 1, d, h1, m1, 0, 0);
    const dtFin = new Date(y, m - 1, d, h2, m2, 0, 0);

    if (!(dtFin > dtIni)) return mostrarAlertaMod('La hora de fin debe ser posterior a la hora de inicio.');
    if (dtIni <= new Date()) return mostrarAlertaMod('La nueva franja debe estar en el futuro.');

    const btnGuardar = $('#btn-modres-guardar');
    const btnCancelar = $('#btn-modres-cancelar');
    btnGuardar.disabled = true;
    btnCancelar.disabled = true;

    try {
      const { error } = await db.rpc('hu10_modificar_reserva', {
        p_reserva_id: editando.id,
        p_fecha_inicio: dtIni.toISOString(),
        p_fecha_fin: dtFin.toISOString()
      });
      if (error) return mostrarAlertaMod(error.message || 'No se pudo modificar la reserva.');

      cerrarDialogo(dlgMod);
      mostrarAlerta('Reserva modificada correctamente.', 'exito');
      await cargarMisReservas();
    } finally {
      btnGuardar.disabled = false;
      btnCancelar.disabled = false;
    }
  });
})();