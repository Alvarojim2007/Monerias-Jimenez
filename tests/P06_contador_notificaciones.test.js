'use strict';
/**
 * P06 · Contador de notificaciones sin leer en tiempo real     Responsable: Ismael (incidencias y notificaciones)
 * Función: alCambioNotificacion()  (js/notificaciones.js) — gestiona INSERT / UPDATE / DELETE recibidos por Realtime
 */
const { describe, test, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { crearEntorno } = require('./entorno');

describe('P06 · Contador de notificaciones sin leer', () => {
  let entorno, N, alCambio, contador, campana;

  before(() => {
    entorno = crearEntorno([['notificaciones.js', '{ N, alCambioNotificacion }']]);
    ({ N, alCambioNotificacion: alCambio } = entorno.publicado('notificaciones.js'));
    contador = entorno.el('#campana-contador');
    campana = entorno.el('#btn-campana');
  });

  beforeEach(() => {
    entorno.App.user = { id: 'u1' };
    entorno.App.vistaActual = 'view-inicio';
    Object.assign(N, { items: [], sinLeer: 0, filtro: 'todas', abierta: null, cargado: true });
    contador.textContent = '0';
    contador.hidden = true;
  });

  const notif = (id, leida = false) => ({ id, titulo: 'Aviso ' + id, mensaje: 'texto', leida, tipo: 'reserva_creada', created_at: '2026-12-01T10:00:00Z' });
  const insertar = n => alCambio({ eventType: 'INSERT', new: n });
  const actualizar = n => alCambio({ eventType: 'UPDATE', new: n });
  const borrar = n => alCambio({ eventType: 'DELETE', old: { id: n.id } });

  test('P06-01 [nominal] Una notificación nueva sin leer aumenta el contador y lo hace visible', () => {
    insertar(notif('a'));
    assert.equal(N.items.length, 1);
    assert.equal(N.sinLeer, 1);
    assert.equal(contador.textContent, '1');
    assert.equal(contador.hidden, false);
  });

  test('P06-02 [nominal] La notificación más reciente se coloca la primera', () => {
    insertar(notif('a'));
    insertar(notif('b'));
    assert.deepEqual(N.items.map(n => n.id), ['b', 'a']);
    assert.equal(N.sinLeer, 2);
  });

  test('P06-03 [límite] Una notificación que llega ya leída no incrementa el contador', () => {
    insertar(notif('a', true));
    assert.equal(N.items.length, 1);
    assert.equal(N.sinLeer, 0);
    assert.equal(contador.hidden, true);
  });

  test('P06-04 [excepción] Una notificación duplicada (mismo id) se ignora', () => {
    insertar(notif('a'));
    insertar(notif('a'));
    assert.equal(N.items.length, 1);
    assert.equal(N.sinLeer, 1);
  });

  test('P06-05 [límite] La lista no supera 100 elementos: al llegar la 101 se descarta la más antigua', () => {
    N.items = Array.from({ length: 100 }, (_, i) => notif('n' + i, true));
    insertar(notif('nueva'));
    assert.equal(N.items.length, 100);
    assert.equal(N.items[0].id, 'nueva');
    assert.ok(!N.items.some(n => n.id === 'n99'), 'la más antigua debe haberse eliminado');
  });

  test('P06-06 [límite] A partir de 100 avisos sin leer el contador muestra "99+"', () => {
    N.sinLeer = 99;
    insertar(notif('a'));
    assert.equal(N.sinLeer, 100);
    assert.equal(contador.textContent, '99+');
  });

  test('P06-07 [nominal] Marcar una notificación como leída reduce el contador', () => {
    insertar(notif('a'));
    actualizar(notif('a', true));
    assert.equal(N.sinLeer, 0);
    assert.equal(N.items[0].leida, true);
    assert.equal(contador.hidden, true);
  });

  test('P06-08 [nominal] Volver a marcar como no leída aumenta el contador', () => {
    N.items = [notif('a', true)];
    actualizar(notif('a', false));
    assert.equal(N.sinLeer, 1);
  });

  test('P06-09 [límite] El contador nunca baja de 0 aunque el estado local esté desincronizado', () => {
    N.items = [notif('a', false)];
    N.sinLeer = 0; // desincronizado a propósito
    actualizar(notif('a', true));
    assert.equal(N.sinLeer, 0);
  });

  test('P06-10 [nominal] Borrar una notificación sin leer reduce el contador; borrar una leída no lo cambia', () => {
    N.items = [notif('a', false), notif('b', true)];
    N.sinLeer = 1;
    borrar(notif('b'));
    assert.equal(N.sinLeer, 1);
    assert.deepEqual(N.items.map(n => n.id), ['a']);
    borrar(notif('a'));
    assert.equal(N.sinLeer, 0);
    assert.equal(N.items.length, 0);
  });

  test('P06-11 [nominal] La etiqueta accesible de la campana refleja el número de avisos sin leer', () => {
    const etiquetas = [];
    campana.setAttribute = (clave, valor) => { if (clave === 'aria-label') etiquetas.push(valor); };
    insertar(notif('a'));
    insertar(notif('b'));
    actualizar(notif('a', true));
    actualizar(notif('b', true));
    assert.deepEqual(etiquetas, [
      'Notificaciones, 1 sin leer',
      'Notificaciones, 2 sin leer',
      'Notificaciones, 1 sin leer',
      'Notificaciones, sin avisos nuevos'
    ]);
  });
});
