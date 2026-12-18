const Catalogo = {
  equipos: [],
  equiposIndexados: [],
  equipoSeleccionadoId: null,
  debounceTimer: null,
  cargarEquipos: async () => {},
  abrirFichaEquipo: async () => {}
};

(function moduloCatalogo() {
  const PILOTO = {
    disponible: ['ok', 'Disponible'],
    ocupado: ['warn', 'Ocupado'],
    bloqueado_mantenimiento: ['err', 'Bloqueado / Mantenimiento']
  };

  registrarVista('view-catalogo', { publica: true, onEnter: cargarEquipos });
  registrarVista('view-ficha-equipo', { publica: true, onEnter: renderFichaEquipo });

  App.hooksLogin.push(async () => {
    await cargarEquipos();
    suscribirTabla('equipos_catalogo', 'equipos', () => cargarEquipos());
  });

  App.hooksLogout.push(() => {
    Catalogo.equipos = [];
    Catalogo.equiposIndexados = [];
    Catalogo.equipoSeleccionadoId = null;
    if (App.vistaActual === 'view-catalogo' || App.vistaActual === 'view-ficha-equipo') {
      cargarEquipos();
    }
  });

  App.hooksCambioSimulacion.push(() => {
    if (App.vistaActual === 'view-ficha-equipo') renderFichaEquipo();
  });

  const normalizarTexto = txt => String(txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function actualizarOpcionesLaboratorios(equipos) {
    const sel = $('#filtro-laboratorio');
    if (!sel) return;
    const valorPrevio = sel.value;
    const labsUnicos = Array.from(new Set(equipos.map(e => (e.laboratorio || '').trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));

    sel.innerHTML = '<option value="">Todos los laboratorios</option>' +
      labsUnicos.map(lab => `<option value="${esc(lab)}">${esc(lab)}</option>`).join('');
    if (valorPrevio && labsUnicos.includes(valorPrevio)) sel.value = valorPrevio;
  }

  function hayFiltrosActivos() {
    return Boolean(
      $('#filtro-equipos').value.trim() ||
      $('#filtro-laboratorio').value ||
      $('#filtro-estado').value ||
      $('#filtro-acceso').value ||
      $('#filtro-tecnica').value.trim()
    );
  }

  function limpiarFiltrosCatalogo() {
    clearTimeout(Catalogo.debounceTimer);
    $('#filtro-equipos').value = '';
    $('#filtro-laboratorio').value = '';
    $('#filtro-estado').value = '';
    $('#filtro-acceso').value = '';
    $('#filtro-tecnica').value = '';
    renderEquipos();
  }

  async function cargarEquipos() {
    const esAnonimo = !App.user;
    let query = db
      .from('equipos')
      .select('id,codigo,nombre,laboratorio,especificaciones,ubicacion_fisica,estado,acceso_publico,hora_apertura,hora_cierre')
      .order('codigo', { ascending: true });

    if (esAnonimo) query = query.eq('acceso_publico', true);

    const { data, error } = await query;
    if (error) return manejarError(error, 'No se pudo cargar el catálogo');

    const listaBase = esAnonimo ? (data || []).filter(eq => eq.acceso_publico === true) : (data || []);
    Catalogo.equipos = listaBase;
    Catalogo.equiposIndexados = listaBase.map(eq => ({
      eq,
      busquedaGeneral: normalizarTexto(`${eq.codigo} ${eq.nombre} ${eq.especificaciones || ''}`),
      especificacionesNorm: normalizarTexto(eq.especificaciones || '')
    }));

    actualizarOpcionesLaboratorios(listaBase);
    renderEquipos();
    if (typeof Disponibilidad !== 'undefined') Disponibilidad.rellenarSelect();
    if (App.vistaActual === 'view-ficha-equipo') renderFichaEquipo();
    if (App.vistaActual === 'view-disponibilidad-equipo' && typeof Disponibilidad !== 'undefined') {
      Disponibilidad.recargar();
    }
  }
  Catalogo.cargarEquipos = cargarEquipos;

  function renderEquipos() {
    $('#aviso-catalogo-restringido').hidden = Boolean(App.user);

    const textoLibre = normalizarTexto($('#filtro-equipos').value.trim());
    const lab = $('#filtro-laboratorio').value;
    const estado = $('#filtro-estado').value;
    const acceso = $('#filtro-acceso').value;
    const palabrasTecnicas = normalizarTexto($('#filtro-tecnica').value.trim()).split(/[\s,;]+/).filter(Boolean);

    const filtrados = Catalogo.equiposIndexados
      .filter(({ eq, busquedaGeneral, especificacionesNorm }) => {
        if (textoLibre && !busquedaGeneral.includes(textoLibre)) return false;
        if (lab && (eq.laboratorio || '').trim() !== lab) return false;
        if (estado && eq.estado !== estado) return false;
        if (acceso === 'publico' && !eq.acceso_publico) return false;
        if (acceso === 'restringido' && eq.acceso_publico) return false;
        if (palabrasTecnicas.length && !palabrasTecnicas.every(kw => especificacionesNorm.includes(kw))) return false;
        return true;
      })
      .map(item => item.eq);

    $('#catalogo-contador').textContent = `Mostrando ${filtrados.length} de ${Catalogo.equipos.length} equipos`;
    $('#btn-limpiar-filtros').disabled = !hayFiltrosActivos();

    const grid = $('#lista-equipos');
    if (!filtrados.length) {
      const conFiltros = hayFiltrosActivos();
      grid.innerHTML = `<div class="vacio">
        <p>${conFiltros ? 'No hay equipos coincidentes con los filtros seleccionados.' : 'No hay equipos disponibles para mostrar.'}</p>
        ${conFiltros ? '<button type="button" class="btn mini sec" data-reset-filtros>Restablecer filtros</button>' : ''}
      </div>`;
      return;
    }

    grid.innerHTML = filtrados.map(e => {
      const [clase, txt] = PILOTO[e.estado] || ['', e.estado];
      const etiquetaAcceso = e.acceso_publico
        ? '<span class="tag-acceso">Público</span>'
        : '<span class="tag-acceso restringido">Restringido</span>';
      return `<article class="equipo-card" data-equipo-id="${esc(e.id)}">
        <div>
          <div class="equipo-card-top">
            <span class="equipo-codigo">${esc(e.codigo)}</span>
            <span class="piloto ${clase}">${esc(txt)}</span>
          </div>
          <h2 class="equipo-titulo">${esc(e.nombre)}</h2>
          <p class="equipo-lab">Laboratorio: <strong>${esc(e.laboratorio)}</strong></p>
          ${e.especificaciones ? `<p class="equipo-espec" title="${esc(e.especificaciones)}">${esc(e.especificaciones)}</p>` : ''}
        </div>
        <div class="equipo-card-footer">
          ${etiquetaAcceso}
          <div class="equipo-card-acciones">
            <button type="button" class="btn mini sec" data-ver-ficha="${esc(e.id)}">Ver Ficha Técnica</button>
            <button type="button" class="btn mini" data-ver-disponibilidad="${esc(e.id)}">Disponibilidad</button>
          </div>
        </div>
      </article>`;
    }).join('');
  }

  async function abrirFichaEquipo(equipoId) {
    Catalogo.equipoSeleccionadoId = equipoId;
    if (!Catalogo.equipos.length) await cargarEquipos();
    navigateTo('view-ficha-equipo');
  }
  Catalogo.abrirFichaEquipo = abrirFichaEquipo;

  function renderFichaEquipo() {
    const cont = $('#ficha-equipo-contenido');
    const equipo = Catalogo.equipos.find(e => e.id === Catalogo.equipoSeleccionadoId);

    if (!equipo) {
      cont.innerHTML = `
        <div class="vacio">No se ha encontrado la ficha técnica del equipo solicitado o requiere iniciar sesión para visualizarlo.</div>
        <div class="acciones"><button type="button" class="btn sec" data-volver-catalogo>Volver al catálogo</button></div>`;
      return;
    }

    const [clase, txtEstado] = PILOTO[equipo.estado] || ['', equipo.estado];
    const nivelAcceso = equipo.acceso_publico ? 'Público' : 'Restringido (solo usuarios autenticados)';
    const apertura = String(equipo.hora_apertura || '08:00').slice(0, 5);
    const cierre = String(equipo.hora_cierre || '20:00').slice(0, 5);
    const especificaciones = equipo.especificaciones?.trim() || 'Sin especificaciones técnicas adicionales.';
    const puedeReportar = Boolean(App.user && App.perfil?.estado_cuenta === 'aprobada');

    cont.innerHTML = `
      <div class="ficha-header">
        <div>
          <span class="equipo-codigo">${esc(equipo.codigo)}</span>
          <h1 class="mt-sm">${esc(equipo.nombre)}</h1>
          <p class="muted sin-margen">Ficha técnica detallada · CICT</p>
        </div>
        <span class="piloto ${clase}">${esc(txtEstado)}</span>
      </div>
      <dl class="ficha-grid">
        <div class="ficha-dato"><dt>Código</dt><dd>${esc(equipo.codigo)}</dd></div>
        <div class="ficha-dato"><dt>Nombre</dt><dd>${esc(equipo.nombre)}</dd></div>
        <div class="ficha-dato"><dt>Laboratorio</dt><dd>${esc(equipo.laboratorio)}</dd></div>
        <div class="ficha-dato"><dt>Ubicación física</dt><dd>${esc(equipo.ubicacion_fisica)}</dd></div>
        <div class="ficha-dato"><dt>Estado operativo</dt><dd><span class="piloto ${clase}">${esc(txtEstado)}</span></dd></div>
        <div class="ficha-dato"><dt>Nivel de acceso</dt><dd>${esc(nivelAcceso)}</dd></div>
        <div class="ficha-dato"><dt>Horario operativo</dt><dd>${esc(apertura)} – ${esc(cierre)}</dd></div>
        <div class="ficha-dato ancho"><dt>Especificaciones técnicas</dt><dd>${esc(especificaciones)}</dd></div>
      </dl>
      <div class="acciones">
        <button type="button" class="btn sec" data-volver-catalogo>Volver al catálogo</button>
        <button type="button" class="btn" data-ver-disponibilidad="${esc(equipo.id)}">Ver Disponibilidad / Horarios</button>
        ${puedeReportar ? `<button type="button" class="btn sec" data-reportar-averia="${esc(equipo.id)}">⚠ Reportar Avería</button>` : ''}
      </div>
    `;
  }

  function programarDebounce() {
    clearTimeout(Catalogo.debounceTimer);
    Catalogo.debounceTimer = setTimeout(renderEquipos, 250);
  }

  $('#filtro-equipos').addEventListener('input', programarDebounce);
  $('#filtro-tecnica').addEventListener('input', programarDebounce);
  $('#filtro-laboratorio').addEventListener('change', renderEquipos);
  $('#filtro-estado').addEventListener('change', renderEquipos);
  $('#filtro-acceso').addEventListener('change', renderEquipos);
  $('#btn-limpiar-filtros').addEventListener('click', limpiarFiltrosCatalogo);

  $('#lista-equipos').addEventListener('click', e => {
    if (e.target.closest('[data-reset-filtros]')) return limpiarFiltrosCatalogo();
    const btnDisp = e.target.closest('[data-ver-disponibilidad]');
    if (btnDisp && typeof Disponibilidad !== 'undefined') return Disponibilidad.abrir(btnDisp.dataset.verDisponibilidad);
    const btnFicha = e.target.closest('[data-ver-ficha]');
    if (btnFicha) abrirFichaEquipo(btnFicha.dataset.verFicha);
  });

  $('#ficha-equipo-contenido').addEventListener('click', e => {
    if (e.target.closest('[data-volver-catalogo]')) return navigateTo('view-catalogo');
    const btnDisp = e.target.closest('[data-ver-disponibilidad]');
    if (btnDisp && typeof Disponibilidad !== 'undefined') return Disponibilidad.abrir(btnDisp.dataset.verDisponibilidad);
  });
})();