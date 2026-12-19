'use strict';
/**
 * P01 · Control de acceso por rol (RBAC)            Responsable: Alvaro (identidad y roles)
 * Funciones: rolTienePermiso() y puedeAcceder()  (js/core.js) con PERMISOS_POR_ROL (js/config.js)
 */
const { describe, test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { crearEntorno } = require('./entorno');

describe('P01 · Control de acceso por rol (RBAC)', () => {
  let App, puedeAcceder, rolTienePermiso;

  beforeEach(() => {
    // auth, catalogo, reservas e incidencias registran las vistas (públicas / requiereAprobada)
    const e = crearEntorno([['auth.js'], ['catalogo.js'], ['reservas.js'], ['incidencias.js'], ['admin.js']]);
    App = e.App;
    puedeAcceder = e.evaluar('puedeAcceder');
    rolTienePermiso = e.evaluar('rolTienePermiso');
  });

  const iniciarSesion = (rol, estado = 'aprobada') => {
    App.user = { id: 'u1' };
    App.perfilReal = { id: 'u1', rol, estado_cuenta: estado, vinculacion: 'UCO' };
    App.simulacion = null;
  };

  // ---- Casos nominales
  test('P01-01 [nominal] Un investigador aprobado accede a "Mis reservas"', () => {
    iniciarSesion('investigador');
    assert.equal(puedeAcceder('view-mis-reservas'), true);
  });

  test('P01-02 [nominal] Cada rol accede a su vista exclusiva', () => {
    iniciarSesion('tecnico');
    assert.equal(puedeAcceder('view-panel-tecnico'), true);
    iniciarSesion('responsable_economico');
    assert.equal(puedeAcceder('view-informes-economicos'), true);
    iniciarSesion('administrador');
    assert.equal(puedeAcceder('view-admin-auditoria'), true);
  });

  // ---- Casos de excepción (acceso denegado)
  test('P01-03 [excepción] Un investigador no accede a vistas de administración ni al panel técnico', () => {
    iniciarSesion('investigador');
    assert.equal(puedeAcceder('view-admin-roles'), false);
    assert.equal(puedeAcceder('view-admin-solicitudes'), false);
    assert.equal(puedeAcceder('view-panel-tecnico'), false);
  });

  test('P01-04 [excepción] Un técnico no accede a la gestión de solicitudes ni a informes económicos', () => {
    iniciarSesion('tecnico');
    assert.equal(puedeAcceder('view-admin-solicitudes'), false);
    assert.equal(puedeAcceder('view-informes-economicos'), false);
  });

  test('P01-05 [excepción] El responsable económico no accede al panel técnico', () => {
    iniciarSesion('responsable_economico');
    assert.equal(puedeAcceder('view-panel-tecnico'), false);
  });

  // ---- Casos límite
  test('P01-06 [límite] Un usuario anónimo solo accede a vistas públicas', () => {
    App.user = null;
    assert.equal(puedeAcceder('view-catalogo'), true);
    assert.equal(puedeAcceder('view-login'), true);
    assert.equal(puedeAcceder('view-mis-reservas'), false);
    assert.equal(puedeAcceder('view-inicio'), false);
  });

  test('P01-07 [límite] Una cuenta pendiente no accede a vistas que exigen cuenta aprobada', () => {
    iniciarSesion('investigador', 'pendiente');
    assert.equal(puedeAcceder('view-mis-reservas'), false);
    assert.equal(puedeAcceder('view-reportar-incidencia'), false);
  });

  test('P01-08 [límite] Una cuenta rechazada tampoco accede a "Mis reservas"', () => {
    iniciarSesion('investigador', 'rechazada');
    assert.equal(puedeAcceder('view-mis-reservas'), false);
  });

  test('P01-09 [excepción] Un rol inexistente no tiene permiso en ninguna vista', () => {
    assert.equal(rolTienePermiso('view-catalogo', 'hacker'), false);
    assert.equal(rolTienePermiso('view-catalogo', undefined), false);
    assert.equal(rolTienePermiso('view-catalogo', null), false);
  });

  test('P01-10 [excepción] Una vista inexistente o nombres de prototipo se deniegan (sin prototype pollution)', () => {
    assert.equal(rolTienePermiso('view-no-existe', 'administrador'), false);
    assert.equal(rolTienePermiso('constructor', 'administrador'), false);
    assert.equal(rolTienePermiso('__proto__', 'administrador'), false);
    assert.equal(rolTienePermiso('toString', 'administrador'), false);
  });

  test('P01-11 [límite] Un administrador real con cuenta pendiente NO se trata como administrador', () => {
    iniciarSesion('administrador', 'pendiente');
    assert.equal(puedeAcceder('view-admin-roles'), false);
  });

  test('P01-12 [límite] Modo simulación: el menú se restringe al rol simulado pero el admin real no pierde acceso', () => {
    iniciarSesion('administrador');
    App.simulacion = { rol: 'investigador', vinculacion: 'EXTERNO' };
    // El menú (rolTienePermiso usa el rol simulado) oculta las secciones de administración...
    assert.equal(rolTienePermiso('view-admin-roles'), false);
    // ...pero el administrador real puede seguir navegando a cualquier vista.
    assert.equal(puedeAcceder('view-admin-roles'), true);
  });
});
