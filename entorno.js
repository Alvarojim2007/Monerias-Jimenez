'use strict';
/**
 * Entorno de pruebas unitarias del CICT.
 *
 * Carga el código REAL de js/*.js (sin modificarlo) dentro de un contexto aislado
 * de Node (módulo `vm`) con un DOM simulado y sin conexión a Supabase. Así las
 * pruebas se ejecutan sin navegador y sin base de datos.
 *
 * Los módulos del proyecto están envueltos en funciones autoejecutables (IIFE), por
 * lo que sus funciones internas no son accesibles desde fuera. Para poder probarlas,
 * este entorno añade, solo en memoria y justo antes del cierre de la IIFE, una línea
 * que publica las funciones indicadas. El archivo del disco no se toca.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.resolve(__dirname, '..');
const DIR_JS = ['js', 'src', '.']
  .map(d => path.join(RAIZ, d))
  .find(d => fs.existsSync(path.join(d, 'config.js')));
if (!DIR_JS) throw new Error('No se encuentra config.js (se esperaba en js/, src/ o la raíz del proyecto).');

/** Elemento DOM simulado: guarda value/innerHTML/textContent/hidden y acepta cualquier método. */
function crearElemento() {
  const props = {
    value: '', innerHTML: '', textContent: '', hidden: false, disabled: false, checked: false,
    className: '', title: '', dataset: {}, style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }
  };
  return new Proxy(props, {
    get(t, p) {
      if (p in t) return t[p];
      if (typeof p === 'symbol' || p === 'then') return undefined;
      return () => crearElemento();
    },
    set(t, p, v) { t[p] = v; return true; }
  });
}

/** Date controlable: `new Date()` y `Date.now()` devuelven la hora fijada por la prueba. */
function crearFechaFalsa() {
  const Real = Date;
  class FechaFalsa extends Real {
    constructor(...a) { if (a.length === 0) super(FechaFalsa._ahora); else super(...a); }
    static now() { return FechaFalsa._ahora; }
  }
  FechaFalsa._ahora = Real.now();
  return FechaFalsa;
}

function crearEntorno(modulos = []) {
  const registro = new Map();
  const el = sel => { if (!registro.has(sel)) registro.set(sel, crearElemento()); return registro.get(sel); };
  const FechaFalsa = crearFechaFalsa();
  const sinTemporizadores = (f, ms) => { const t = setTimeout(f, ms); t.unref?.(); return t; };

  const documento = {
    querySelector: el,
    querySelectorAll: () => [],
    getElementById: id => el('#' + id),
    createElement: () => crearElemento(),
    addEventListener() {},
    body: crearElemento()
  };
  const sandbox = {
    console, Date: FechaFalsa, document: documento,
    location: { hash: '' }, history: { replaceState() {} },
    setTimeout: sinTemporizadores, clearTimeout, setInterval: () => 0, clearInterval() {},
    CSS: { escape: s => String(s) }, confirm: () => true, Blob, URL
  };
  sandbox.window = sandbox;
  sandbox.window.scrollTo = () => {};
  sandbox.window.addEventListener = () => {};
  sandbox.window.matchMedia = () => ({ addEventListener() {} });
  sandbox.window.supabase = {
    createClient: () => ({
      from() { throw new Error('Base de datos no disponible en pruebas unitarias'); },
      rpc() { throw new Error('Base de datos no disponible en pruebas unitarias'); },
      channel() { throw new Error('Realtime no disponible en pruebas unitarias'); },
      removeChannel() {},
      auth: {}
    })
  };
  const ctx = vm.createContext(sandbox);
  const publicado = {};

  function cargar(archivo, exponer) {
    let codigo = fs.readFileSync(path.join(DIR_JS, archivo), 'utf8');
    if (exponer) {
      const fin = codigo.lastIndexOf('})();');
      if (fin === -1) throw new Error(`${archivo}: no tiene el formato IIFE esperado`);
      codigo = codigo.slice(0, fin)
        + `\n;globalThis.__publicado[${JSON.stringify(archivo)}] = (${exponer});\n`
        + codigo.slice(fin);
    }
    vm.runInContext(codigo, ctx, { filename: archivo });
  }

  sandbox.__publicado = publicado;
  cargar('config.js');
  cargar('core.js');
  for (const [archivo, exponer] of modulos) cargar(archivo, exponer);

  return {
    /** Evalúa una expresión dentro del contexto de la aplicación (p. ej. 'App'). */
    evaluar: expr => vm.runInContext(expr, ctx),
    App: vm.runInContext('App', ctx),
    /** Elemento simulado asociado a un selector CSS (p. ej. '#inc-equipo'). */
    el,
    /** Funciones publicadas por un módulo IIFE. */
    publicado: archivo => publicado[archivo],
    /** Fija la hora "actual" que ven `new Date()` y `Date.now()` dentro de la aplicación. */
    fijarAhora: valor => { FechaFalsa._ahora = new Date(valor).getTime(); }
  };
}

module.exports = { crearEntorno };
