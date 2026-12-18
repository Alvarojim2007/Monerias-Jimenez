(function moduloAdminYInformes() {
  const esAdmin = () => esAdminReal() || (App.perfil?.rol === 'administrador' && App.perfil?.estado_cuenta === 'aprobada');
  const puedeInformes = () => esAdminReal() || (['responsable_economico', 'administrador'].includes(App.perfil?.rol) && App.perfil?.estado_cuenta === 'aprobada');

  const fechaIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // =========================================================
  // 1. SOLICITUDES PENDIENTES
  // =========================================================
  registrarVista('view-admin-solicitudes', { requiereAprobada: true, onEnter: cargarSolicitudes });

  const dlgSol = $('#modal-solicitud');
  const tbodySol = $('#solicitudes-tbody');
  let solicitudes = [];
  let solicitudActiva = null;
  let botonOrigenSol = null;
  let procesandoSol = false;
  let temporizadorSol = null;

  function pintarBadgesSolicitudes(n) {
    ['#badge-solicitudes', '#badge-solicitudes-titulo'].forEach(sel => {
      const b = $(sel);
      if (!b) return;
      b.textContent = n;
      b.hidden = n === 0;
    });
  }

  function renderSolicitudes() {
    const n = solicitudes.length;
    pintarBadgesSolicitudes(n);
    $('#solicitudes-mensaje').hidden = true;
    $('#solicitudes-cargando').hidden = true;
    $('#solicitudes-vacio').hidden = n > 0;
    $('#solicitudes-tabla-wrap').hidden = n === 0;
    $('#solicitudes-resumen').textContent = n
      ? `${n} ${plural(n, 'solicitud pendiente', 'solicitudes pendientes')} de revisión.`
      : '';
    tbodySol.innerHTML = solicitudes.map(s => `
      <tr data-id="${esc(s.id)}">
        <td><strong>${esc(s.nombre)}</strong></td>
        <td>${esc(s.email)}</td>
        <td>${esc(s.nif)}</td>
        <td>${s.vinculacion ? `<span class="${s.vinculacion === 'UCO' ? 'badge-uco' : 'badge-externo'}">${esc(s.vinculacion)}</span>` : '—'}</td>
        <td>${esc(s.organizacion)}</td>
        <td>${s.consentimiento_rgpd ? 'Sí' : '<span class="rgpd-no">No</span>'}</td>
        <td>${esc(formatearFecha(s.created_at))}</td>
        <td class="col-acciones">
          <button type="button" class="btn-success btn-sm" data-accion="aprobar">Aceptar</button>
          <button type="button" class="btn-danger btn-sm" data-accion="rechazar">Rechazar</button>
        </td>
      </tr>`).join('');
  }

  async function cargarSolicitudes({ silencioso = false } = {}) {
    if (!esAdmin()) return;
    if (!silencioso) {
      $('#solicitudes-mensaje').hidden = true;
      $('#solicitudes-cargando').hidden = false;
      $('#solicitudes-vacio').hidden = true;
      $('#solicitudes-tabla-wrap').hidden = true;
    }
    const { data, error } = await db
      .from('perfiles')
      .select('id, nombre, email, nif, vinculacion, organizacion, consentimiento_rgpd, created_at')
      .eq('estado_cuenta', 'pendiente')
      .order('created_at', { ascending: true });
    if (error) {
      if (!silencioso) {
        $('#solicitudes-cargando').hidden = true;
        $('#solicitudes-mensaje').textContent = 'No se pudieron cargar las solicitudes: ' + error.message;
        $('#solicitudes-mensaje').hidden = false;
      }
      return;
    }
    solicitudes = data || [];
    renderSolicitudes();
  }

  async function refrescarContadorSolicitudes() {
    if (!esAdmin()) return;
    const { count, error } = await db.from('perfiles').select('id', { count: 'exact', head: true }).eq('estado_cuenta', 'pendiente');
    if (!error) pintarBadgesSolicitudes(count ?? 0);
  }

  function abrirDialogoSolicitud(id, decision, boton) {
    const s = solicitudes.find(x => x.id === id);
    if (!s) return;
    const aprobar = decision === 'aprobar';
    solicitudActiva = { s, decision };
    botonOrigenSol = boton;
    $('#modal-sol-titulo').textContent = aprobar ? 'Aceptar solicitud de registro' : 'Rechazar solicitud de registro';
    $('#modal-sol-pregunta').textContent = aprobar ? `¿Aceptar la solicitud de ${s.nombre}?` : `¿Rechazar la solicitud de ${s.nombre}?`;
    $('#msd-email').textContent = s.email;
    $('#msd-nif').textContent = s.nif;
    $('#msd-vinc').textContent = s.vinculacion || '—';
    $('#msd-org').textContent = s.organizacion;
    $('#modal-sol-efecto').textContent = aprobar
      ? 'Podrá iniciar sesión y reservar equipos.'
      : 'No podrá acceder a la plataforma.';
    $('#modal-sol-rgpd').hidden = !!s.consentimiento_rgpd;
    $('#modal-sol-motivo-campo').hidden = aprobar;
    $('#modal-sol-motivo').value = '';
    $('#modal-sol-error').hidden = true;
    const ok = $('#btn-modal-sol-confirmar');
    ok.className = aprobar ? 'btn-success' : 'btn-danger';
    ok.textContent = aprobar ? 'Aceptar solicitud' : 'Rechazar solicitud';
    ok.disabled = false;
    $('#btn-modal-sol-cancelar').disabled = false;
    abrirDialogo(dlgSol);
  }

  tbodySol.addEventListener('click', e => {
    const b = e.target.closest('button[data-accion]');
    if (b) abrirDialogoSolicitud(b.closest('tr').dataset.id, b.dataset.accion, b);
  });
  $('#btn-recargar-solicitudes').addEventListener('click', () => cargarSolicitudes());
  $('#btn-modal-sol-cancelar').addEventListener('click', () => cerrarDialogo(dlgSol));
  dlgSol.addEventListener('click', e => { if (e.target === dlgSol && !procesandoSol) cerrarDialogo(dlgSol); });
  dlgSol.addEventListener('close', () => {
    solicitudActiva = null;
    if (botonOrigenSol && document.contains(botonOrigenSol)) botonOrigenSol.focus();
    else $('#solicitudes-titulo')?.focus();
    botonOrigenSol = null;
  });

  $('#btn-modal-sol-confirmar').addEventListener('click', async () => {
    if (!solicitudActiva || procesandoSol) return;
    const { s, decision } = solicitudActiva;
    const ok = $('#btn-modal-sol-confirmar');
    const cancelar = $('#btn-modal-sol-cancelar');
    const etiqueta = ok.textContent;
    procesandoSol = true;
    ok.disabled = true;
    cancelar.disabled = true;
    ok.textContent = 'Guardando…';
    $('#modal-sol-error').hidden = true;

    try {
      const motivo = decision === 'rechazar' ? $('#modal-sol-motivo').value.trim() : '';
      const { error } = await db.rpc('resolver_solicitud_registro', {
        p_perfil_id: s.id,
        p_decision: decision,
        p_motivo: motivo || null
      });
      if (error) {
        $('#modal-sol-error').textContent = error.message || 'No se pudo guardar la decisión.';
        $('#modal-sol-error').hidden = false;
        return;
      }
      solicitudes = solicitudes.filter(x => x.id !== s.id);
      renderSolicitudes();
      cerrarDialogo(dlgSol);
      mostrarAlerta(decision === 'aprobar' ? `Solicitud de ${s.nombre} aceptada.` : `Solicitud de ${s.nombre} rechazada.`, 'exito');
    } finally {
      procesandoSol = false;
      ok.disabled = false;
      cancelar.disabled = false;
      ok.textContent = etiqueta;
    }
  });

  // =========================================================
  // 2. GESTIÓN DE ROLES
  // =========================================================
  registrarVista('view-admin-roles', { requiereAprobada: true, onEnter: cargarRoles });

  const tbodyRoles = $('#roles-tbody');
  let usuariosRoles = [];
  const rolesPendientes = new Map();
  const rolesEnCurso = new Set();

  const adminsActivos = () => usuariosRoles.filter(u => u.rol === 'administrador').length;
  function mostrarMensajeRoles(texto, tipo = 'error') {
    const m = $('#roles-mensaje');
    m.textContent = texto;
    m.className = 'mensaje-form ' + tipo;
    m.hidden = false;
  }

  function renderRoles() {
    const q = $('#roles-filtro').value.trim().toLowerCase();
    const filas = usuariosRoles.filter(u => !q || [u.nombre, u.email, u.nif].some(v => String(v ?? '').toLowerCase().includes(q)));
    $('#roles-cargando').hidden = true;
    $('#roles-vacio').hidden = filas.length > 0;
    $('#roles-tabla-wrap').hidden = filas.length === 0;
    $('#roles-resumen').textContent = usuariosRoles.length
      ? `${filas.length} de ${usuariosRoles.length} usuarios aprobados · ${adminsActivos()} ${plural(adminsActivos(), 'administrador activo', 'administradores activos')}.`
      : '';
    tbodyRoles.innerHTML = filas.map(u => {
      const elegido = rolesPendientes.get(u.id) ?? u.rol;
      const opciones = ROLES_OFICIALES.map(r => `<option value="${r}" ${r === elegido ? 'selected' : ''}>${esc(ETIQUETA_ROL[r])}</option>`).join('');
      const yo = u.id === App.user?.id;
      return `<tr data-id="${esc(u.id)}">
        <td><strong>${esc(u.nombre)}</strong>${yo ? '<span class="yo">(tú)</span>' : ''}</td>
        <td>${esc(u.email)}</td>
        <td>${esc(u.nif)}</td>
        <td>${u.vinculacion ? `<span class="${u.vinculacion === 'UCO' ? 'badge-uco' : 'badge-externo'}">${esc(u.vinculacion)}</span>` : '—'}</td>
        <td>${esc(u.organizacion)}</td>
        <td><span class="piloto ok">${esc(ETIQUETA_ROL[u.rol] || u.rol)}</span></td>
        <td><select data-rol-select aria-label="Nuevo rol de ${esc(u.nombre)}">${opciones}</select></td>
        <td class="col-acciones">
          <button type="button" class="btn-primary btn-sm" data-accion="actualizar-rol" ${elegido === u.rol ? 'disabled' : ''}>Actualizar Rol</button>
        </td>
      </tr>`;
    }).join('');
  }

  async function cargarRoles() {
    if (!esAdmin()) return;
    $('#roles-mensaje').hidden = true;
    $('#roles-cargando').hidden = false;
    $('#roles-vacio').hidden = true;
    $('#roles-tabla-wrap').hidden = true;
    const { data, error } = await db
      .from('perfiles')
      .select('id, nombre, email, nif, vinculacion, organizacion, rol')
      .eq('estado_cuenta', 'aprobada')
      .order('nombre', { ascending: true });
    if (error) {
      $('#roles-cargando').hidden = true;
      return mostrarMensajeRoles('No se pudieron cargar los usuarios: ' + error.message);
    }
    usuariosRoles = data || [];
    rolesPendientes.clear();
    renderRoles();
  }

  async function actualizarRol(id) {
    if (!esAdmin() || rolesEnCurso.has(id)) return;
    const u = usuariosRoles.find(x => x.id === id);
    if (!u) return;
    const nuevo = rolesPendientes.get(id) ?? u.rol;
    $('#roles-mensaje').hidden = true;
    if (!ROLES_OFICIALES.includes(nuevo) || nuevo === u.rol) return;

    const esYo = id === App.user.id;
    const pierdeAdmin = u.rol === 'administrador' && nuevo !== 'administrador';
    if (esYo && pierdeAdmin && adminsActivos() <= 1) {
      rolesPendientes.delete(id);
      renderRoles();
      return mostrarMensajeRoles('No puedes quitarte el rol de administrador: eres el único administrador activo.');
    }
    if (esYo && pierdeAdmin && !confirm('Vas a quitarte tu propio rol de administrador. ¿Continuar?')) return;

    rolesEnCurso.add(id);
    tbodyRoles.querySelector(`tr[data-id="${CSS.escape(id)}"]`)?.classList.add('guardando');
    const anterior = u.rol;
    try {
      const { error } = await db.rpc('cambiar_rol_usuario', { p_perfil_id: id, p_nuevo_rol: nuevo });
      if (error) {
        rolesPendientes.delete(id);
        renderRoles();
        return mostrarMensajeRoles(error.message || 'No se pudo cambiar el rol.');
      }
      u.rol = nuevo;
      rolesPendientes.delete(id);
      mostrarAlerta(`Rol de ${u.nombre}: ${ETIQUETA_ROL[anterior]} → ${ETIQUETA_ROL[nuevo]}.`, 'exito');
      renderRoles();
      if (esYo) {
        await cargarPerfil();
        renderControlesSimulacion();
        actualizarNavbar();
        pintarUsuarioNavbar();
        renderInicio();
        if (!puedeAcceder('view-admin-roles')) navigateTo('view-inicio');
      }
    } finally {
      rolesEnCurso.delete(id);
    }
  }

  tbodyRoles.addEventListener('change', e => {
    const s = e.target.closest('select[data-rol-select]');
    if (!s) return;
    const tr = s.closest('tr');
    const u = usuariosRoles.find(x => x.id === tr.dataset.id);
    if (!u) return;
    if (s.value === u.rol) rolesPendientes.delete(u.id);
    else rolesPendientes.set(u.id, s.value);
    tr.querySelector('button[data-accion="actualizar-rol"]').disabled = s.value === u.rol;
  });
  tbodyRoles.addEventListener('click', e => {
    const b = e.target.closest('button[data-accion="actualizar-rol"]');
    if (b && !b.disabled) actualizarRol(b.closest('tr').dataset.id);
  });
  $('#btn-recargar-roles').addEventListener('click', cargarRoles);
  $('#roles-filtro').addEventListener('input', renderRoles);

  // =========================================================
  // 3. INFORMES ECONÓMICOS
  // =========================================================
  registrarVista('view-informes-economicos', { requiereAprobada: true, onEnter: entrarInformes });

  const fmtNum = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtPct = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fmtInt = new Intl.NumberFormat('es-ES');
  const horas = n => fmtNum.format(n);
  const pct = (parte, total) => total > 0 ? fmtPct.format(parte / total * 100) + ' %' : '—';
  const ETIQUETA_AGRUPACION = { equipo: 'Equipo', usuario: 'Usuario', organizacion: 'Organización / Grupo / Empresa', vinculacion: 'Tipo de vinculación' };

  let equiposInf = [];
  let filasInf = [];
  let claveDatos = null;
  let metaInf = null;
  let ultimoInforme = null;
  let turnoConsulta = 0;

  const mostrarMensajeInf = (t, tipo = 'error') => {
    const m = $('#inf-mensaje');
    m.textContent = t;
    m.className = 'mensaje-form ' + tipo;
    m.hidden = false;
  };

  async function entrarInformes() {
    if (!puedeInformes()) return navigateTo('view-inicio');
    if (!$('#inf-ini').value || !$('#inf-fin').value) {
      const hoy = new Date();
      $('#inf-ini').value = fechaIso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
      $('#inf-fin').value = fechaIso(hoy);
    }
    if (!equiposInf.length) {
      const { data, error } = await db.from('equipos').select('id, codigo, nombre, laboratorio').order('codigo');
      if (error) return mostrarMensajeInf('No se pudo cargar el listado de equipos: ' + error.message);
      equiposInf = data || [];
      const labs = [...new Set(equiposInf.map(e => (e.laboratorio || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
      $('#inf-lab').innerHTML = '<option value="">Todos los laboratorios</option>' + labs.map(l => `<option value="${esc(l)}">${esc(l)}</option>`).join('');
      rellenarEquiposInf();
    }
  }

  function rellenarEquiposInf() {
    const lab = $('#inf-lab').value;
    const previo = $('#inf-equipo').value;
    const lista = equiposInf.filter(e => !lab || (e.laboratorio || '').trim() === lab);
    $('#inf-equipo').innerHTML = '<option value="">Todos los equipos</option>' +
      lista.map(e => `<option value="${esc(e.id)}">${esc(e.codigo)} · ${esc(e.nombre)}</option>`).join('');
    if (lista.some(e => String(e.id) === previo)) $('#inf-equipo').value = previo;
  }

  function leerCriterios() {
    const ini = $('#inf-ini').value;
    const fin = $('#inf-fin').value;
    if (!ini || !fin) return { error: 'Indica la fecha de inicio y la fecha de fin.' };
    if (fin < ini) return { error: 'La fecha de fin no puede ser anterior a la de inicio.' };
    return {
      ini, fin,
      desde: new Date(`${ini}T00:00:00`),
      hasta: new Date(`${fin}T23:59:59.999`),
      lab: $('#inf-lab').value,
      equipoId: $('#inf-equipo').value
    };
  }

  async function consultarReservasInf(c) {
    const { data, error } = await db.rpc('informe_horas_consumidas', {
      p_desde: c.desde.toISOString(),
      p_hasta: c.hasta.toISOString(),
      p_equipo: c.equipoId || null,
      p_laboratorio: c.lab || null
    });
    if (error) throw error;
    return data || [];
  }

  const esUco = r => String(r.vinculacion ?? '').trim().toUpperCase() === 'UCO';
  const horasReserva = r => {
    const h = (new Date(r.fecha_fin) - new Date(r.fecha_inicio)) / 3600000;
    return Number.isFinite(h) && h > 0 ? h : 0;
  };

  const AGRUPADORES = {
    equipo:       r => ({ clave: 'e:' + r.equipo_id, etiqueta: [r.equipo_codigo, r.equipo_nombre].filter(Boolean).join(' · ') || '(Equipo)', detalle: r.laboratorio || '' }),
    usuario:      r => ({ clave: 'u:' + r.usuario_id, etiqueta: r.usuario_nombre || '(Usuario)', detalle: [r.usuario_email, r.organizacion].filter(Boolean).join(' · ') }),
    organizacion: r => { const o = (r.organizacion || '').trim() || '(Sin organización)'; return { clave: 'o:' + o.toLowerCase(), etiqueta: o, detalle: '' }; },
    vinculacion:  r => { const v = esUco(r) ? 'UCO' : 'Externo'; return { clave: 'v:' + v, etiqueta: v === 'UCO' ? 'UCO (uso interno)' : 'Externo', detalle: '' }; }
  };

  function renderInforme() {
    const agrup = $('#inf-agrupar').value;
    const mapa = new Map();
    const totales = { sesiones: 0, horas: 0, horasUco: 0, horasExt: 0 };
    for (const r of filasInf) {
      const h = horasReserva(r);
      const uco = esUco(r);
      const g = AGRUPADORES[agrup](r);
      let acc = mapa.get(g.clave);
      if (!acc) mapa.set(g.clave, acc = { etiqueta: g.etiqueta, detalle: g.detalle, sesiones: 0, horas: 0, horasUco: 0, horasExt: 0 });
      acc.sesiones++; acc.horas += h; uco ? (acc.horasUco += h) : (acc.horasExt += h);
      totales.sesiones++; totales.horas += h; uco ? (totales.horasUco += h) : (totales.horasExt += h);
    }
    const grupos = [...mapa.values()].sort((a, b) => b.horas - a.horas || a.etiqueta.localeCompare(b.etiqueta, 'es'));
    ultimoInforme = { grupos, totales, agrupacion: agrup };

    $('#inf-th-grupo').textContent = ETIQUETA_AGRUPACION[agrup];
    $('#kpi-horas').textContent = horas(totales.horas);
    $('#kpi-horas-sub').textContent = `${fmtInt.format(grupos.length)} ${plural(grupos.length, 'grupo', 'grupos')}`;
    $('#kpi-reservas').textContent = fmtInt.format(totales.sesiones);
    $('#kpi-reservas-sub').textContent = totales.sesiones ? `Media de ${horas(totales.horas / totales.sesiones)} h/sesión` : '';
    $('#kpi-uco').textContent = horas(totales.horasUco);
    $('#kpi-uco-sub').textContent = pct(totales.horasUco, totales.horas) + ' del total';
    $('#kpi-ext').textContent = horas(totales.horasExt);
    $('#kpi-ext-sub').textContent = pct(totales.horasExt, totales.horas) + ' del total';

    const pUco = totales.horas > 0 ? totales.horasUco / totales.horas * 100 : 0;
    $('#rep-uco').style.width = pUco + '%';
    $('#rep-ext').style.width = (totales.horas > 0 ? 100 - pUco : 0) + '%';

    $('#inf-tbody').innerHTML = grupos.map(g => `<tr>
      <td><strong>${esc(g.etiqueta)}</strong>${g.detalle ? `<small>${esc(g.detalle)}</small>` : ''}</td>
      <td class="num">${fmtInt.format(g.sesiones)}</td>
      <td class="num">${horas(g.horas)}</td>
      <td class="num">${pct(g.horas, totales.horas)}</td>
      <td class="num">${horas(g.horasUco)}</td>
      <td class="num">${horas(g.horasExt)}</td>
    </tr>`).join('');
    $('#inf-tfoot').innerHTML = `<tr>
      <td>Total</td>
      <td class="num">${fmtInt.format(totales.sesiones)}</td>
      <td class="num">${horas(totales.horas)}</td>
      <td class="num">${totales.horas > 0 ? '100,0 %' : '—'}</td>
      <td class="num">${horas(totales.horasUco)}</td>
      <td class="num">${horas(totales.horasExt)}</td>
    </tr>`;
    $('#inf-meta').textContent = `Periodo ${metaInf.ini} a ${metaInf.fin}.`;
  }

  function mostrarEstadoInf({ cargando = false, vacio = null, resultados = false }) {
    $('#inf-cargando').hidden = !cargando;
    $('#inf-vacio').hidden = vacio === null;
    if (vacio !== null) $('#inf-vacio').textContent = vacio;
    $('#inf-resultados').hidden = !resultados;
    $('#btn-descargar-informe').disabled = !resultados;
  }

  async function generarInforme() {
    if (!puedeInformes()) return;
    $('#inf-mensaje').hidden = true;
    const c = leerCriterios();
    if (c.error) { mostrarEstadoInf({}); return mostrarMensajeInf(c.error); }

    const turno = ++turnoConsulta;
    const btn = $('#btn-generar-informe');
    btn.disabled = true;
    mostrarEstadoInf({ cargando: true });
    try {
      const filas = await consultarReservasInf(c);
      if (turno !== turnoConsulta) return;
      filasInf = filas;
      claveDatos = [c.ini, c.fin, c.lab, c.equipoId].join('|');
      metaInf = { ini: c.ini, fin: c.fin };
      if (!filas.length) {
        ultimoInforme = null;
        return mostrarEstadoInf({ vacio: `No hay reservas confirmadas entre el ${c.ini} y el ${c.fin}.` });
      }
      mostrarEstadoInf({ resultados: true });
      renderInforme();
    } catch (err) {
      if (turno !== turnoConsulta) return;
      mostrarEstadoInf({});
      mostrarMensajeInf('No se pudo generar el informe: ' + (err?.message || 'error desconocido'));
    } finally {
      if (turno === turnoConsulta) btn.disabled = false;
    }
  }

  $('#form-informe').addEventListener('submit', e => { e.preventDefault(); generarInforme(); });
  $('#inf-lab').addEventListener('change', rellenarEquiposInf);
  $('#inf-agrupar').addEventListener('change', () => {
    const c = leerCriterios();
    if (!c.error && filasInf.length && [c.ini, c.fin, c.lab, c.equipoId].join('|') === claveDatos) renderInforme();
  });

  const celdaTexto = v => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const celdaNum = n => fmtNum.format(n).replace(/\./g, '');

  $('#btn-descargar-informe').addEventListener('click', () => {
    if (!ultimoInforme) return;
    const { grupos, totales, agrupacion } = ultimoInforme;
    const filas = [[ETIQUETA_AGRUPACION[agrupacion], 'Detalle', 'Sesiones', 'Horas', '% del total', 'Horas UCO', 'Horas externas']];
    grupos.forEach(g => filas.push([g.etiqueta, g.detalle, g.sesiones, celdaNum(g.horas), totales.horas > 0 ? celdaNum(g.horas / totales.horas * 100) : '0,00', celdaNum(g.horasUco), celdaNum(g.horasExt)]));
    filas.push(['TOTAL', '', totales.sesiones, celdaNum(totales.horas), totales.horas > 0 ? '100,00' : '0,00', celdaNum(totales.horasUco), celdaNum(totales.horasExt)]);
    const csv = filas.map((f, i) => f.map((v, j) => (i === 0 || j <= 1) ? celdaTexto(v) : String(v)).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `informe_horas_${agrupacion}_${metaInf?.ini || ''}_${metaInf?.fin || ''}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    mostrarAlerta('Informe CSV descargado.', 'exito', 3000);
  });

  // =========================================================
  // 4. AUDITORÍA (SOLO LECTURA)
  // =========================================================
  registrarVista('view-admin-auditoria', { requiereAprobada: true, onEnter: () => cargarAuditoria() });

  const POR_PAGINA = 50;
  const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let registrosAud = [];
  let totalAud = 0;
  let filtrosAud = null;
  let turnoAud = 0;
  const nombresAud = new Map();

  async function resolverNombresAud(filas) {
    const ids = new Set();
    for (const r of filas) {
      if (RE_UUID.test(r.usuario_id || '')) ids.add(r.usuario_id);
      if (r.tabla_afectada === 'perfiles' && RE_UUID.test(String(r.registro_id || ''))) ids.add(String(r.registro_id));
    }
    const pendientes = [...ids].filter(id => !nombresAud.has(id));
    if (pendientes.length) {
      const { data } = await db.from('perfiles').select('id, nombre, email').in('id', pendientes.slice(0, 100));
      (data || []).forEach(p => nombresAud.set(p.id, { nombre: p.nombre, email: p.email }));
      pendientes.forEach(id => { if (!nombresAud.has(id)) nombresAud.set(id, null); });
    }
  }

  function detallesHtml(d) {
    if (!d) return '<span class="muted">—</span>';
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return esc(d); } }
    if (typeof d !== 'object') return esc(d);
    const claves = Object.keys(d);
    if (!claves.length) return '<span class="muted">—</span>';
    return `<dl class="aud-det">${claves.map(k => `<dt>${esc(k.replace(/_/g, ' '))}</dt><dd>${esc(typeof d[k] === 'object' ? JSON.stringify(d[k]) : d[k])}</dd>`).join('')}</dl>`;
  }

  function renderAuditoria() {
    $('#aud-cargando').hidden = true;
    $('#aud-vacio').hidden = registrosAud.length > 0;
    $('#aud-tabla-wrap').hidden = registrosAud.length === 0;
    $('#aud-pie').hidden = registrosAud.length >= totalAud;
    $('#aud-resumen').textContent = totalAud ? `Mostrando ${registrosAud.length} de ${totalAud} registros.` : '';
    $('#aud-tbody').innerHTML = registrosAud.map(r => {
      const n = nombresAud.get(r.usuario_id);
      return `<tr>
        <td>${esc(formatearFecha(r.created_at))}</td>
        <td>${n ? `<strong>${esc(n.nombre)}</strong><small>${esc(n.email)}</small>` : `<small>${esc(r.usuario_id || 'Sistema')}</small>`}</td>
        <td><code>${esc(r.accion)}</code></td>
        <td>${esc(r.tabla_afectada)}${r.registro_id ? `<small>${esc(r.registro_id)}</small>` : ''}</td>
        <td>${detallesHtml(r.detalles)}</td>
      </tr>`;
    }).join('');
  }

  async function cargarAuditoria({ mas = false } = {}) {
    if (!esAdmin()) return;
    $('#aud-mensaje').hidden = true;
    const turno = ++turnoAud;
    if (!mas) {
      const desde = $('#aud-desde').value;
      const hasta = $('#aud-hasta').value;
      if (desde && hasta && hasta < desde) {
        $('#aud-mensaje').textContent = 'La fecha "Hasta" no puede ser anterior a "Desde".';
        $('#aud-mensaje').hidden = false;
        return;
      }
      filtrosAud = {
        tabla: $('#aud-tabla').value,
        accion: $('#aud-accion').value.trim(),
        desde: desde ? new Date(`${desde}T00:00:00`).toISOString() : '',
        hasta: hasta ? new Date(`${hasta}T23:59:59.999`).toISOString() : ''
      };
      registrosAud = [];
      $('#aud-cargando').hidden = false;
      $('#aud-vacio').hidden = true;
      $('#aud-tabla-wrap').hidden = true;
      $('#aud-pie').hidden = true;
    }

    const desdeFila = mas ? registrosAud.length : 0;
    let q = db.from('auditoria').select('*', { count: 'exact' }).order('created_at', { ascending: false });
    if (filtrosAud.tabla) q = q.eq('tabla_afectada', filtrosAud.tabla);
    if (filtrosAud.accion) q = q.ilike('accion', '%' + filtrosAud.accion + '%');
    if (filtrosAud.desde) q = q.gte('created_at', filtrosAud.desde);
    if (filtrosAud.hasta) q = q.lte('created_at', filtrosAud.hasta);

    const { data, count, error } = await q.range(desdeFila, desdeFila + POR_PAGINA - 1);
    if (turno !== turnoAud) return;
    if (error) {
      $('#aud-cargando').hidden = true;
      $('#aud-mensaje').textContent = 'No se pudo cargar la auditoría: ' + error.message;
      $('#aud-mensaje').hidden = false;
      return;
    }
    await resolverNombresAud(data || []);
    registrosAud = mas ? registrosAud.concat(data || []) : (data || []);
    totalAud = count ?? registrosAud.length;
    renderAuditoria();
  }

  $('#form-auditoria').addEventListener('submit', e => { e.preventDefault(); cargarAuditoria(); });
  $('#btn-limpiar-auditoria').addEventListener('click', () => { $('#form-auditoria').reset(); cargarAuditoria(); });
  $('#btn-recargar-auditoria').addEventListener('click', () => cargarAuditoria());
  $('#btn-mas-auditoria').addEventListener('click', () => cargarAuditoria({ mas: true }));

  // Hooks de sesión
  App.hooksLogin.push(async () => {
    if (!esAdmin()) return;
    await refrescarContadorSolicitudes();
    clearInterval(temporizadorSol);
    temporizadorSol = setInterval(() => { if (!document.hidden && esAdmin()) refrescarContadorSolicitudes(); }, 60000);
  });

  App.hooksLogout.push(() => {
    clearInterval(temporizadorSol);
    temporizadorSol = null;
    solicitudes = [];
    usuariosRoles = [];
    rolesPendientes.clear();
    equiposInf = [];
    filasInf = [];
    ultimoInforme = null;
    registrosAud = [];
    nombresAud.clear();
    pintarBadgesSolicitudes(0);
    cerrarDialogo(dlgSol);
  });
})();