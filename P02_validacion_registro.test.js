'use strict';
/**
 * P02 · Validación del formulario de registro          Responsable: Alvaro (identidad y roles)
 * Objeto probado: REGLAS (js/auth.js) — reglas de validación de los campos de la solicitud de registro (HU-01)
 */
const { describe, test, before } = require('node:test');
const assert = require('node:assert/strict');
const { crearEntorno } = require('./entorno');

describe('P02 · Validación del formulario de registro', () => {
  let REGLAS;
  before(() => {
    const e = crearEntorno([['auth.js', '{ REGLAS }']]);
    REGLAS = e.publicado('auth.js').REGLAS;
  });

  /** Datos válidos de partida; cada prueba modifica solo el campo que comprueba. */
  const datos = (cambios = {}) => ({
    nombre: 'Ana Pérez', email: 'ana@uco.es', nif: '12345678Z', vinculacion: 'UCO',
    organizacion: 'Dpto. Informática', pass: 'clave-segura-1', pass2: 'clave-segura-1', rgpd: true,
    ...cambios
  });
  const error = (id, cambios) => REGLAS[id](datos(cambios));

  test('P02-01 [nominal] Un formulario con todos los datos correctos no genera ningún error', () => {
    const d = datos();
    for (const id of Object.keys(REGLAS)) assert.equal(REGLAS[id](d), '', `El campo ${id} debería ser válido`);
  });

  test('P02-02 [límite] Nombre: 3 caracteres es válido y 2 no', () => {
    assert.equal(error('reg-nombre', { nombre: 'Ana' }), '');
    assert.match(error('reg-nombre', { nombre: 'Al' }), /mínimo 3 caracteres/);
    assert.match(error('reg-nombre', { nombre: '' }), /nombre completo/);
  });

  test('P02-03 [nominal/excepción] Correo electrónico: formato válido e inválidos típicos', () => {
    assert.equal(error('reg-email', { email: 'a@b.es' }), '');
    for (const malo of ['', 'sin-arroba', 'a@b', 'a@b.c', 'a b@c.es', '@uco.es', 'ana@.es']) {
      assert.match(error('reg-email', { email: malo }), /correo electrónico válido/, `"${malo}" debería rechazarse`);
    }
  });

  test('P02-04 [límite] NIF/ID: 5 y 20 caracteres válidos; 4 y 21 inválidos', () => {
    assert.equal(error('reg-nif', { nif: '12345' }), '');
    assert.equal(error('reg-nif', { nif: 'A'.repeat(20) }), '');
    assert.match(error('reg-nif', { nif: '1234' }), /NIF\/ID válido/);
    assert.match(error('reg-nif', { nif: 'A'.repeat(21) }), /NIF\/ID válido/);
  });

  test('P02-05 [excepción] NIF/ID: se rechazan símbolos peligrosos o que empiezan/terminan en separador', () => {
    for (const malo of ['<script>', "12345'; --", '-1234567', '1234567-', '12 345 <b>']) {
      assert.match(error('reg-nif', { nif: malo }), /NIF\/ID válido/, `"${malo}" debería rechazarse`);
    }
  });

  test('P02-06 [límite] Contraseña: 8 y 72 caracteres válidas; 7 y 73 inválidas', () => {
    assert.equal(error('reg-pass', { pass: 'a'.repeat(8) }), '');
    assert.equal(error('reg-pass', { pass: 'a'.repeat(72) }), '');
    assert.match(error('reg-pass', { pass: 'a'.repeat(7) }), /al menos 8 caracteres/);
    assert.match(error('reg-pass', { pass: 'a'.repeat(73) }), /no puede superar los 72/);
  });

  test('P02-07 [excepción] Confirmación de contraseña: vacía o distinta se rechaza', () => {
    assert.match(error('reg-pass2', { pass2: '' }), /Confirma tu contraseña/);
    assert.match(error('reg-pass2', { pass2: 'otra-clave-123' }), /no coinciden/);
    assert.equal(error('reg-pass2', { pass: 'abcdefgh', pass2: 'abcdefgh' }), '');
  });

  test('P02-08 [excepción] Vinculación: solo se admiten UCO y EXTERNO', () => {
    assert.equal(error('reg-vinc', { vinculacion: 'UCO' }), '');
    assert.equal(error('reg-vinc', { vinculacion: 'EXTERNO' }), '');
    for (const malo of ['', 'uco', 'ADMIN', undefined]) {
      assert.match(error('reg-vinc', { vinculacion: malo }), /tipo de vinculación/);
    }
  });

  test('P02-09 [límite] Organización: 2 caracteres válido, 1 inválido', () => {
    assert.equal(error('reg-org', { organizacion: 'AB' }), '');
    assert.match(error('reg-org', { organizacion: 'A' }), /organización/);
  });

  test('P02-10 [excepción] RGPD: sin aceptar la política de privacidad no se puede solicitar el registro', () => {
    assert.equal(error('reg-rgpd', { rgpd: true }), '');
    assert.match(error('reg-rgpd', { rgpd: false }), /política de privacidad/);
  });
});
