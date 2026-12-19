'use strict';
/**
 * P04 · Clasificación de reservas (próximas/activas vs. historial) y formato de fecha/hora   Responsable: Adri
 * Funciones: esProximaActiva(), fechaLocal(), horaLocal()  (js/reservas.js)
 */
const { describe, test, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { crearEntorno } = require('./entorno');

describe('P04 · Clasificación de reservas y formato de fecha/hora', () => {
  const AHORA = '2026-12-21T10:00:00.000Z';
  let entorno, esProximaActiva, fechaLocal, horaLocal;

  before(() => {
    entorno = crearEntorno([['reservas.js', '{ esProximaActiva, fechaLocal, horaLocal }']]);
    ({ esProximaActiva, fechaLocal, horaLocal } = entorno.publicado('reservas.js'));
  });
  beforeEach(() => entorno.fijarAhora(AHORA));

  const finEn = (ms, estado = 'confirmada') => ({ estado, fecha_fin: new Date(new Date(AHORA).getTime() + ms).toISOString() });

  test('P04-01 [nominal] Reserva confirmada que termina en el futuro es activa', () => {
    assert.equal(esProximaActiva(finEn(60 * 60 * 1000)), true);
  });

  test('P04-02 [nominal] Reserva sujeta a prioridad UCO que termina en el futuro también es activa', () => {
    assert.equal(esProximaActiva(finEn(60 * 60 * 1000, 'pendiente_prioridad')), true);
  });

  test('P04-03 [límite] Una reserva que termina exactamente ahora ya no es activa', () => {
    assert.equal(esProximaActiva(finEn(0)), false);
  });

  test('P04-04 [límite] Una reserva que termina 1 ms después de ahora sigue activa', () => {
    assert.equal(esProximaActiva(finEn(1)), true);
  });

  test('P04-05 [excepción] Reservas canceladas o desplazadas por la UCO nunca son activas aunque terminen en el futuro', () => {
    assert.equal(esProximaActiva(finEn(60 * 60 * 1000, 'cancelada')), false);
    assert.equal(esProximaActiva(finEn(60 * 60 * 1000, 'desplazada_uco')), false);
  });

  test('P04-06 [excepción] Una reserva confirmada ya terminada pasa al historial', () => {
    assert.equal(esProximaActiva(finEn(-60 * 60 * 1000)), false);
  });

  test('P04-07 [excepción] Estado desconocido o fecha inválida/ausente no es activa', () => {
    assert.equal(esProximaActiva(finEn(60 * 60 * 1000, 'inventado')), false);
    assert.equal(esProximaActiva({ estado: 'confirmada', fecha_fin: 'basura' }), false);
    assert.equal(esProximaActiva({ estado: 'confirmada', fecha_fin: undefined }), false);
  });

  test('P04-08 [límite] fechaLocal() rellena con ceros el mes y el día de un dígito', () => {
    assert.equal(fechaLocal(new Date(2026, 0, 5, 9, 5)), '2026-01-05');
  });

  test('P04-09 [límite] fechaLocal() y horaLocal() en el último minuto del año', () => {
    const d = new Date(2026, 11, 31, 23, 59);
    assert.equal(fechaLocal(d), '2026-12-31');
    assert.equal(horaLocal(d), '23:59');
  });

  test('P04-10 [límite] horaLocal() muestra la medianoche y los minutos con dos dígitos', () => {
    assert.equal(horaLocal(new Date(2026, 5, 1, 0, 0)), '00:00');
    assert.equal(horaLocal(new Date(2026, 5, 1, 9, 5)), '09:05');
  });
});
