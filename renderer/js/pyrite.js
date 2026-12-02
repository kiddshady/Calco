/* ═══════════════════════════════════════════════════════════════════════════
   PYRITE — el framework, del lado del renderer
   Tramas, íconos, cursores, capas flotantes, controles y relevos.

   Tres ideas sostienen todo el archivo:

   · Todo dibujo es una grilla de texto que se vuelve SVG. No hay un solo PNG
     ni un glifo de fuente usado como ícono: el master es el código.
   · Nada se transparenta a medias. Lo que aparece o se va lo hace disolviéndose
     en trama (una máscara de puntos que se densifica por cuadros), así cada
     píxel en pantalla es siempre un color entero de la paleta.
   · Las medidas son píxeles lógicos. La escala entera la pone main.cjs con el
     zoom de la ventana; acá solo importa para los cursores, que no hacen zoom.
   ═══════════════════════════════════════════════════════════════════════════ */

import MARCA from './marca.js';

const raiz = document.documentElement;
const arranque = new URLSearchParams(location.search);

export const RANURAS = ['n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'a0', 'a1', 'a2', 'a3', 'a4',
  'r1', 'r2', 'r3', 'e1', 'e2', 'e3', 'i1', 'i2', 'i3'];

// Cada ranura de la paleta es un <color> registrado: el cambio de paleta se funde por cuadros.
for (const r of RANURAS) CSS.registerProperty({ name: `--${r}`, syntax: '<color>', inherits: true, initialValue: '#000' });
const FUNDIDO = 320;
raiz.style.transition = RANURAS.map(r => `--${r} ${FUNDIDO}ms steps(5, end)`).join(',');

/** Color actual de una ranura, en hex (una propiedad registrada se computa como rgb()). */
export function color(ranura) {
  const c = getComputedStyle(raiz).getPropertyValue(`--${ranura}`).trim();
  const m = c.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  return m ? '#' + m.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('') : c;
}

export const h = (tag, clase, texto) => {
  const el = document.createElement(tag);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
};
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ── De grilla a SVG ─────────────────────────────────────────────────────── */

// Tramos horizontales de los píxeles que cumplen `prueba`: [x, y, ancho].
function tramos(filas, prueba) {
  const out = [];
  filas.forEach((fila, y) => {
    let x0 = -1;
    for (let x = 0; x <= fila.length; x++) {
      const si = x < fila.length && prueba(fila[x]);
      if (si && x0 < 0) x0 = x;
      if (!si && x0 >= 0) { out.push([x0, y, x - x0]); x0 = -1; }
    }
  });
  return out;
}
const rects = (ts, attr = '') => ts.map(([x, y, w]) => `<rect x='${x}' y='${y}' width='${w}' height='1'${attr}/>`).join('');
const svg = (w, alto, cuerpo, attr = '') =>
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${alto}' shape-rendering='crispEdges'${attr}>${cuerpo}</svg>`;
const url = texto => `url("data:image/svg+xml,${encodeURIComponent(texto)}")`;
const mascara = filas => url(svg(filas[0].length, filas.length, rects(tramos(filas, c => c === '#')), ` width='${filas[0].length}' height='${filas.length}'`));

const hoja = document.head.appendChild(document.createElement('style'));
const regla = texto => hoja.sheet.insertRule(texto, hoja.sheet.cssRules.length);

/* ── Trama ordenada (Bayer 4×4): 17 densidades y dos degradés ────────────── */

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const trama = (w, alto, umbral) => Array.from({ length: alto }, (_, y) =>
  Array.from({ length: w }, (_, x) => (BAYER[(y % 4) * 4 + (x % 4)] < umbral(x, y) ? '#' : '.')).join(''));

for (let n = 0; n <= 16; n++) raiz.style.setProperty(`--py-d${n}`, mascara(trama(4, 4, () => n)));
raiz.style.setProperty('--py-fade-y', mascara(trama(4, 4, (x, y) => 16 * (1 - (y + 0.5) / 4))));
raiz.style.setProperty('--py-fade-x', mascara(trama(64, 4, x => 16 * ((x + 0.5) / 64))));

/* ── Íconos ──────────────────────────────────────────────────────────────────
   Dos familias. Los de 7 píxeles (la altura de la mayúscula) son de un color y
   se tiñen con currentColor: <i class="py-ico" data-i="check">. Los de 16 son
   de varios tonos, cada letra una ranura: <span class="py-pix" data-ico="disquete">.
   Los del dominio de tu app se suman con Icons.add7 / Icons.add16 al arrancar;
   no edites esta lista, así traerte un Pyrite nuevo no pisa tu trabajo. */

const SIETE = {
  check: ['.......', '......#', '.....##', '#...##.', '##.##..', '.###...', '..#....'],
  x: ['.......', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '.......'],
  plus: ['.......', '...#...', '...#...', '.#####.', '...#...', '...#...', '.......'],
  chev: ['.......', '.......', '.#...#.', '..#.#..', '...#...', '.......', '.......'],
  search: ['.###...', '#...#..', '#...#..', '#...#..', '.###...', '....##.', '.....##'],
  info: ['...#...', '.......', '..##...', '...#...', '...#...', '...#...', '..###..'],
  trash: ['..###..', '#######', '.#...#.', '.#.#.#.', '.#.#.#.', '.#...#.', '.#####.'],
  winMin: ['.......', '.......', '.......', '.......', '.......', '.#####.', '.......'],
  winMax: ['.......', '.#####.', '.#####.', '.#...#.', '.#...#.', '.#####.', '.......'],
  winRestore: ['..#####', '..#...#', '#####.#', '#####.#', '#...###', '#...#..', '#####..'],
};
const DIECISEIS = {
  marca: MARCA,
  disquete: {
    tinta: { o: 'n0', B: 'n5', s: 'n7', n: 'n3', A: 'a2', g: 'a0' },
    filas: ['................', '.ooooooooooooo..', '.oBBsssssssBBoo.', '.oBBsssssnsBBBo.', '.oBBsssssnsBBBo.',
      '.oBBsssssssBBBo.', '.oBBBBBBBBBBBBo.', '.oBBBBBBBBBBBBo.', '.oBAAAAAAAAAABo.', '.oBAAAAAAAAAABo.',
      '.oBAggggggggABo.', '.oBAAAAAAAAAABo.', '.oBAggggggggABo.', '.oBAAAAAAAAAABo.', '.oooooooooooooo.', '................'],
  },
  matraz: {
    tinta: { o: 'n0', w: 'n4', h: 'n7', e: 'a2', E: 'a4' },
    filas: ['................', '.....oooooo.....', '.....owwwwo.....', '......ohwo......', '......ohwo......',
      '......ohwo......', '.....ohwwwo.....', '.....ohwwwo.....', '....ohwwwwwo....', '....oeeeeeeo....',
      '...oeeeEeeeeo...', '...oeeeeeeeeo...', '..oeeEeeeeeeeo..', '..oeeeeeeeeeeo..', '..oooooooooooo..', '................'],
  },
  carpeta: {
    tinta: { o: 'n0', y: 'n7', Y: 'n6', d: 'n5' },
    filas: ['................', '................', '..ooooo.........', '.oyyyyyo........', '.oyyyyyyoooooo..',
      '.oyyyyyyyyyyyyo.', '.oYYYYYYYYYYYYo.', '.oYYYYYYYYYYYYo.', '.oYYYYYYYYYYYYo.', '.oYYYYYYYYYYYYo.',
      '.oYYYYYYYYYYYYo.', '.oYYYYYYYYYYYYo.', '.oddddddddddddo.', '..oooooooooooo..', '................', '................'],
  },
  lista: {
    tinta: { o: 'n0', y: 'n7', A: 'a1', g: 'n4', d: 'n5' },
    filas: ['................', '..oooooooooooo..', '..oyyyyyyyyyyo..', '..oyAyyggggyyo..', '..oyyyyyyyyyyo..',
      '..oyAyyggggyyo..', '..oyyyyyyyyyyo..', '..oyAyyggggyyo..', '..oyyyyyyyyyyo..', '..oyAyyggggyyo..',
      '..oyyyyyyyyyyo..', '..oyAyyggggyyo..', '..oyyyyyyyyyyo..', '..oddddddddddo..', '..oooooooooooo..', '................'],
  },
  piezas: {
    tinta: { o: 'n0', T: 'a4', L: 'a2', R: 'a1', y: 'n7', Y: 'n6', d: 'n5' },
    filas: ['................', '.ooooooo.ooooooo', '.oTTTTTo.oyyyyyo', '.oLLLLLo.oYYYYYo', '.oLLLLLo.oYYYYYo',
      '.oLLLLLo.oYYYYYo', '.oRRRRRo.odddddo', '.ooooooo.ooooooo', '................', '.ooooooo.ooooooo',
      '.oyyyyyo.oyyyyyo', '.oYYYYYo.oYYYYYo', '.oYYYYYo.oYYYYYo', '.oYYYYYo.oYYYYYo', '.odddddo.odddddo', '.ooooooo.ooooooo'],
  },
  ajustes: {
    tinta: { o: 'n0', n: 'n5', f: 'a1', A: 'a3' },
    filas: ['................', '................', '....ooo.........', '.ooooAoooooooo..', '.offoAonnnnnno..',
      '.ooooAoooooooo..', '....ooo.........', '................', '................', '.........ooo....',
      '.oooooooooAooo..', '.offfffffoAono..', '.oooooooooAooo..', '.........ooo....', '................', '................'],
  },
};

function registrar7(nombre, filas) {
  SIETE[nombre] = filas;
  raiz.style.setProperty(`--py-i-${nombre}`, mascara(filas));
  regla(`.py-ico[data-i="${nombre}"]{mask-image:var(--py-i-${nombre})}`);
}
for (const [nombre, filas] of Object.entries(SIETE)) registrar7(nombre, filas);
regla('.py-pix .b1,.py-pix .b2{fill:var(--n8);visibility:hidden}');
regla('.py-pix .b1{animation:py-b1 4.2s step-end infinite}');
regla('.py-pix .b2{animation:py-b2 4.2s step-end infinite}');
regla('@keyframes py-b1{0%{visibility:visible}9%{visibility:hidden}}');
regla('@keyframes py-b2{0%{visibility:hidden}3%{visibility:visible}6%{visibility:hidden}}');

function pintar16(el) {
  const def = DIECISEIS[el.dataset.ico];
  if (!def) return;
  let cuerpo = '';
  for (const [letra, ranura] of Object.entries(def.tinta)) cuerpo += rects(tramos(def.filas, c => c === letra), ` class='${ranura}'`);
  for (const [x, y, clase] of def.destello || []) cuerpo += `<rect x='${x}' y='${y}' width='1' height='1' class='${clase}'/>`;
  el.innerHTML = svg(16, 16, cuerpo, " width='16' height='16'");
}

export const Icons = {
  /** Suma un ícono de 7×7 de un color: siete cadenas de '#' y '.'. */
  add7: registrar7,
  /** Suma un ícono de 16×16 de varios tonos: { tinta: { letra: ranura }, filas: [16 cadenas] }. */
  add16(nombre, def) { DIECISEIS[nombre] = def; },
  ico(nombre) { const i = h('i', 'py-ico'); i.dataset.i = nombre; return i; },
  html7: nombre => `<i class="py-ico" data-i="${nombre}"></i>`,
  html16: nombre => `<span class="py-pix" data-ico="${nombre}"></span>`,
  nombres: () => ({ siete: Object.keys(SIETE), dieciseis: Object.keys(DIECISEIS) }),
};

/* ── Escala y cursores ───────────────────────────────────────────────────────
   El cursor no hace zoom con la página, así que se dibuja a la escala real:
   cada píxel de la grilla mide z/s unidades de cursor (z = píxeles reales por
   lógico, s = escala de Windows del monitor). */

let Z = Number(arranque.get('z')) || Math.round(devicePixelRatio) || 1;
let S = Number(arranque.get('s')) || 1;
export const escala = () => Z;

const FLECHA = ['o.......', 'oo......', 'owo.....', 'owwo....', 'owwwo...', 'owwwwo..', 'owwwwwo.', 'owwwwwwo', 'owwwwooo', 'owowwo..', 'oo.owwo.', 'o..owwo.', '....oo..'];
const CURSORES = {
  cur: { punta: [0, 0], filas: FLECHA },
  'cur-mano': { punta: [0, 0], relleno: 'a3', filas: FLECHA },
  'cur-texto': { punta: [3, 6], filas: ['ooo.ooo', 'owwowwo', 'ooowooo', '..owo..', '..owo..', '..owo..', '..owo..', '..owo..', '..owo..', '..owo..', 'ooowooo', 'owwowwo', 'ooo.ooo'] },
};
function cursores() {
  const k = Z / S;
  for (const [nombre, c] of Object.entries(CURSORES)) {
    const w = c.filas[0].length, alto = c.filas.length;
    const cuerpo = rects(tramos(c.filas, t => t === 'o'), ` fill='${color('n0')}'`)
      + rects(tramos(c.filas, t => t === 'w'), ` fill='${color(c.relleno || 'n8')}'`);
    raiz.style.setProperty(`--py-${nombre}`,
      `${url(svg(w, alto, cuerpo, ` width='${w * k}' height='${alto * k}'`))} ${Math.round(c.punta[0] * k)} ${Math.round(c.punta[1] * k)}, auto`);
  }
}
/** main.cjs avisa cuando cambia la escala (ajuste del usuario o cambio de monitor). */
export function reescalar({ z, s }) {
  Z = z || Z;
  S = s || S;
  cursores();
}

/* ── Paleta y movimiento ─────────────────────────────────────────────────── */

/** Cambia de paleta con un fundido por cuadros. Devuelve una promesa que resuelve al terminar. */
export function paleta(nombre) {
  if (raiz.dataset.pal === nombre) return Promise.resolve();
  // Mientras la paleta entera se funde, los componentes no persiguen cada cuadro por su cuenta.
  raiz.dataset.retinte = '';
  raiz.dataset.pal = nombre;
  return new Promise(ok => setTimeout(() => { delete raiz.dataset.retinte; cursores(); ok(); }, FUNDIDO + 40));
}
export const paletaActual = () => raiz.dataset.pal;
/** 'cuadros' (a saltos de un píxel) o 'suave' (interpolado). */
export function movimiento(modo) { raiz.dataset.mov = modo === 'suave' ? 'suave' : 'cuadros'; }
export const movimientoActual = () => raiz.dataset.mov || 'cuadros';

/* ── Salidas y relevos ───────────────────────────────────────────────────── */

const capa = () => document.getElementById('py-capa');

/** Nada se desmonta sin terminar su salida: se disuelve y recién ahí sale del DOM. */
export function salir(el, fin) {
  let hecho = false;
  const quitar = () => { if (hecho) return; hecho = true; el.remove(); if (fin) fin(); };
  el.classList.add('sale');
  el.addEventListener('animationend', e => { if (e.target === el) quitar(); });
  setTimeout(quitar, 400);   // con la ventana oculta las animaciones no corren y nunca avisarían
}

/**
 * Reemplaza el contenido de `host` sin corte: lo viejo pasa a un calco opaco encima, que se
 * disuelve en trama y deja ver lo nuevo, ya entero y quieto debajo. Como todo es de colores
 * planos, lo que NO cambió queda idéntico bajo el calco y no se nota: solo se ve cambiar lo
 * que cambió. Sirve igual para navegar que para repintar una vista después de guardar.
 *
 *   relevar(host, () => { host.innerHTML = …; });
 *   relevar(host, pintar, { mantener: true });   // devuelve el scroll: es la misma vista
 */
export function relevar(host, pintar, { mantener = false } = {}) {
  const rollos = [...host.querySelectorAll('.py-roll__in')].map(e => e.scrollTop);
  const padre = host.parentElement;
  // Si ya hay un calco yéndose, lo que hay en el host es un estado que nadie llegó a ver:
  // no se vuelve a calcar, lo nuevo va directo debajo del calco que ya está.
  const yaHay = padre && [...padre.children].some(e => e.classList.contains('py-calco') && e.__de === host);
  if (padre && host.childNodes.length && !yaHay) {
    const calco = h('div', `${host.className} py-calco py-float`);
    calco.__de = host;
    calco.inert = true;
    calco.style.cssText = `left:${host.offsetLeft}px;top:${host.offsetTop}px;width:${host.offsetWidth}px;height:${host.offsetHeight}px`;
    calco.append(...host.childNodes);
    padre.appendChild(calco);
    calco.querySelectorAll('.py-roll__in').forEach((e, i) => { e.scrollTop = rollos[i] || 0; });
    for (const e of calco.querySelectorAll('[id]')) e.removeAttribute('id');
    salir(calco);
  } else {
    host.replaceChildren();
  }
  pintar();
  iniciar(host);
  if (mantener) host.querySelectorAll('.py-roll__in').forEach((e, i) => { e.scrollTop = rollos[i] || 0; });
}

/* ── Capas flotantes: pista, aviso y modal ───────────────────────────────── */

const caja = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };

let pista = null, pistaDe = null, pistaT = 0;
function quitarPista() {
  clearTimeout(pistaT);
  if (pista) { salir(pista); pista = null; }
}
document.addEventListener('pointerover', e => {
  const el = e.target.closest ? e.target.closest('[data-pista]') : null;
  if (el === pistaDe) return;
  quitarPista();
  pistaDe = el;
  if (!el) return;
  pistaT = setTimeout(() => {
    if (!el.isConnected) return;
    pista = h('div', 'py-tip py-sk py-c1 py-shadow py-float', el.dataset.pista);
    capa().appendChild(pista);
    const c = caja(el), p = caja(pista), arriba = el.dataset.pistaLado === 'arriba';
    pista.style.left = `${Math.max(2, Math.min(Math.round(c.x + c.w / 2 - p.w / 2), Math.floor(raiz.clientWidth - p.w - 4)))}px`;
    pista.style.top = `${arriba ? Math.round(c.y - p.h) - 3 : Math.round(c.y + c.h) + 3}px`;
  }, 350);
});
document.addEventListener('pointerdown', quitarPista);
document.addEventListener('scroll', quitarPista, true);

let aviso = null, avisoT = 0;
/** Aviso breve abajo a la derecha. `tipo`: 'ok' (por defecto) o 'error'. */
export function avisar(texto, tipo = 'ok') {
  clearTimeout(avisoT);
  if (aviso) salir(aviso);
  const el = aviso = h('div', `py-toast py-sk py-shadow py-float ${tipo === 'error' ? 'error' : ''}`);
  el.setAttribute('role', 'status');
  el.append(Icons.ico(tipo === 'error' ? 'x' : 'check'), h('span', '', texto));
  capa().appendChild(el);
  avisoT = setTimeout(() => { if (aviso === el) aviso = null; salir(el); }, 2600);
}

/**
 * Modal. `cuerpo` puede ser un texto o un elemento (un formulario armado con h()).
 * Cada acción: { texto, clase?, porDefecto?, al? }. Si `al` devuelve false, el modal no se cierra
 * (sirve para validar). Escape y el velo cierran sin ejecutar nada; `alCerrar` corre siempre.
 * Devuelve la función que lo cierra.
 */
export function modal({ titulo, cuerpo, acciones = [], ancho = 190, alCerrar }) {
  const antes = document.activeElement;
  const velo = h('div', 'py-veil');
  const win = h('section', 'py-win py-sk py-c3 py-shadow py-modal py-float');
  win.setAttribute('role', 'dialog');
  win.setAttribute('aria-modal', 'true');
  win.style.width = `${ancho}px`;
  const dentro = h('div', 'py-win__body'), pie = h('div', 'py-modal__pie');
  if (typeof cuerpo === 'string') dentro.append(h('p', 'py-copy', cuerpo));
  else if (cuerpo) dentro.append(cuerpo);
  dentro.append(pie);
  win.append(h('h2', 'py-win__bar', titulo), dentro);

  let abierto = true;
  const cerrar = () => {
    if (!abierto) return;
    abierto = false;
    document.removeEventListener('keydown', tecla, true);
    salir(velo);
    salir(win);
    if (antes && antes.isConnected && antes.focus) antes.focus();
    if (alCerrar) alCerrar();
  };
  const ejecutar = a => { if (!a.al || a.al() !== false) cerrar(); };
  const tecla = e => {
    if (e.key === 'Escape') { e.stopPropagation(); cerrar(); return; }
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'range') {
      const a = acciones.find(x => x.porDefecto);
      if (a) { e.preventDefault(); ejecutar(a); }
      return;
    }
    if (e.key !== 'Tab') return;
    // El foco no sale del modal: da la vuelta.
    const focos = [...win.querySelectorAll('button:not(:disabled), input, [tabindex="0"]')];
    const i = focos.indexOf(document.activeElement);
    e.preventDefault();
    focos[(i + (e.shiftKey ? -1 : 1) + focos.length) % focos.length]?.focus();
  };
  for (const a of acciones) {
    const b = h('button', `py-btn py-sk ${a.clase || ''}`, a.texto);
    b.addEventListener('click', () => ejecutar(a));
    pie.appendChild(b);
  }
  velo.addEventListener('pointerdown', cerrar);
  document.addEventListener('keydown', tecla, true);
  capa().append(velo, win);
  iniciar(win);
  const c = caja(win);
  win.style.left = `${Math.max(4, Math.floor((raiz.clientWidth - c.w) / 2))}px`;
  win.style.top = `${Math.max(4, Math.floor((raiz.clientHeight - c.h) * 0.4))}px`;
  (win.querySelector('.py-field input') || pie.lastElementChild)?.focus();
  return cerrar;
}

/** Pregunta de sí o no. Resuelve true solo si se eligió la acción afirmativa. */
export function confirmar({ titulo, texto, si = 'Aceptar', no = 'Cancelar', peligro = false }) {
  return new Promise(ok => {
    let dicho = false;
    modal({
      titulo, cuerpo: texto,
      acciones: [{ texto: no }, { texto: si, clase: peligro ? 'danger' : 'primary', porDefecto: true, al: () => { dicho = true; } }],
      alCerrar: () => ok(dicho),
    });
  });
}

/* ── Controles ───────────────────────────────────────────────────────────── */

function iniciarSelect(root) {
  if (root.__listo) return;
  root.__listo = true;
  const opciones = root.dataset.opciones.split('|');
  let menu = null;
  if (!root.dataset.valor) root.dataset.valor = opciones[0];
  const btn = h('button', 'py-btn py-sk'), rotulo = h('span', '', root.dataset.valor);
  btn.type = 'button';
  btn.append(rotulo, Icons.ico('chev'));
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  root.appendChild(btn);

  const cerrar = () => {
    if (!menu) return;
    const m = menu;
    menu = null;
    btn.setAttribute('aria-expanded', 'false');
    salir(m, () => { if (!menu) root.classList.remove('abierto'); });
  };
  const abrir = () => {
    menu = h('div', 'py-menu py-sk py-shadow py-float');
    menu.setAttribute('role', 'listbox');
    for (const op of opciones) {
      const it = h('div', 'py-menu__it', op);
      it.setAttribute('role', 'option');
      it.setAttribute('aria-selected', String(op === root.dataset.valor));
      if (op === root.dataset.valor) it.prepend(Icons.ico('check'));
      it.addEventListener('click', () => {
        root.dataset.valor = op;
        rotulo.textContent = op;
        cerrar();
        root.dispatchEvent(new CustomEvent('cambio', { detail: op, bubbles: true }));
      });
      menu.appendChild(it);
    }
    root.classList.add('abierto');
    root.appendChild(menu);
    btn.setAttribute('aria-expanded', 'true');
  };
  // El ancla alterna; el cierre por afuera ignora al ancla para no reabrir en el mismo gesto.
  btn.addEventListener('click', () => (menu ? cerrar() : abrir()));
  const afuera = e => {
    if (!root.isConnected) { document.removeEventListener('pointerdown', afuera); return; }
    if (menu && !root.contains(e.target)) cerrar();
  };
  document.addEventListener('pointerdown', afuera);
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && menu) { e.stopPropagation(); cerrar(); btn.focus(); } });
}

function iniciarRango(r) {
  const salida = r.dataset.salida ? document.getElementById(r.dataset.salida) : null;
  const pon = () => {
    r.style.setProperty('--v', `${Number(r.value) - Number(r.min || 0) + 3}px`);
    if (salida) salida.textContent = r.dataset.decimal ? (Number(r.value) / 10).toFixed(1).replace('.', ',') : r.value;
  };
  r.addEventListener('input', pon);
  pon();
}

function iniciarLista(lista) {
  lista.addEventListener('click', e => {
    const fila = e.target.closest('.py-list__row');
    if (!fila || fila.getAttribute('aria-selected') === 'true') return;
    for (const f of lista.querySelectorAll('.py-list__row[aria-selected="true"]')) f.setAttribute('aria-selected', 'false');
    fila.setAttribute('aria-selected', 'true');
    lista.dispatchEvent(new CustomEvent('eleccion', { detail: fila.dataset.id ?? null, bubbles: true }));
  });
}

function iniciarRollo(rollo) {
  const dentro = rollo.querySelector('.py-roll__in');
  const mirar = () => rollo.classList.toggle('cortado', dentro.scrollTop > 0);
  dentro.addEventListener('scroll', mirar, { passive: true });
  mirar();
}

/** Un segmentado: botones con aria-pressed dentro de un .py-seg. Emite «cambio» con el data-v elegido. */
function iniciarSeg(seg) {
  seg.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled || btn.getAttribute('aria-pressed') === 'true') return;
    for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn));
    seg.dispatchEvent(new CustomEvent('cambio', { detail: btn.dataset.v, bubbles: true }));
  });
}

/** Cablea los controles de un tramo de DOM recién pintado. relevar() y modal() ya la llaman. */
export function iniciar(base = document) {
  base.querySelectorAll('[data-ico]').forEach(pintar16);
  base.querySelectorAll('.py-select').forEach(iniciarSelect);
  base.querySelectorAll('.py-range').forEach(iniciarRango);
  base.querySelectorAll('.py-list').forEach(iniciarLista);
  base.querySelectorAll('.py-roll').forEach(iniciarRollo);
  base.querySelectorAll('.py-seg').forEach(iniciarSeg);
}

// El anillo de foco es del teclado: se enciende con Tab y se apaga con el mouse.
document.addEventListener('keydown', e => { if (e.key === 'Tab') raiz.dataset.teclado = ''; }, true);
document.addEventListener('pointerdown', () => { delete raiz.dataset.teclado; }, true);

/**
 * Auditoría de grilla: cuenta los elementos cuya caja no cae en píxeles reales enteros.
 * Un valor distinto de cero es algo que se va a ver borroso. La usa el humo (test/humo.cjs).
 */
export function auditar() {
  const malos = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('svg') || el.tagName === 'BR' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    const real = [r.left, r.top, r.width, r.height].map(v => v * devicePixelRatio);
    if (real.some(v => Math.abs(v - Math.round(v)) > 0.02)) {
      malos.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${real.map(v => +v.toFixed(2))}`);
    }
  }
  return { z: Z, dpr: devicePixelRatio, fuera: malos.length, muestra: malos.slice(0, 10) };
}

cursores();

const Pyrite = {
  RANURAS, color, h, esc, Icons, escala, reescalar, paleta, paletaActual, movimiento, movimientoActual,
  salir, relevar, avisar, modal, confirmar, iniciar, auditar,
};
window.Pyrite = Pyrite;   // a mano en las devtools y en el humo
export default Pyrite;
