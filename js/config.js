const SUPABASE_URL = 'https://mhwvhqlaokxtgxhaywxz.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_sfWWxXsO7bdVQFIyePrw0g_5XcjzKXp';

const CONFIGURADO = !SUPABASE_URL.includes('TU-PROYECTO') && !SUPABASE_ANON_KEY.includes('TU_ANON');
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const ROLES_OFICIALES = Object.freeze(['investigador', 'tecnico', 'administrador', 'responsable_economico']);

const ETIQUETA_ROL = Object.freeze({
  investigador: 'Investigador',
  tecnico: 'Técnico',
  administrador: 'Administrador',
  responsable_economico: 'Responsable económico'
});

const _roles = (...r) => Object.freeze(r);

// Única fuente de verdad para permisos por vista
const PERMISOS_POR_ROL = Object.freeze({
  'view-inicio':                _roles(...ROLES_OFICIALES),
  'view-login':                 _roles(...ROLES_OFICIALES),
  'view-registro':              _roles(...ROLES_OFICIALES),
  'view-mi-perfil':             _roles(...ROLES_OFICIALES),
  'view-catalogo':              _roles(...ROLES_OFICIALES),
  'view-ficha-equipo':          _roles(...ROLES_OFICIALES),
  'view-disponibilidad-equipo': _roles(...ROLES_OFICIALES),
  'view-mis-reservas':          _roles(...ROLES_OFICIALES),
  'view-reportar-incidencia':   _roles(...ROLES_OFICIALES),
  'view-notificaciones':        _roles(...ROLES_OFICIALES),
  'view-panel-tecnico':         _roles('tecnico', 'administrador'),
  'view-admin-solicitudes':     _roles('administrador'),
  'view-admin-roles':           _roles('administrador'),
  'view-admin-auditoria':       _roles('administrador'),
  'view-informes-economicos':   _roles('responsable_economico', 'administrador')
});

const VISTA_INICIAL = Object.freeze({
  anonimo: 'view-catalogo',
  sesion: 'view-inicio'
});

const ACCESOS_INICIO = Object.freeze([
  { vista: 'view-catalogo',            titulo: 'Catálogo de equipos',   txt: 'Consulta equipos, filtros y disponibilidad.' },
  { vista: 'view-mis-reservas',        titulo: 'Mis reservas',          txt: 'Consulta, modifica el horario o cancela tus reservas.' },
  { vista: 'view-reportar-incidencia', titulo: 'Reportar incidencia',   txt: 'Notifica una avería y consulta las incidencias activas.' },
  { vista: 'view-panel-tecnico',       titulo: 'Panel técnico',         txt: 'Gestiona partes, soluciones y estado de equipos.' },
  { vista: 'view-notificaciones',      titulo: 'Notificaciones',        txt: 'Revisa los avisos de tu cuenta y reservas.' },
  { vista: 'view-admin-solicitudes',   titulo: 'Solicitudes pendientes',txt: 'Aprueba o rechaza nuevas cuentas de usuarios.' },
  { vista: 'view-admin-roles',         titulo: 'Gestión de roles',      txt: 'Asigna roles y controla los permisos de acceso.' },
  { vista: 'view-informes-economicos', titulo: 'Informes económicos',   txt: 'Horas consumidas por equipo, usuario u organización.' },
  { vista: 'view-admin-auditoria',     titulo: 'Auditoría',             txt: 'Consulta el registro inalterable de acciones.' },
  { vista: 'view-mi-perfil',           titulo: 'Mi perfil / RGPD',      txt: 'Tus datos personales y descarga de tu copia.' }
]);