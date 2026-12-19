'use strict';
/**
 * P03 · Plazo de 2 horas para modificar o cancelar una reserva (HU-10)   Responsable: Adri (catálogo y reservas)
 * Función: dentroDePlazo()  (js/reservas.js)
 */
const { describe, test, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { crearEntorno } = require('./entorno');

describe('P03 · Plazo de 2 horas para modificar o cancelar una reserva', () => {
  const AHORA = '2026-12-21T10:00:00.000Z';
  const HORA = 60 * 60 * 1000;
  let entorno, dentroDePlazo;

  before(() => {
    entorno = crearEntorno([['reservas.js', '{ dentroDePlazo }']]);
    dentroDePlazo = entorno.publicado('reservas.js').dentroDePlazo;
  });
  beforeEach(() => entorno.fijarAhora(AHORA));

  /** Reserva que empieza `ms` milisegundos después de AHORA. */
  const reservaEn = ms => ({ fecha_inicio: new Date(new Date(AHORA).getTime() + ms).toISOString() });

  test('P03-01 [nominal] Una reserva que empieza dentro de 3 horas se puede modificar/cancelar', () => {
    assert.equal(dentroDePlazo(reservaEn(3 * HORA)), true);
  });

  test('P03-02 [nominal] Una reserva de dentro de varios días se puede modificar/cancelar', () => {
    assert.equal(dentroDePlazo(reservaEn(72 * HORA)), true);
  });

  test('P03-03 [límite] Justo 2 horas antes del inicio todavía se permite', () => {
    assert.equal(dentroDePlazo(reservaEn(2 * HORA)), true);
  });

  test('P03-04 [límite] 1 segundo menos de 2 horas ya no se permite', () => {
    assert.equal(dentroDePlazo(reservaEn(2 * HORA - 1000)), false);
  });

  test('P03-05 [límite] 1 milisegundo menos de 2 horas ya no se permite', () => {
    assert.equal(dentroDePlazo(reservaEn(2 * HORA - 1)), false);
  });

  test('P03-06 [excepción] Una reserva que empieza dentro de 30 minutos no se puede modificar/cancelar', () => {
    assert.equal(dentroDePlazo(reservaEn(30 * 60 * 1000)), false);
  });

  test('P03-07 [excepción] Una reserva que ya ha empezado o ya pasó no se puede modificar/cancelar', () => {
    assert.equal(dentroDePlazo(reservaEn(0)), false);
    assert.equal(dentroDePlazo(reservaEn(-5 * HORA)), false);
  });

  test('P03-08 [excepción] Fechas inválidas o ausentes nunca dan permiso', () => {
    assert.equal(dentroDePlazo({ fecha_inicio: 'no-es-una-fecha' }), false);
    assert.equal(dentroDePlazo({ fecha_inicio: undefined }), false);
    assert.equal(dentroDePlazo({ fecha_inicio: null }), false);
  });

  test('P03-09 [nominal] El resultado depende de la hora actual: la misma reserva deja de ser modificable al avanzar el reloj', () => {
    const r = reservaEn(3 * HORA);
    assert.equal(dentroDePlazo(r), true);
    entorno.fijarAhora(new Date(new Date(AHORA).getTime() + 1.5 * HORA)); // ahora quedan 1,5 h
    assert.equal(dentroDePlazo(r), false);
  });
});
