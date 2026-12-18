const Disponibilidad = {
  equipoId: null,
  fecha: '',
  modo: 'dia',
  reservas: [],
  abrir: async () => {},
  rellenarSelect: () => {},
  recargar: async () => {}
};

(function moduloDisponibilidad() {
  const MS_24H = 24 * 60 * 60 * 1000;
  const PILOTO = {
    disponible: ['ok', 'Disponible'],
    ocupado: ['warn', 'Ocupado'],
    bloqueado_mantenimiento: ['err', 'Bloqueado / Mantenimiento']
  };

  let canalEquipoId = null;
  let origenBtn = null;

  const pad2 = n => String(n).padStart(2, '0');
  const fechaLocalISO = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const formatoDatetimeLocal = d => `${fechaLocalISO(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const esUsuarioUco = () => String(App.perfil?.vinculacion || '').toUpperCase() === 'UCO';

  function parseFechaLocal(ymd) {
    const [y, m, d] = String(ymd || fechaLocalISO()).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
  }

  function horaAMinutos(t, defecto = 8 * 60) {
    if (!t) return defecto;
    const [h, m] = String(t).split(':').map(Number);
    return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : defecto;
  }

  function pintarBannerPrioridad(el) {
    if (!el) return;
    if (!App.user || !App.perfil) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    const uco = esUsuarioUco();
    el.className = `banner-prioridad ${uco ? 'uco' : 'externo'}`;
    el.innerHTML = uco
      ? `<span>Perfil UCO — Prioridad Institucional Activa</span><span class="badge-uco">Prioridad UCO</span>`
      : `<span>Perfil Externo — Sujeto a prioridad UCO hasta 24h antes</span><span class="badge-externo">Reserva Externa</span>`;
    el.hidden = false;
  }

  function actualizarIndicadorRT(estado, texto) {
    const dot = $('#disp-rt-dot');
    const lbl = $('#disp-rt-texto');
    if (!dot || !lbl) return;
    dot.classList.toggle('conectando', estado !== 'live');
    lbl.textContent = texto;
  }

  function desuscribirRealtime() {
    cancelarSuscripcion('disponibilidad');
    canalEquipoId = null;
  }

  function suscribirRealtime(equipoId) {
    if (!equipoId) return desuscribirRealtime();
    if (App.canales.disponibilidad && canalEquipoId === equipoId) return;
    desuscribirRealtime();
    canalEquipoId = equipoId;
    actualizarIndicadorRT('conectando', 'Conectando actualización en tiempo real…');

    App.canales.disponibilidad = db
      .channel(`rt-disp-${equipoId}-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reservas', filter: `equipo_id=eq.${equipoId}` }, () => {
        if (App.vistaActual === 'view-disponibilidad-equipo') cargarYRenderizar(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'equipos', filter: `id=eq.${equipoId}` }, payload => {
        if (payload.new?.id) {
          const idx = Catalogo.equipos.findIndex(e => e.id === payload.new.id);
          if (idx >= 0) Catalogo.equipos[idx] = { ...Catalogo.equipos[idx], ...payload.new };
        }
        if (App.vistaActual === 'view-disponibilidad-equipo') cargarYRenderizar(true);
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          const hora = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          actualizarIndicadorRT('live', `En vivo · Actualizado ${hora}`);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          actualizarIndicadorRT('conectando', 'Reconectando tiempo real…');
        }
      });
  }

  registrarVista('view-disponibilidad-equipo', {
    publica: true,
    onEnter: entrarDisponibilidad,
    onLeave: desuscribirRealtime
  });

  App.hooksLogout.push(() => {
    cerrarDialogo($('#modal-reserva'));
    desuscribirRealtime();
    Disponibilidad.equipoId = null;
    Disponibilidad.reservas = [];
    pintarBannerPrioridad($('#disp-banner-prioridad'));
  });

  App.hooksCambioSimulacion.push(() => {
    if (App.vistaActual === 'view-disponibilidad-equipo') cargarYRenderizar();
  });

  function rellenarSelect() {
    const sel = $('#disp-equipo');
    if (!sel) return;
    if (!Catalogo.equipos.length) {
      sel.innerHTML = '<option value="">No hay equipos disponibles</option>';
      return;
    }
    sel.innerHTML = Catalogo.equipos
      .map(e => `<option value="${esc(e.id)}">${esc(e.codigo)} · ${esc(e.nombre)} (${esc(e.laboratorio)})</option>`)
      .join('');
    if (Disponibilidad.equipoId && Catalogo.equipos.some(e => e.id === Disponibilidad.equipoId)) {
      sel.value = Disponibilidad.equipoId;
    } else {
      Disponibilidad.equipoId = Catalogo.equipos[0].id;
      sel.value = Disponibilidad.equipoId;
    }
  }
  Disponibilidad.rellenarSelect = rellenarSelect;

  async function abrir(equipoId) {
    Disponibilidad.equipoId = equipoId;
    Catalogo.equipoSeleccionadoId = equipoId;
    if (!Catalogo.equipos.length) await Catalogo.cargarEquipos();
    navigateTo('view-disponibilidad-equipo');
  }
  Disponibilidad.abrir = abrir;

  async function entrarDisponibilidad() {
    if (!Disponibilidad.fecha) Disponibilidad.fecha = fechaLocalISO();
    $('#disp-fecha').value = Disponibilidad.fecha;
    pintarBannerPrioridad($('#disp-banner-prioridad'));
    if (!Catalogo.equipos.length) await Catalogo.cargarEquipos();
    rellenarSelect();
    await cargarYRenderizar();
    suscribirRealtime(Disponibilidad.equipoId);
  }

  function obtenerDiasPeriodo() {
    const base = parseFechaLocal(Disponibilidad.fecha || fechaLocalISO());
    if (Disponibilidad.modo === 'dia') return [base];
    const diaSemana = (base.getDay() + 6) % 7;
    const lunes = new Date(base);
    lunes.setDate(base.getDate() - diaSemana);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(lunes);
      d.setDate(lunes.getDate() + i);
      return d;
    });
  }

  async function cargarYRenderizar(esEventoRealtime = false) {
    const equipoId = Disponibilidad.equipoId;
    const cont = $('#disp-parrilla');
    const avisoBloqueo = $('#disp-aviso-bloqueo');
    const btnFicha = $('#btn-disp-volver-ficha');
    const btnSolicitar = $('#btn-disp-solicitar-reserva');

    pintarBannerPrioridad($('#disp-banner-prioridad'));

    if (!equipoId) {
      avisoBloqueo.hidden = true;
      btnFicha.hidden = true;
      btnSolicitar.hidden = true;
      cont.innerHTML = '<div class="vacio">No hay ningún equipo seleccionado.</div>';
      return;
    }

    let equipo = Catalogo.equipos.find(e => e.id === equipoId);
    if (!equipo || esEventoRealtime) {
      const { data: eqFresh } = await db
        .from('equipos')
        .select('id,codigo,nombre,laboratorio,especificaciones,ubicacion_fisica,estado,acceso_publico,hora_apertura,hora_cierre')
        .eq('id', equipoId)
        .maybeSingle();
      if (eqFresh) {
        equipo = eqFresh;
        const idx = Catalogo.equipos.findIndex(e => e.id === eqFresh.id);
        if (idx >= 0) Catalogo.equipos[idx] = eqFresh;
      }
    }

    if (!equipo) {
      avisoBloqueo.hidden = true;
      btnFicha.hidden = true;
      btnSolicitar.hidden = true;
      cont.innerHTML = '<div class="vacio">El equipo seleccionado no está disponible o requiere iniciar sesión.</div>';
      return;
    }

    btnFicha.hidden = false;
    btnSolicitar.hidden = false;
    btnSolicitar.disabled = equipo.estado === 'bloqueado_mantenimiento';
    const aperturaTxt = String(equipo.hora_apertura || '08:00').slice(0, 5);
    const cierreTxt = String(equipo.hora_cierre || '20:00').slice(0, 5);
    $('#disp-subtitulo').textContent = `${equipo.codigo} · ${equipo.nombre} (${equipo.laboratorio}) · Horario ${aperturaTxt}–${cierreTxt}`;

    const dias = obtenerDiasPeriodo();
    const desde = new Date(dias[0]); desde.setHours(0, 0, 0, 0);
    const hasta = new Date(dias[dias.length - 1]); hasta.setHours(23, 59, 59, 999);

    let reservas = [];
    let cargadoPorRpc = false;
    if (App.user) {
      const { data: rpcData, error: rpcError } = await db.rpc('disponibilidad_equipo', {
        p_equipo: equipoId,
        p_desde: desde.toISOString(),
        p_hasta: hasta.toISOString()
      });
      if (!rpcError && Array.isArray(rpcData)) {
        reservas = rpcData.map(r => ({
          fecha_inicio: r.fecha_inicio,
          fecha_fin: r.fecha_fin,
          estado: r.estado || 'confirmada',
          prioridad_uco: Boolean(r.prioridad_uco)
        }));
        cargadoPorRpc = true;
      }
    }

    if (!cargadoPorRpc) {
      const { data, error } = await db
        .from('reservas')
        .select('id,fecha_inicio,fecha_fin,estado,prioridad_uco,perfiles(vinculacion)')
        .eq('equipo_id', equipoId)
        .in('estado', ['confirmada', 'pendiente_prioridad'])
        .lt('fecha_inicio', hasta.toISOString())
        .gt('fecha_fin', desde.toISOString())
        .order('fecha_inicio', { ascending: true });
      if (!error && Array.isArray(data)) reservas = data;
    }

    Disponibilidad.reservas = reservas;
    renderParrilla(equipo, dias, reservas);
    const hora = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    actualizarIndicadorRT('live', `En vivo · Actualizado ${hora}`);
  }
  Disponibilidad.recargar = cargarYRenderizar;

  function clasificarReserva(reserva) {
    const vinc = reserva?.perfiles?.vinculacion
      ? String(reserva.perfiles.vinculacion).toUpperCase()
      : (reserva?.prioridad_uco ? 'UCO' : 'EXTERNO');
    const esUco = vinc === 'UCO';
    const estadoTxt = reserva?.estado === 'pendiente_prioridad' ? 'Sujeta a prioridad UCO' : 'Confirmada';
    return { esUco, estadoTxt };
  }

  function construirCeldaFranja(inicioSlot, finSlot, reservas, bloqueado, ahora) {
    const horaTxt = `${pad2(inicioSlot.getHours())}:00–${pad2(finSlot.getHours())}:00`;
    if (bloqueado) {
      return `<div class="franja bloqueada" aria-disabled="true">
        <div class="franja-cab"><span>${horaTxt}</span><span aria-hidden="true">⛔</span></div>
        <div class="franja-meta">Bloqueado · Mantenimiento</div>
      </div>`;
    }

    const solapes = reservas.filter(r => new Date(r.fecha_inicio) < finSlot && new Date(r.fecha_fin) > inicioSlot);
    if (solapes.length) {
      if (solapes.some(r => clasificarReserva(r).esUco)) {
        return `<div class="franja ocupada-uco" aria-disabled="true">
          <div class="franja-cab"><span>${horaTxt}</span><span aria-hidden="true">🔒</span></div>
          <div class="franja-meta">Confirmada · No desplazable</div>
          <div class="franja-badges"><span class="badge-uco">Prioridad UCO</span></div>
        </div>`;
      }

      const { estadoTxt } = clasificarReserva(solapes[0]);
      const masDe24h = (inicioSlot.getTime() - ahora.getTime()) >= MS_24H;
      const ucoAprobado = App.user && App.perfil?.estado_cuenta === 'aprobada' && esUsuarioUco();

      if (masDe24h && ucoAprobado) {
        return `<button type="button" class="franja ocupada desplazable"
          data-reservar-inicio="${esc(formatoDatetimeLocal(inicioSlot))}"
          data-reservar-fin="${esc(formatoDatetimeLocal(finSlot))}"
          data-desplazar-externo="1">
          <div class="franja-cab"><span>${horaTxt}</span><span aria-hidden="true">⚡</span></div>
          <div class="franja-meta">Desplazable por UCO (&gt;24h) · Clic para reservar</div>
          <div class="franja-badges"><span class="badge-externo">Reserva Externa</span></div>
        </button>`;
      }

      return `<div class="franja ocupada" aria-disabled="true">
        <div class="franja-cab"><span>${horaTxt}</span><span aria-hidden="true">⏳</span></div>
        <div class="franja-meta">${masDe24h ? `${estadoTxt} · Desplazable por UCO (&gt;24h)` : 'Confirmada · &lt;24h (bloqueada)'}</div>
        <div class="franja-badges"><span class="badge-externo">Reserva Externa</span></div>
      </div>`;
    }

    if (finSlot <= ahora) {
      return `<div class="franja pasada" aria-disabled="true">
        <div class="franja-cab"><span>${horaTxt}</span><span aria-hidden="true">·</span></div>
        <div class="franja-meta">Franja pasada</div>
      </div>`;
    }

    return `<button type="button" class="franja libre"
      data-reservar-inicio="${esc(formatoDatetimeLocal(inicioSlot))}"
      data-reservar-fin="${esc(formatoDatetimeLocal(finSlot))}">
      <div class="franja-cab"><span>${horaTxt}</span><span aria-hidden="true">✓</span></div>
      <div class="franja-meta">Libre · Clic para reservar</div>
    </button>`;
  }

  function renderParrilla(equipo, dias, reservas) {
    const cont = $('#disp-parrilla');
    const bloqueado = equipo.estado === 'bloqueado_mantenimiento';
    $('#disp-aviso-bloqueo').hidden = !bloqueado;

    const horaInicio = Math.floor(horaAMinutos(equipo.hora_apertura, 8 * 60) / 60);
    const horaFin = Math.ceil(horaAMinutos(equipo.hora_cierre, 20 * 60) / 60);
    const horas = [];
    for (let h = horaInicio; h < horaFin; h++) horas.push(h);

    if (!horas.length) {
      cont.innerHTML = '<div class="vacio">El equipo no tiene un horario operativo válido.</div>';
      return;
    }

    const ahora = new Date();
    if (Disponibilidad.modo === 'dia') {
      const dia = dias[0];
      const tituloDia = dia.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      const tarjetas = horas.map(h => {
        const ini = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), h, 0, 0, 0);
        const fin = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), h + 1, 0, 0, 0);
        return construirCeldaFranja(ini, fin, reservas, bloqueado, ahora);
      }).join('');
      cont.innerHTML = `<h2 class="disp-dia-titulo">${esc(tituloDia)}</h2><div class="disp-grid-dia">${tarjetas}</div>`;
      return;
    }

    const cabDias = dias.map(d => `<th>${esc(d.toLocaleDateString('es-ES', { weekday: 'short', day: '2-digit', month: '2-digit' }))}</th>`).join('');
    const filas = horas.map(h => {
      const celdas = dias.map(d => {
        const ini = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0, 0, 0);
        const fin = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h + 1, 0, 0, 0);
        return `<td>${construirCeldaFranja(ini, fin, reservas, bloqueado, ahora)}</td>`;
      }).join('');
      return `<tr><td class="celda-hora">${pad2(h)}:00</td>${celdas}</tr>`;
    }).join('');

    cont.innerHTML = `<div class="disp-semana-wrap"><table class="disp-tabla-semana"><thead><tr><th class="col-hora">Hora</th>${cabDias}</tr></thead><tbody>${filas}</tbody></table></div>`;
  }

  // --- MODAL SOLICITAR RESERVA (<dialog>) ---
  const dlgRes = $('#modal-reserva');
  const alertaRes = $('#modal-res-alerta');

  function mostrarAlertaModal(texto, tipo = 'error') {
    alertaRes.textContent = texto;
    alertaRes.className = `modal-res-alerta${tipo === 'info' ? ' info' : ''}`;
    alertaRes.hidden = false;
  }
  const ocultarAlertaModal = () => { alertaRes.hidden = true; alertaRes.textContent = ''; };

  function actualizarResumenModal() {
    const equipo = Catalogo.equipos.find(e => e.id === $('#mres-equipo').value);
    pintarBannerPrioridad($('#modal-res-prioridad'));
    if (!equipo) { $('#modal-res-resumen').innerHTML = ''; $('#mres-ayuda-horario').textContent = ''; return; }

    const apertura = String(equipo.hora_apertura || '08:00').slice(0, 5);
    const cierre = String(equipo.hora_cierre || '20:00').slice(0, 5);
    const [, estadoTxt] = PILOTO[equipo.estado] || ['', equipo.estado];
    $('#modal-res-resumen').innerHTML = `
      <div><strong>Laboratorio / Ubicación</strong>${esc(equipo.laboratorio)} · ${esc(equipo.ubicacion_fisica)}</div>
      <div><strong>Horario operativo</strong>${esc(apertura)} – ${esc(cierre)}</div>
      <div><strong>Estado del equipo</strong>${esc(estadoTxt)}</div>
    `;
    $('#mres-ayuda-horario').textContent = esUsuarioUco()
      ? `Horario operativo: ${apertura}–${cierre}. Con más de 24h de antelación, tu reserva UCO puede desplazar reservas externas.`
      : `Horario operativo: ${apertura}–${cierre}. Las reservas externas quedan sujetas a prioridad UCO hasta 24h antes.`;
  }

  function abrirModalReserva({ equipoId, inicioISO, finISO, desplazarExterno = false, btnOrigen = null } = {}) {
    if (!App.user) {
      mostrarAlerta('Inicia sesión para solicitar una reserva.', 'aviso');
      return navigateTo('view-login');
    }
    if (App.perfil?.estado_cuenta !== 'aprobada') {
      return mostrarAlerta('Tu cuenta debe estar aprobada por un administrador para reservar.', 'aviso');
    }

    const sel = $('#mres-equipo');
    sel.innerHTML = Catalogo.equipos
      .map(e => `<option value="${esc(e.id)}">${esc(e.codigo)} · ${esc(e.nombre)}${e.estado === 'bloqueado_mantenimiento' ? ' (Bloqueado)' : ''}</option>`)
      .join('');

    const idObjetivo = equipoId || Disponibilidad.equipoId || Catalogo.equipos[0]?.id;
    if (idObjetivo && $(`#mres-equipo option[value="${CSS.escape(idObjetivo)}"]`)) sel.value = idObjetivo;

    const equipo = Catalogo.equipos.find(e => e.id === sel.value);
    if (!equipo) return mostrarAlerta('No hay equipos disponibles para reservar.', 'aviso');

    let fechaStr = Disponibilidad.fecha || fechaLocalISO();
    let hIniStr = String(equipo.hora_apertura || '09:00').slice(0, 5);
    let hFinStr = `${pad2(Math.min(23, Number(hIniStr.slice(0, 2)) + 1))}:${hIniStr.slice(3, 5)}`;

    if (inicioISO && finISO) {
      const [fI, tI] = String(inicioISO).split('T');
      const [, tF] = String(finISO).split('T');
      if (fI) fechaStr = fI;
      if (tI) hIniStr = tI.slice(0, 5);
      if (tF) hFinStr = tF.slice(0, 5);
    }

    $('#mres-fecha').value = fechaStr;
    $('#mres-hora-inicio').value = hIniStr;
    $('#mres-hora-fin').value = hFinStr;
    ocultarAlertaModal();
    actualizarResumenModal();

    if (desplazarExterno && esUsuarioUco()) {
      mostrarAlertaModal('Esta franja está ocupada por una reserva externa. Al confirmar se aplicará la prioridad UCO.', 'info');
    }
    $('#btn-modal-res-confirmar').textContent = desplazarExterno && esUsuarioUco() ? 'Confirmar con Prioridad UCO' : 'Confirmar reserva';

    origenBtn = btnOrigen;
    abrirDialogo(dlgRes);
    $('#mres-hora-inicio').focus();
  }

  dlgRes.addEventListener('close', () => {
    ocultarAlertaModal();
    if (origenBtn && document.contains(origenBtn)) origenBtn.focus();
    origenBtn = null;
  });
  dlgRes.addEventListener('click', e => {
    if (e.target === dlgRes && !$('#btn-modal-res-confirmar').disabled) cerrarDialogo(dlgRes);
  });
  $('#btn-modal-res-x').addEventListener('click', () => cerrarDialogo(dlgRes));
  $('#btn-modal-res-cancelar').addEventListener('click', () => cerrarDialogo(dlgRes));
  $('#mres-equipo').addEventListener('change', () => { ocultarAlertaModal(); actualizarResumenModal(); });
  $('#mres-fecha').addEventListener('change', ocultarAlertaModal);
  $('#mres-hora-inicio').addEventListener('input', ocultarAlertaModal);
  $('#mres-hora-fin').addEventListener('input', ocultarAlertaModal);

  $('#form-modal-reserva').addEventListener('submit', async e => {
    e.preventDefault();
    ocultarAlertaModal();
    if (!App.user) { cerrarDialogo(dlgRes); return navigateTo('view-login'); }

    const equipoId = $('#mres-equipo').value;
    const fechaVal = $('#mres-fecha').value;
    const hIniVal = $('#mres-hora-inicio').value;
    const hFinVal = $('#mres-hora-fin').value;
    if (!equipoId || !fechaVal || !hIniVal || !hFinVal) return mostrarAlertaModal('Completa todos los campos.');

    const [y, m, d] = fechaVal.split('-').map(Number);
    const [hi, mi] = hIniVal.split(':').map(Number);
    const [hf, mf] = hFinVal.split(':').map(Number);
    const dtInicio = new Date(y, m - 1, d, hi, mi, 0, 0);
    const dtFin = new Date(y, m - 1, d, hf, mf, 0, 0);
    if (!(dtFin > dtInicio)) return mostrarAlertaModal('La hora de fin debe ser posterior a la hora de inicio.');

    const btnConfirmar = $('#btn-modal-res-confirmar');
    const btnCancelar = $('#btn-modal-res-cancelar');
    const textoOriginal = btnConfirmar.textContent;
    btnConfirmar.disabled = true;
    btnCancelar.disabled = true;
    btnConfirmar.textContent = 'Reservando…';

    try {
      const { data: resultado, error } = await db.rpc('crear_reserva_segura', {
        p_usuario_id: App.user.id,
        p_equipo_id: equipoId,
        p_fecha_inicio: dtInicio.toISOString(),
        p_fecha_fin: dtFin.toISOString()
      });

      if (error) {
        const msg = String(error.message || 'No se pudo completar la reserva.');
        mostrarAlertaModal(msg, 'error');
        mostrarAlerta(msg, 'error', 6000);
        await cargarYRenderizar(true);
        return;
      }

      cerrarDialogo(dlgRes);
      Disponibilidad.equipoId = equipoId;
      Disponibilidad.fecha = fechaVal;
      $('#disp-equipo').value = equipoId;
      $('#disp-fecha').value = fechaVal;
      await cargarYRenderizar(true);
      suscribirRealtime(equipoId);

      const desplazadas = Number(resultado?.desplazadas || 0);
      if (desplazadas > 0) {
        mostrarAlerta(`Reserva UCO confirmada (${desplazadas} ${plural(desplazadas, 'reserva externa desplazada', 'reservas externas desplazadas')}).`, 'exito', 6000);
      } else if (resultado?.estado === 'pendiente_prioridad') {
        mostrarAlerta('Reserva externa registrada (sujeta a prioridad UCO hasta 24h antes).', 'exito', 5500);
      } else {
        mostrarAlerta('Reserva confirmada correctamente.', 'exito');
      }
    } catch (err) {
      mostrarAlertaModal(err?.message || 'Error de red.', 'error');
    } finally {
      btnConfirmar.disabled = false;
      btnCancelar.disabled = false;
      btnConfirmar.textContent = textoOriginal;
    }
  });

  // Controles de la parrilla
  $('#disp-equipo').addEventListener('change', async e => {
    Disponibilidad.equipoId = e.target.value;
    Catalogo.equipoSeleccionadoId = e.target.value;
    await cargarYRenderizar();
    suscribirRealtime(Disponibilidad.equipoId);
  });

  $('#disp-fecha').addEventListener('change', e => {
    Disponibilidad.fecha = e.target.value || fechaLocalISO();
    cargarYRenderizar();
  });

  $$('[data-disp-modo]').forEach(btn => {
    btn.addEventListener('click', () => {
      Disponibilidad.modo = btn.dataset.dispModo;
      $$('[data-disp-modo]').forEach(b => b.classList.toggle('activo', b === btn));
      cargarYRenderizar();
    });
  });

  function desplazarFecha(paso) {
    const base = parseFechaLocal(Disponibilidad.fecha || fechaLocalISO());
    base.setDate(base.getDate() + (Disponibilidad.modo === 'semana' ? paso * 7 : paso));
    Disponibilidad.fecha = fechaLocalISO(base);
    $('#disp-fecha').value = Disponibilidad.fecha;
    cargarYRenderizar();
  }
  $('#btn-disp-prev').addEventListener('click', () => desplazarFecha(-1));
  $('#btn-disp-next').addEventListener('click', () => desplazarFecha(1));
  $('#btn-disp-hoy').addEventListener('click', () => {
    Disponibilidad.fecha = fechaLocalISO();
    $('#disp-fecha').value = Disponibilidad.fecha;
    cargarYRenderizar();
  });
  $('#btn-disp-volver-ficha').addEventListener('click', () => {
    if (Disponibilidad.equipoId) Catalogo.abrirFichaEquipo(Disponibilidad.equipoId);
  });
  $('#btn-disp-solicitar-reserva').addEventListener('click', e => {
    abrirModalReserva({ equipoId: Disponibilidad.equipoId, btnOrigen: e.currentTarget });
  });
  $('#disp-parrilla').addEventListener('click', e => {
    const btn = e.target.closest('button[data-reservar-inicio]');
    if (!btn) return;
    abrirModalReserva({
      equipoId: Disponibilidad.equipoId,
      inicioISO: btn.dataset.reservarInicio,
      finISO: btn.dataset.reservarFin,
      desplazarExterno: btn.dataset.desplazarExterno === '1',
      btnOrigen: btn
    });
  });
})();