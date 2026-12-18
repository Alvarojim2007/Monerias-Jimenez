const App = {
  session: null,
  user: null,
  perfilReal: null,
  simulacion: null, // { rol, vinculacion } solo para administradores reales
  vistaActual: null,
  vistas: {},
  hooksLogin: [],
  hooksLogout: [],
  hooksCambioSimulacion: [],
  canales: {},

  get perfil() {
    if (!this.perfilReal) return null;
    if (!this.simulacion) return this.perfilReal;
    return {
      ...this.perfilReal,
      rol: this.simulacion.rol,
      vinculacion: this.simulacion.vinculacion
    };
  },
  set perfil(v) {
    this.perfilReal = v;
  }
};

const $  = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const formatearFecha = iso => iso ? new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) : '';
const plural = (n, uno, varios) => n === 1 ? uno : varios;

function abrirDialogo(dlg) {
  if (!dlg) return;
  if (typeof dlg.showModal === 'function') {
    if (!dlg.open) dlg.showModal();
  } else {
    dlg.setAttribute('open', '');
  }
}

function cerrarDialogo(dlg) {
  if (!dlg) return;
  if (typeof dlg.close === 'function') {
    if (dlg.open) dlg.close();
  } else {
    dlg.removeAttribute('open');
  }
}

function manejarError(error, contexto = 'Error') {
  console.error(contexto, error);
  mostrarAlerta(`${contexto}: ${error?.message || error}`, 'error');
}

function mostrarAlerta(mensaje, tipo = 'info', ms = 4500) {
  const t = document.createElement('div');
  t.className = `toast toast-${tipo}`;
  t.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  t.textContent = mensaje;
  $('#toast-container').appendChild(t);
  setTimeout(() => t.remove(), ms);
}

function suscribirTabla(nombre, tabla, callback, filtro) {
  cancelarSuscripcion(nombre);
  const cfg = { event: '*', schema: 'public', table: tabla };
  if (filtro) cfg.filter = filtro;
  App.canales[nombre] = db.channel('rt-' + nombre).on('postgres_changes', cfg, callback).subscribe();
}

function cancelarSuscripcion(nombre) {
  if (App.canales[nombre]) {
    db.removeChannel(App.canales[nombre]);
    delete App.canales[nombre];
  }
}

function cancelarSuscripciones() {
  Object.keys(App.canales).forEach(cancelarSuscripcion);
}

function registrarVista(id, opciones = {}) {
  App.vistas[id] = opciones;
}

// --- Simulación de rol para administradores ---
const esAdminReal = () => App.perfilReal?.rol === 'administrador' && App.perfilReal?.estado_cuenta === 'aprobada';
const estaSimulando = () => esAdminReal() && Boolean(App.simulacion);

function renderControlesSimulacion() {
  const control = $('#sim-control');
  const select = $('#sim-rol-select');
  const barra = $('#barra-simulacion');
  const texto = $('#sim-texto');
  const mostrarControl = esAdminReal();

  if (control) control.hidden = !mostrarControl;
  if (!mostrarControl) {
    App.simulacion = null;
    if (barra) barra.hidden = true;
    document.body.classList.remove('simulando');
    return;
  }

  if (select) {
    select.value = App.simulacion ? `${App.simulacion.rol}|${App.simulacion.vinculacion}` : '';
  }

  if (App.simulacion) {
    const rolTxt = ETIQUETA_ROL[App.simulacion.rol] || App.simulacion.rol;
    const vincTxt = App.simulacion.vinculacion === 'UCO' ? 'UCO' : 'Externo';
    texto.innerHTML = `Modo simulación activo: viendo como <strong>${esc(rolTxt)} (${esc(vincTxt)})</strong> · <small>Nota: las reglas RLS del servidor siguen usando tu cuenta real.</small>`;
    barra.hidden = false;
    document.body.classList.add('simulando');
  } else {
    barra.hidden = true;
    document.body.classList.remove('simulando');
  }
}

function aplicarCambioSimulacion() {
  renderControlesSimulacion();
  actualizarNavbar();
  pintarUsuarioNavbar();
  renderInicio();
  App.hooksCambioSimulacion.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });

  if (App.vistaActual && !puedeAcceder(App.vistaActual)) {
    navigateTo('view-inicio');
  } else if (App.vistaActual) {
    const cfg = App.vistas[App.vistaActual];
    if (typeof cfg?.onEnter === 'function') cfg.onEnter();
  }
}

function simularRol(rol, vinculacion = 'UCO') {
  if (!esAdminReal()) return;
  if (!rol || !ROLES_OFICIALES.includes(rol)) return salirSimulacion();
  App.simulacion = { rol, vinculacion: vinculacion === 'EXTERNO' ? 'EXTERNO' : 'UCO' };
  mostrarAlerta(`Simulando vista de ${ETIQUETA_ROL[rol]} (${App.simulacion.vinculacion}).`, 'aviso', 3500);
  aplicarCambioSimulacion();
}

function salirSimulacion() {
  if (!App.simulacion) return;
  App.simulacion = null;
  mostrarAlerta('Has vuelto a tu vista real de Administrador.', 'exito', 3000);
  aplicarCambioSimulacion();
}

// --- RBAC y Navegación ---
function rolTienePermiso(viewId, rol = App.perfil?.rol) {
  if (!ROLES_OFICIALES.includes(rol)) return false;
  const permitidos = Object.prototype.hasOwnProperty.call(PERMISOS_POR_ROL, viewId) ? PERMISOS_POR_ROL[viewId] : null;
  return Array.isArray(permitidos) && permitidos.includes(rol);
}

const esVistaRestringida = viewId => (PERMISOS_POR_ROL[viewId]?.length ?? 0) < ROLES_OFICIALES.length;

function puedeAcceder(viewId) {
  const cfg = App.vistas[viewId] || {};
  if (!App.user) return !!cfg.publica;
  if (esAdminReal()) return true; // El admin real siempre puede acceder a cualquier vista
  if (cfg.requiereAprobada && App.perfil?.estado_cuenta !== 'aprobada') return false;
  if (!rolTienePermiso(viewId)) return viewId === 'view-inicio';
  return true;
}

let _verificacionRol = 0;
async function verificarRolEnServidor(viewId) {
  const turno = ++_verificacionRol;
  try {
    const { data, error } = await db.from('perfiles').select('rol, estado_cuenta').eq('id', App.user.id).single();
    if (error || !data || turno !== _verificacionRol || !App.user) return;
    if (data.rol !== App.perfilReal?.rol || data.estado_cuenta !== App.perfilReal?.estado_cuenta) {
      App.perfilReal = { ...App.perfilReal, rol: data.rol, estado_cuenta: data.estado_cuenta };
      if (!esAdminReal()) App.simulacion = null;
      renderControlesSimulacion();
      actualizarNavbar();
      pintarUsuarioNavbar();
      renderInicio();
    }
    if (App.vistaActual === viewId && !puedeAcceder(viewId)) {
      mostrarAlerta('Tu rol actual no permite acceder a esta sección.', 'error');
      navigateTo('view-inicio');
    }
  } catch (err) {
    console.warn('No se pudo revalidar el rol en el servidor:', err);
  }
}

function navigateTo(viewId) {
  viewId = typeof viewId === 'string' ? viewId : '';
  const el = document.getElementById(viewId);
  if (!el || !el.classList.contains('view')) {
    mostrarAlerta('Vista no encontrada: ' + viewId, 'error');
    return;
  }
  const cfg = App.vistas[viewId] || {};

  if (!cfg.publica && !App.user) {
    if (viewId !== 'view-login') return navigateTo('view-login');
  }
  if ((viewId === 'view-login' || viewId === 'view-registro') && App.user) {
    return navigateTo('view-inicio');
  }
  if (App.user && cfg.requiereAprobada && App.perfil?.estado_cuenta !== 'aprobada') {
    mostrarAlerta('Tu cuenta aún no está aprobada por un administrador.', 'aviso');
    return navigateTo('view-inicio');
  }
  if (App.user && !puedeAcceder(viewId)) {
    mostrarAlerta('No tienes permisos para acceder a esta sección.', 'error');
    if (location.hash.slice(1) === viewId) history.replaceState(null, '', '#' + (App.vistaActual || 'view-inicio'));
    return navigateTo(App.vistaActual && App.vistaActual !== viewId && puedeAcceder(App.vistaActual) ? App.vistaActual : 'view-inicio');
  }

  // Ejecutar onLeave de la vista saliente
  if (App.vistaActual && App.vistaActual !== viewId) {
    const cfgAnterior = App.vistas[App.vistaActual];
    if (typeof cfgAnterior?.onLeave === 'function') cfgAnterior.onLeave();
  }

  $$('.view').forEach(v => v.classList.toggle('activa', v === el));
  $$('#navbar [data-nav]').forEach(b => b.classList.toggle('activo', b.dataset.nav === viewId));
  App.vistaActual = viewId;
  if (location.hash.slice(1) !== viewId) location.hash = viewId;
  window.scrollTo(0, 0);

  if (typeof cfg.onEnter === 'function') cfg.onEnter();
  if (App.user && esVistaRestringida(viewId) && !estaSimulando()) verificarRolEnServidor(viewId);
}

function actualizarNavbar() {
  $$('#navbar [data-nav]').forEach(b => {
    // Al simular, el menú muestra los botones del rol simulado;
    // pero el admin real puede navegar a cualquier vista si lo necesita.
    let visible = App.user ? rolTienePermiso(b.dataset.nav) : !!App.vistas[b.dataset.nav]?.publica;
    if (b.hasAttribute('data-sesion') && !App.user) visible = false;
    if (b.hasAttribute('data-solo-anonimo')) visible = !App.user;
    b.hidden = !visible;
  });
  const btnLogout = $('#btn-logout');
  if (btnLogout) btnLogout.hidden = !App.user;
}

function pintarUsuarioNavbar() {
  const el = $('#nav-usuario');
  if (!el) return;
  const p = App.perfil;
  el.replaceChildren();
  el.title = '';
  if (!p) return;
  const rol = ETIQUETA_ROL[p.rol] || p.rol;
  const vinc = p.vinculacion === 'UCO' ? 'UCO' : 'Externo';
  const sufijo = estaSimulando() ? ' (Simulado)' : '';
  const nombre = document.createElement('strong');
  nombre.textContent = p.nombre;
  const detalle = document.createElement('span');
  detalle.textContent = `· ${rol} · ${vinc}${sufijo}`;
  el.append(nombre, ' ', detalle);
  el.title = `${p.nombre} · ${rol} · ${vinc}${sufijo}`;
}

async function cargarPerfil() {
  const { data, error } = await db.from('perfiles').select('*').eq('id', App.user.id).single();
  if (error) {
    manejarError(error, 'No se pudo cargar tu perfil');
    App.perfilReal = null;
    return;
  }
  App.perfilReal = data;
}

function vistaInicialAnonima() {
  const destino = location.hash.slice(1);
  if (destino && document.getElementById(destino) && puedeAcceder(destino)) return destino;
  return App.vistas[VISTA_INICIAL.anonimo]?.publica ? VISTA_INICIAL.anonimo : 'view-login';
}

function renderAccesosInicio() {
  const cont = $('#inicio-accesos');
  const panel = $('#inicio-accesos-panel');
  if (!cont || !panel) return;
  const items = App.user ? ACCESOS_INICIO.filter(a => puedeAcceder(a.vista) && App.vistas[a.vista]) : [];
  cont.innerHTML = items.map(a => `
    <div class="card">
      <h3>${esc(a.titulo)}</h3>
      <p class="muted">${esc(a.txt)}</p>
      <button type="button" class="btn mini" data-nav="${esc(a.vista)}">Ir a ${esc(a.titulo)}</button>
    </div>
  `).join('');
  panel.hidden = items.length === 0;
}

function renderInicio() {
  const p = App.perfil;
  if (!p) {
    $('#inicio-saludo').textContent = 'Bienvenido al CICT';
    $('#inicio-detalle').textContent = '';
    $('#inicio-aviso').textContent = '';
    renderAccesosInicio();
    return;
  }
  $('#inicio-saludo').textContent = `Hola, ${p.nombre}`;
  $('#inicio-detalle').textContent = `${ETIQUETA_ROL[p.rol] || p.rol} · ${p.organizacion} (${p.vinculacion})`;
  const av = $('#inicio-aviso');
  if (p.estado_cuenta === 'pendiente') {
    av.textContent = 'Tu cuenta está pendiente de aprobación. Podrás reservar equipos cuando un administrador la apruebe.';
  } else if (p.estado_cuenta === 'rechazada') {
    av.textContent = 'Tu solicitud de cuenta fue rechazada. Contacta con el CICT.';
  } else {
    av.textContent = 'Cuenta aprobada. Ya puedes consultar el catálogo y gestionar tus reservas.';
  }
  renderAccesosInicio();
}

async function aplicarSesion(session, opciones = {}) {
  const mismoUsuario = session?.user?.id && session.user.id === App.user?.id;
  App.session = session;
  App.user = session?.user ?? null;
  if (mismoUsuario) return;

  if (!App.user) {
    App.perfilReal = null;
    App.simulacion = null;
    cancelarSuscripciones();
    App.hooksLogout.forEach(f => { try { f(); } catch (e) { console.error(e); } });
    renderControlesSimulacion();
    actualizarNavbar();
    pintarUsuarioNavbar();
    renderInicio();
    navigateTo(opciones.inicial ? vistaInicialAnonima() : 'view-login');
    return;
  }

  await cargarPerfil();

  // Bloqueo inmediato de cuentas no aprobadas
  if (App.perfilReal && App.perfilReal.estado_cuenta !== 'aprobada') {
    const estado = App.perfilReal.estado_cuenta;
    await db.auth.signOut().catch(() => {});
    App.session = null;
    App.user = null;
    App.perfilReal = null;
    App.simulacion = null;
    renderControlesSimulacion();
    actualizarNavbar();
    pintarUsuarioNavbar();
    navigateTo('view-login');
    const msg = estado === 'pendiente'
      ? 'Tu solicitud de registro está pendiente de validación por un administrador.'
      : 'Tu solicitud de acceso ha sido rechazada.';
    const elMsg = $('#login-mensaje');
    if (elMsg) {
      elMsg.textContent = msg;
      elMsg.className = `mensaje-form ${estado === 'pendiente' ? 'aviso' : 'error'}`;
      elMsg.hidden = false;
    }
    return;
  }

  renderControlesSimulacion();
  actualizarNavbar();
  pintarUsuarioNavbar();
  renderInicio();

  for (const f of App.hooksLogin) {
    try { await f(); } catch (e) { console.error(e); }
  }

  const destino = location.hash.slice(1);
  navigateTo(destino && document.getElementById(destino) && puedeAcceder(destino) ? destino : VISTA_INICIAL.sesion);
}

registrarVista('view-inicio', { onEnter: renderInicio });

// Eventos globales de navegación, menú móvil, diálogos y simulación
function configurarEventosGlobales() {
  const nav = $('#navbar');
  const btn = $('#nav-toggle');
  const menu = $('#nav-menu');

  const fijarMenu = abierto => {
    if (!menu || !btn) return;
    menu.classList.toggle('abierto', abierto);
    btn.setAttribute('aria-expanded', String(abierto));
    btn.querySelector('.nav-toggle-txt').textContent = abierto ? 'Cerrar' : 'Menú';
  };

  if (btn && menu) {
    btn.addEventListener('click', () => fijarMenu(!menu.classList.contains('abierto')));
    menu.addEventListener('click', e => { if (e.target.closest('button')) fijarMenu(false); });
    document.addEventListener('click', e => { if (!nav.contains(e.target)) fijarMenu(false); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && menu.classList.contains('abierto')) {
        fijarMenu(false);
        btn.focus();
      }
    });
    window.matchMedia('(min-width:1024px)').addEventListener('change', e => { if (e.matches) fijarMenu(false); });
  }

  document.addEventListener('click', e => {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) navigateTo(navBtn.dataset.nav);

    const cerrarBtn = e.target.closest('[data-cerrar-dialogo]');
    if (cerrarBtn) cerrarDialogo(cerrarBtn.closest('dialog'));
  });

  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (id && id !== App.vistaActual && document.getElementById(id)) navigateTo(id);
  });

  // Controles de simulación
  $('#sim-rol-select')?.addEventListener('change', e => {
    const val = e.target.value;
    if (!val) return salirSimulacion();
    const [rol, vinc] = val.split('|');
    simularRol(rol, vinc);
  });
  $('#btn-salir-simulacion')?.addEventListener('click', salirSimulacion);
}

async function iniciarApp() {
  configurarEventosGlobales();
  if (!CONFIGURADO) $('#banner-config').hidden = false;
  const { data } = await db.auth.getSession();
  await aplicarSesion(data.session, { inicial: true });
  db.auth.onAuthStateChange((evento, session) => {
    if (evento === 'INITIAL_SESSION') return;
    setTimeout(() => aplicarSesion(session), 0);
  });
}

document.addEventListener('DOMContentLoaded', iniciarApp);