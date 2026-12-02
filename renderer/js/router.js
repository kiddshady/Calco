/* ═══════════════════════════════════════════════════════════════════════════
   PYRITE — router (heredado de Onyx)
   Una app de escritorio no tiene URLs: tiene un nombre de vista y, a lo sumo,
   un parámetro. Su trabajo real, el que se olvida y produce fugas, es el CICLO
   DE VIDA: antes de montar una vista nueva hay que soltar los suscriptores,
   timers y observers de la anterior.

   Una vista es una función SINCRÓNICA (param, host) que escribe en `host`. No
   puede esperar datos: el relevo ya calcó lo viejo y lo nuevo tiene que estar
   entero debajo cuando el calco empieza a disolverse. Los datos se cargan
   antes (al arrancar, o después de guardar) y la vista pinta desde memoria.
   ═══════════════════════════════════════════════════════════════════════════ */

import { relevar } from './pyrite.js';

const routes = new Map();
const listeners = new Set();

/** Trabajo de limpieza que dejó la vista actual. Se vacía al navegar. */
let cleanups = [];
let current = { name: null, param: null };
let host = null;

/**
 * Declara las vistas.
 *   Router.define({
 *     inicio: { view: vistaInicio, titulo: 'Inicio' },
 *     item:   { view: vistaItem, nav: 'inicio' },   // nav = qué ítem del riel queda hundido
 *   }, document.getElementById('view'));
 */
export function define(map, hostEl) {
  host = hostEl || host || document.getElementById('view');
  for (const [name, def] of Object.entries(map)) {
    routes.set(name, typeof def === 'function' ? { view: def } : def);
  }
}

/**
 * Registra limpieza para la vista que se está montando ahora:
 *   Router.onLeave(() => clearInterval(id));
 */
export function onLeave(fn) {
  if (typeof fn === 'function') cleanups.push(fn);
}

function release() {
  const pending = cleanups;
  cleanups = [];
  for (const fn of pending) {
    // Una limpieza que explota no puede impedir las demás ni bloquear la navegación.
    try { fn(); } catch (err) { console.error('[Router] falló una limpieza:', err); }
  }
}

/** Navega. Repetir la vista+parámetro actual no hace nada. */
export function go(name, param = null) {
  const route = routes.get(name);
  if (!route) {
    console.warn(`[Router] no existe la vista "${name}"`);
    return false;
  }
  if (name === current.name && param === current.param) return false;

  release();
  const from = { ...current };
  current = { name, param };

  // El riel marca el grupo, no la vista: el detalle de un ítem sigue marcando su sección.
  const navKey = route.nav || name;
  for (const b of document.querySelectorAll('.py-nav')) {
    if (b.dataset.view === navKey) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }

  // La vista que se va se disuelve en trama encima de la nueva (relevar, en pyrite.js).
  relevar(host, () => route.view(param, host));
  listeners.forEach((fn) => fn({ ...current }, from));
  return true;
}

/** Vuelve a pintar la vista actual después de un cambio de datos, sin perder el scroll.
 *  Lo que no cambió queda idéntico bajo el calco: solo se ve cambiar lo que cambió. */
export function refresh() {
  const route = routes.get(current.name);
  if (!route) return;
  release();
  relevar(host, () => route.view(current.param, host), { mantener: true });
}

/** Se avisa después de cada navegación: (a, desde) => {} */
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const Router = {
  define, go, refresh, onLeave, onChange,
  get current() { return { ...current }; },
  get name() { return current.name; },
  get param() { return current.param; },
  has: (name) => routes.has(name),
  route: (name) => routes.get(name),
};

export default Router;
