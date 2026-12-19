# Pruebas unitarias del CICT

Pruebas automáticas (6 baterías, 64 casos) sobre el código real de `js/`. No necesitan navegador, ni Supabase, ni instalar paquetes.

## Requisitos
- Node.js 18 o superior (`node --version`). Descarga: https://nodejs.org

## Cómo ejecutarlas
Desde la raíz del repositorio (donde está `package.json`):

    npm test

o, sin npm:

    node --test

## Estructura
| Archivo | Batería | Responsable |
|---|---|---|
| `P01_control_acceso_roles.test.js` | Control de acceso por rol (RBAC) | Alvaro |
| `P02_validacion_registro.test.js` | Validación del formulario de registro | Alvaro |
| `P03_plazo_modificar_cancelar_reserva.test.js` | Plazo de 2 h para modificar/cancelar reservas | Adri |
| `P04_clasificacion_reservas.test.js` | Reservas activas/historial y formato de fecha | Adri |
| `P05_aviso_incidencias_equipo.test.js` | Avisos al reportar una avería | Ismael |
| `P06_contador_notificaciones.test.js` | Contador de notificaciones sin leer | Ismael |
| `entorno.js` | Carga el código real en un contexto aislado con DOM simulado | — |

Estructura esperada del repositorio: `js/` (config.js, core.js, auth.js, catalogo.js, reservas.js, incidencias.js, notificaciones.js, admin.js...) y `tests/` en la raíz, junto a `package.json`.
