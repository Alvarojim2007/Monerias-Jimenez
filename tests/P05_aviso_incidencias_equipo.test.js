'use strict';
/**
 * P05 · Avisos al reportar una avería: equipo bloqueado e incidencias activas duplicadas (HU de incidencias)
 * Responsable: Ismael (incidencias y notificaciones)
 * Función: actualizarInfoEquipo()  (js/incidencias.js)
 */
const { describe, test, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { crearEntorno } = require('./entorno');

describe('P05 · Avisos al reportar una avería', () => {
  let entorno, mod, caja, selector;

  before(() => {
    entorno = crearEntorno([[
      'incidencias.js',
      '{ actualizarInfoEquipo, set equipos(v) { equipos = v; }, set activas(v) { activas = v; } }'
    ]]);
    mod = entorno.publicado('incidencias.js');
    caja = entorno.el('#inc-info-equipo');
    selector = entorno.el('#inc-equipo');
  });

  beforeEach(() => {
    mod.equipos = [
      { id: 'e1', codigo: 'EQ-001', nombre: 'Microscopio', estado: 'disponible' },
      { id: 'e2', codigo: 'EQ-002', nombre: 'Centrífuga', estado: 'bloqueado_mantenimiento' }
    ];
    mod.activas = [];
    selector.value = '';
    caja.innerHTML = 'residuo';
    caja.hidden = false;
  });

  const incidencia = (extra = {}) => ({
    id: 'i1', equipo_id: 'e1', descripcion: 'No enciende', estado: 'abierta', created_at: '2026-12-01T10:00:00Z', ...extra
  });

  test('P05-01 [límite] Sin equipo seleccionado, el aviso se oculta y se vacía', () => {
    selector.value = '';
    mod.actualizarInfoEquipo();
    assert.equal(caja.hidden, true);
    assert.equal(caja.innerHTML, '');
  });

  test('P05-02 [excepción] Un identificador de equipo inexistente oculta el aviso', () => {
    selector.value = 'no-existe';
    mod.actualizarInfoEquipo();
    assert.equal(caja.hidden, true);
  });

  test('P05-03 [nominal] Equipo operativo sin incidencias activas: no se muestra ningún aviso', () => {
    selector.value = 'e1';
    mod.actualizarInfoEquipo();
    assert.equal(caja.hidden, true);
    assert.equal(caja.innerHTML, '');
  });

  test('P05-04 [nominal] Equipo bloqueado por mantenimiento: se avisa de que no admite reservas', () => {
    selector.value = 'e2';
    mod.actualizarInfoEquipo();
    assert.equal(caja.hidden, false);
    assert.match(caja.innerHTML, /ya está bloqueado por mantenimiento/);
    assert.match(caja.innerHTML, /no admite reservas/);
  });

  test('P05-05 [límite] Con 1 incidencia activa el texto va en singular', () => {
    selector.value = 'e1';
    mod.activas = [incidencia()];
    mod.actualizarInfoEquipo();
    assert.match(caja.innerHTML, /Ya hay 1 incidencia activa para este equipo/);
  });

  test('P05-06 [límite] Con 2 incidencias activas el texto va en plural y se listan ambas', () => {
    selector.value = 'e1';
    mod.activas = [incidencia(), incidencia({ id: 'i2', descripcion: 'Pantalla rota' })];
    mod.actualizarInfoEquipo();
    assert.match(caja.innerHTML, /Ya hay 2 incidencias activas/);
    assert.equal((caja.innerHTML.match(/<li>/g) || []).length, 2);
  });

  test('P05-07 [nominal] Las incidencias de otros equipos no cuentan como duplicadas', () => {
    selector.value = 'e1';
    mod.activas = [incidencia({ equipo_id: 'e2' })];
    mod.actualizarInfoEquipo();
    assert.equal(caja.hidden, true);
  });

  test('P05-08 [límite] Una descripción de exactamente 110 caracteres no se recorta', () => {
    selector.value = 'e1';
    const texto = 'x'.repeat(110);
    mod.activas = [incidencia({ descripcion: texto })];
    mod.actualizarInfoEquipo();
    assert.ok(caja.innerHTML.includes(texto + ' '), 'debe aparecer completa');
    assert.ok(!caja.innerHTML.includes('…'), 'no debe llevar puntos suspensivos');
  });

  test('P05-09 [límite] Una descripción de 111 caracteres se recorta a 110 y añade "…"', () => {
    selector.value = 'e1';
    mod.activas = [incidencia({ descripcion: 'y'.repeat(111) })];
    mod.actualizarInfoEquipo();
    assert.ok(caja.innerHTML.includes('y'.repeat(110) + '…'));
    assert.ok(!caja.innerHTML.includes('y'.repeat(111)));
  });

  test('P05-10 [excepción] El texto de la descripción se escapa (no se puede inyectar HTML/JS)', () => {
    selector.value = 'e1';
    mod.activas = [incidencia({ descripcion: '<script>alert(1)</script><img src=x onerror=alert(2)>' })];
    mod.actualizarInfoEquipo();
    assert.ok(!caja.innerHTML.includes('<script>'));
    assert.ok(!caja.innerHTML.includes('<img'));
    assert.ok(caja.innerHTML.includes('&lt;script&gt;'));
  });

  test('P05-11 [nominal] El estado "en_proceso" se muestra legible ("en proceso")', () => {
    selector.value = 'e1';
    mod.activas = [incidencia({ estado: 'en_proceso' })];
    mod.actualizarInfoEquipo();
    assert.match(caja.innerHTML, /en proceso/);
    assert.ok(!caja.innerHTML.includes('en_proceso'));
  });

  test('P05-12 [nominal] Equipo bloqueado con incidencias: se muestran los dos avisos a la vez', () => {
    selector.value = 'e2';
    mod.activas = [incidencia({ equipo_id: 'e2' })];
    mod.actualizarInfoEquipo();
    assert.match(caja.innerHTML, /bloqueado por mantenimiento/);
    assert.match(caja.innerHTML, /Ya hay 1 incidencia activa/);
  });
});
