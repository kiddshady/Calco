/* ═══════════════════════════════════════════════════════════════════════════
   CALCO — la app
   Una foto de fondo, memes y textos encima, y un JPG o un PNG al final: una story
   de 1080×1920 de entrada, o el formato que se elija en el panel del fondo.

   El estado de la escena vive acá (`escena`), no en el DOM: la vista del editor
   se puede repintar entera (al volver de Ajustes, al cambiar la escala) y el
   lienzo se vuelve a dibujar desde la escena. El dibujo es de lienzo.js.
   ═══════════════════════════════════════════════════════════════════════════ */

import { esc, Icons, relevar, avisar, confirmar, iniciar, salir, paleta, paletaActual,
  movimiento, movimientoActual, reescalar, color } from './pyrite.js';
import Router from './router.js';
import { iniciarActualizaciones, vistaUpdate, accionUpdate, onUpdate } from './actualizar.js';
import * as Recorte from './recorte.js';
import * as Borrador from './borrador.js';
import { PISTA_TEXTO, W, H, MX, MY, U, FORMATOS, ORDEN_FORMATOS, ARCHIVOS, AJUSTES_FONDO, tamanoDe, fijarTamano, ESTILOS, ORDEN_ESTILOS, ESTILOS_TEXTO, ORDEN_TEXTO, FUENTES, COLORES,
  caja, capaEn, contiene, local, imantar, manijas, pintar, rectFondo, margenTexto, anchoMinTexto, cargarFuentes, tieneNegrita } from './lienzo.js';

const puente = window.pyrite;
const $ = id => document.getElementById(id);
const host = $('view');

const estado = {
  info: null,
  ajustes: null,
  escalas: { z: 2, s: 1, posibles: [2] },
  ultimo: null,   // la última imagen exportada
};

/** La escena: lo único que importa mientras se edita. */
const escena = { fondo: null, capas: [], formato: 'story' };
let sel = null;          // la capa elegida (null = el fondo)
let guias = [];          // las guías del imán, mientras se arrastra
let siguienteId = 1;

const titulo = s => s.charAt(0).toUpperCase() + s.slice(1);

/* ── Íconos de Calco ─────────────────────────────────────────────────────── */

Icons.add7('arriba', ['...#...', '..###..', '.#.#.#.', '...#...', '...#...', '...#...', '.......']);
Icons.add7('abajo', ['.......', '...#...', '...#...', '...#...', '.#.#.#.', '..###..', '...#...']);
Icons.add7('texto', ['#######', '#..#..#', '...#...', '...#...', '...#...', '...#...', '..###..']);
Icons.add7('pegar', ['..###..', '##...##', '#.###.#', '#.....#', '#.###.#', '#.....#', '#######']);
Icons.add7('celu', ['.#####.', '.#...#.', '.#...#.', '.#...#.', '.#...#.', '.##.##.', '.#####.']);
Icons.add7('copiar', ['####...', '#..#...', '#.#####', '###...#', '..#...#', '..#...#', '..#####']);
Icons.add7('bajar', ['...#...', '...#...', '.#.#.#.', '..###..', '#..#..#', '#.....#', '#######']);
Icons.add7('tijera', ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '##...##', '##...##']);
Icons.add7('varita', ['....#..', '...###.', '....#..', '...#...', '..#....', '.#.....', '#......']);
Icons.add7('goma', ['....##.', '...####', '..#.###', '.#...#.', '.#..#..', '..##...', '#######']);
Icons.add7('carpeta', ['.......', '###....', '#..####', '#.....#', '#.....#', '#.....#', '#######']);
Icons.add7('nueva', ['#####..', '#...##.', '#....##', '#.....#', '#.....#', '#.....#', '#######']);
Icons.add7('duplicar', ['.......', '####...', '#..####', '#..#..#', '####..#', '...#..#', '...####']);

/* ── Historial: deshacer y rehacer ───────────────────────────────────────── */

const atras = [], adelante = [];
// El tamaño viaja en la foto: las coordenadas de las capas solo tienen sentido con el suyo.
const foto = () => ({
  fondo: escena.fondo ? { ...escena.fondo } : null,
  capas: escena.capas.map(c => ({ ...c })),
  sel: sel ? escena.capas.indexOf(sel) : -1,
  formato: escena.formato, w: W, h: H,
});
let previo = foto();

/* Cada trazo de la goma deja una imagen entera en el historial, y la de una foto del celu pesa
   50 MB. Pasado el tope se olvidan los pasos más viejos, y las imágenes que ya no usa nadie se
   cierran a mano: viven en la placa y el recolector no las ve pesadas. */
const TOPE_HISTORIAL = 768 * 1024 * 1024;
function imagenes(fotos) {
  const s = new Set();
  for (const f of fotos) {
    if (f.fondo) s.add(f.fondo.bmp);
    for (const c of f.capas) { if (c.bmp) s.add(c.bmp); if (c.origen) s.add(c.origen.bmp); }
  }
  return s;
}
const pesan = imgs => [...imgs].reduce((n, b) => n + b.width * b.height * 4, 0);

/** Se llama DESPUÉS de cada cambio terminado (soltar el mouse, soltar un deslizador). */
function anotar() {
  terminarTrazo();   // un trazo a medias no puede quedar en el historial: su imagen todavía cambia
  clearTimeout(luegoT); luegoT = 0;
  ajustarDoc();
  const habia = imagenes([...atras, ...adelante, previo]);
  atras.push(previo);
  if (atras.length > 80) atras.shift();
  adelante.length = 0;
  previo = foto();
  let quedan = imagenes([...atras, previo]);
  while (atras.length > 3 && pesan(quedan) > TOPE_HISTORIAL) { atras.shift(); quedan = imagenes([...atras, previo]); }
  for (const b of habia) if (!quedan.has(b)) b.close?.();
  guardarLuego();
}

/** Lo que se hace de a pasitos (la rueda, las flechas) es un solo paso de deshacer. */
let luegoT = 0;
function anotarLuego() {
  clearTimeout(luegoT);
  luegoT = setTimeout(anotar, 300);
}
/** Si había un cambio esperando, se anota ya. */
const anotarPendiente = () => { if (luegoT) anotar(); };

function volver(desde, hacia) {
  anotarPendiente();
  if (!desde.length) return;
  hacia.push(foto());
  const f = desde.pop();
  escena.fondo = f.fondo;
  escena.capas = f.capas;
  escena.formato = f.formato;
  fijarTamano(f.w, f.h);
  sel = escena.capas[f.sel] || null;
  previo = foto();
  repintarTodo();
  guardarLuego();
}

/* ── El borrador: la story a medio armar queda en el disco ───────────────────
   Se guarda un segundo después de cada cambio, y lo que falte, al salir. */
let borradorT = 0, borradorFallo = false;
function guardarLuego() {
  clearTimeout(borradorT);
  borradorT = setTimeout(guardarBorrador, 1000);
}
async function guardarBorrador() {
  clearTimeout(borradorT); borradorT = 0;
  if (trazo) { guardarLuego(); return; }   // la imagen del trazo todavía cambia
  try {
    await Borrador.guardar(vacia() ? null : foto());
    borradorFallo = false;
  } catch (err) {
    console.warn('[borrador]', err);
    // Una vez por racha: con el disco lleno, avisar en cada cambio sería insoportable.
    if (!borradorFallo) avisar(`La story no se está guardando: ${err.message}`, 'error');
    borradorFallo = true;
  }
}

async function recuperarBorrador() {
  try {
    const e = await Borrador.leer();
    if (!e) return;
    escena.fondo = e.fondo;
    escena.capas = e.capas;
    escena.formato = FORMATOS[e.formato] ? e.formato : 'story';
    fijarTamano(e.w, e.h);
    sel = escena.capas[e.sel] || null;
    siguienteId = Math.max(0, ...escena.capas.map(c => c.id)) + 1;
    // Recién cuando lleva un rato andando se da por buena (ver src/borrador.cjs).
    setTimeout(() => Borrador.firme().catch(() => {}), 3000);
  } catch (err) {
    console.warn('[borrador]', err);
    Object.assign(escena, { fondo: null, capas: [] });
    const donde = await Borrador.apartar().catch(() => '');
    setTimeout(() => avisar(`No se pudo abrir la última story: ${err.message}${donde ? `. Quedó en ${donde}` : ''}`, 'error'), 600);
  }
}

/** Empezar otra. No pregunta: Ctrl+Z la trae de vuelta. */
function nuevaStory() {
  if (vacia()) return;
  terminarTrazo();
  Object.assign(escena, { fondo: null, capas: [] });
  sel = null;
  anotar();
  if (Router.name !== 'editor') Router.go('editor'); else repintarTodo();
  avisar('Lienzo vacío. Con Ctrl+Z vuelve la anterior');
}

/* ── El tamaño del documento ─────────────────────────────────────────────────
   Lo deciden el formato y, en «Original», la foto. Cuando cambia, las capas se
   llevan con él: la posición en proporción a cada lado, y el tamaño en proporción
   al lado corto, así un meme o un texto se ven igual de grandes que antes. */
function ajustarDoc() {
  // «Original» sin foto se queda con el tamaño que tenía: pasar la foto a meme no cambia el lienzo.
  const [w, h] = escena.formato === 'original' && !escena.fondo ? [W, H] : tamanoDe(escena.formato, escena.fondo);
  if (w === W && h === H) return false;
  const fx = w / W, fy = h / H, fu = Math.min(w, h) / Math.min(W, H);
  for (const c of escena.capas) {
    c.x = Math.round(c.x * fx);
    c.y = Math.round(c.y * fy);
    if (c.tipo === 'texto') { c.tam *= fu; if (c.anchoTexto) c.anchoTexto *= fu; } else c.ancho = Math.round(c.ancho * fu);
  }
  if (escena.fondo) { escena.fondo.dx *= fx; escena.fondo.dy *= fy; }
  fijarTamano(w, h);
  return true;
}

/* ── Imágenes que entran ─────────────────────────────────────────────────── */

// from-image: la foto del celu llega acostada si no se respeta su orientación EXIF.
const bitmapDe = blob => createImageBitmap(blob, { imageOrientation: 'from-image' });

function ponerFondo(bmp) {
  escena.fondo = { bmp, iw: bmp.width, ih: bmp.height, zoom: 1, dx: 0, dy: 0, ajuste: 'llenar' };
  sel = null;
}

function nuevoMeme(bmp) {
  const est = ESTILOS[estado.ajustes?.estilo] ? estado.ajustes.estilo : 'flotante';
  const c = { id: siguienteId++, tipo: 'meme', bmp, iw: bmp.width, ih: bmp.height, ancho: Math.round(Math.min(W, H) * 0.44),
    rot: 0, estilo: est, radio: ESTILOS[est].radio, sombra: ESTILOS[est].sombra, x: 0, y: 0 };
  // Como en la story de la foto: arriba a la derecha, pegado a los márgenes. Los siguientes, en cascada.
  const { bw, bh } = caja(c);
  const n = escena.capas.filter(x => x.tipo === 'meme').length;
  c.x = Math.round(W - MX - bw / 2 - n * 40 * U);
  c.y = Math.round(MY + bh / 2 + n * 40 * U);
  escena.capas.push(c);
  sel = c;
}

function nuevoTexto() {
  const est = ESTILOS_TEXTO[estado.ajustes?.estiloTexto] ? estado.ajustes.estiloTexto : 'meme';
  const c = { id: siguienteId++, tipo: 'texto', texto: '', tam: 96 * U, rot: 0, x: W / 2, y: Math.round(H * 0.78),
    estiloTexto: est, ...sinNombre(ESTILOS_TEXTO[est]) };
  escena.capas.push(c);
  sel = c;
  anotar();
  repintarTodo();
  setTimeout(() => { const t = $('cc-texto'); if (t) { t.focus(); t.select(); } }, 0);
}

/** Los valores de un estilo de texto, sin su nombre: lo que se copia a la capa. */
function sinNombre({ nombre, ...valores }) { return valores; }

/** Una imagen que llega por cualquier lado. Con el lienzo vacío es la foto; si no, un meme. */
async function recibir(blob, { comoFondo = null } = {}) {
  let bmp;
  try { bmp = await bitmapDe(blob); } catch { avisar('Esa imagen no se pudo leer', 'error'); return; }
  Borrador.recordar(bmp, blob);
  const fondo = comoFondo ?? (!escena.fondo && !escena.capas.length);
  if (fondo) ponerFondo(bmp); else nuevoMeme(bmp);
  anotar();
  if (Router.name !== 'editor') Router.go('editor'); else repintarTodo();
}

async function pegar() {
  try {
    const imagenes = await puente.calco.portapapeles();
    if (!imagenes.length) { avisar('No hay ninguna imagen copiada', 'error'); return; }
    for (const { tipo, bytes } of imagenes) await recibir(new Blob([bytes], { type: tipo }));
  } catch (err) {
    avisar(`No se pudo pegar: ${err.message}`, 'error');
  }
}

let archivoDestino = null;
function elegirArchivo(comoFondo) {
  archivoDestino = comoFondo;
  const input = $('cc-archivo');
  input.value = '';
  input.click();
}

/* ── Exportar ────────────────────────────────────────────────────────────── */

// JPG o PNG, lo que se eligió en el panel del fondo (y queda para la próxima).
const archivo = () => ARCHIVOS[estado.ajustes?.archivo] ? estado.ajustes.archivo : 'jpg';
// Con foto de fondo la imagen es opaca entera (la foto, o su versión desenfocada en
// los costados): un PNG no tendría nada transparente y solo pesaría más. Sale JPG.
const salida = () => escena.fondo ? 'jpg' : archivo();
const transparente = () => salida() === 'png';

async function renderFinal(tipo, calidad) {
  const final = document.createElement('canvas');
  final.width = W; final.height = H;
  pintar(final.getContext('2d'), 1, escena, null, { transparente: tipo === 'image/png' && transparente() });
  const blob = await new Promise(ok => final.toBlob(ok, tipo, calidad));
  return new Uint8Array(await blob.arrayBuffer());
}

const vacia = () => !escena.fondo && !escena.capas.length;

async function exportar({ silencioso = false } = {}) {
  if (vacia()) { avisar('No hay nada para exportar todavía', 'error'); return null; }
  try {
    const a = ARCHIVOS[salida()];
    const file = await puente.calco.guardar(await renderFinal(a.tipo, a.calidad));
    estado.ultimo = file;
    pintarUltimo();
    if (!silencioso) avisar('Guardada en Imágenes\\Calco');
    return file;
  } catch (err) {
    avisar(`No se pudo guardar: ${err.message}`, 'error');
    return null;
  }
}

async function alCelu() {
  const file = await exportar({ silencioso: true });
  if (!file) return;
  try {
    await puente.calco.umbral(file);
    avisar('Guardada y puesta en Umbral para el celu');
  } catch (err) {
    avisar(`Guardada, pero no llegó a Umbral: ${err.message}`, 'error');
  }
}

async function copiar() {
  if (vacia()) { avisar('No hay nada para copiar todavía', 'error'); return; }
  try {
    await puente.calco.copiar(await renderFinal('image/png'));
    avisar('Copiada: pegala donde quieras');
  } catch (err) {
    avisar(`No se pudo copiar: ${err.message}`, 'error');
  }
}

const pistaDeExportar = () => `Guardar el ${ARCHIVOS[salida()].nombre} en Imágenes\\Calco  (Ctrl+S)`;
function pistaExportar() {
  const b = $('cc-exportar');
  if (b) b.dataset.pista = pistaDeExportar();
}

function pintarUltimo() {
  const el = $('st-ultimo');
  if (!el) return;
  el.textContent = estado.ultimo ? `Última: ${estado.ultimo.split(/[\\/]/).pop()}` : `${W}×${H}, ${FORMATOS[escena.formato].pista.toLowerCase()}`;
  el.classList.toggle('cc-link', !!estado.ultimo);
}

/* ── El lienzo en pantalla ───────────────────────────────────────────────── */

let lienzo = null, ctx = null, k = 1, cuadro = 0;

/** Los colores de la interfaz sobre el lienzo, leídos de la paleta viva. */
const coloresUI = () => ({ sel: color('a3'), giro: color('i3'), brillo: color('a4'), oscuro: color('n0'), guia: color('e2'), damero: [color('n2'), color('n3')] });

function dibujar() {
  cuadro = 0;
  if (!ctx) return;
  // Con la goma no se ve la selección: taparía justo el borde que se está borrando.
  const goma = gomaActiva();
  pintar(ctx, k, escena, { sel: goma ? null : sel, guias, goma: goma && gomaEn ? { x: gomaEn[0], y: gomaEn[1], radio: radioGoma() } : null,
    colores: coloresUI(), px: devicePixelRatio }, { transparente: transparente() });
}
const pedir = () => { if (!cuadro) cuadro = requestAnimationFrame(dibujar); };

/**
 * Ubica el lienzo: el más grande con la proporción del documento que entra en el escenario, en píxeles lógicos enteros
 * y centrado con Math.floor (un centrado por CSS caería en medio píxel). El canvas por
 * dentro mide eso por devicePixelRatio: la foto se ve con todos los píxeles reales.
 */
function ubicar() {
  const zona = $('cc-escenario');
  if (!zona || !lienzo) return;
  const aw = zona.clientWidth - 12, ah = zona.clientHeight - 12;
  let ch = ah, cw = Math.floor((ch * W) / H);
  if (cw > aw) { cw = aw; ch = Math.floor((cw * H) / W); }
  cw = Math.max(cw, 27); ch = Math.max(ch, 27);
  const x = Math.floor((zona.clientWidth - cw) / 2), y = Math.floor((zona.clientHeight - ch) / 2);
  Object.assign(lienzo.style, { width: `${cw}px`, height: `${ch}px`, left: `${x}px`, top: `${y}px` });
  lienzo.width = Math.round(cw * devicePixelRatio);
  lienzo.height = Math.round(ch * devicePixelRatio);
  k = lienzo.width / W;
  const vacio = $('cc-vacio');
  if (vacio) {
    vacio.style.width = `${cw - 16}px`;
    vacio.style.left = `${x + 8}px`;
    vacio.style.top = `${Math.floor((zona.clientHeight - vacio.offsetHeight) / 2)}px`;
  }
  dibujar();
}

/** Del evento del mouse a píxeles del documento. */
function aDoc(e) {
  const r = lienzo.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
}
/** Cuántos píxeles del documento mide un píxel lógico de la pantalla. */
const unPx = () => W / lienzo.getBoundingClientRect().width;

function queHay(px, py) {
  const u = unPx();
  if (sel) {
    const m = manijas(sel, k, devicePixelRatio);
    const cerca = ([x, y]) => Math.hypot(px - x, py - y) <= 6 * u;
    if (cerca(m.escala)) return { tipo: 'escala', capa: sel };
    if (m.ancho && cerca(m.ancho)) return { tipo: 'ancho', capa: sel };
    if (cerca(m.giro)) return { tipo: 'giro', capa: sel };
  }
  const c = capaEn(escena, px, py);
  if (c) return { tipo: 'mover', capa: c };
  return { tipo: 'fondo', capa: null };
}

let gesto = null;

function alApretar(e) {
  if (e.button !== 0) return;
  const [px, py] = aDoc(e);
  // La goma se queda con todos los clics: un trazo suele empezar afuera del meme y entrar.
  if (gomaActiva()) { empezarTrazo(e, px, py); return; }
  if (varitaOn) {
    if (sel?.tipo === 'meme' && contiene(sel, px, py)) { clicVarita(px, py, e.shiftKey); return; }
    apagarVarita();   // un clic afuera del meme vuelve a lo de siempre
  }
  const que = queHay(px, py);
  const antes = sel;
  if (que.tipo === 'mover' || que.tipo === 'fondo') sel = que.capa;
  if (sel !== antes) pintarPanel();
  lienzo.setPointerCapture(e.pointerId);

  if (que.tipo === 'mover') gesto = { tipo: 'mover', c: sel, dx: sel.x - px, dy: sel.y - py };
  else if (que.tipo === 'escala') gesto = { tipo: 'escala', c: sel, d0: Math.hypot(px - sel.x, py - sel.y) || 1, ancho0: sel.ancho, tam0: sel.tam, anchoTexto0: sel.anchoTexto };
  else if (que.tipo === 'ancho') gesto = { tipo: 'ancho', c: sel };
  else if (que.tipo === 'giro') gesto = { tipo: 'giro', c: sel };
  else if (escena.fondo) gesto = { tipo: 'fondo', x0: px, y0: py, dx0: escena.fondo.dx, dy0: escena.fondo.dy };
  pedir();
}

function alMover(e) {
  const [px, py] = aDoc(e);
  if (gomaActiva()) { seguirTrazo(e, px, py); return; }
  if (!gesto) { lienzo.dataset.sobre = queHay(px, py).tipo; return; }
  gesto.movio = true;
  const c = gesto.c;
  if (gesto.tipo === 'mover') {
    let x = px + gesto.dx, y = py + gesto.dy;
    guias = [];
    if (estado.ajustes.guias && !e.altKey) ({ x, y, guias } = imantar(c, x, y, 5 * unPx()));
    c.x = Math.round(x); c.y = Math.round(y);
  } else if (gesto.tipo === 'escala') {
    const f = Math.max(0.05, Math.hypot(px - c.x, py - c.y) / gesto.d0);
    if (c.tipo === 'texto') {
      c.tam = Math.round(Math.min(400 * U, Math.max(24 * U, gesto.tam0 * f)));
      if (gesto.anchoTexto0) c.anchoTexto = gesto.anchoTexto0 * (c.tam / gesto.tam0);
    }
    else c.ancho = Math.round(Math.min(W * 1.2, Math.max(W * 0.08, gesto.ancho0 * f)));
    sincronizarPanel();
  } else if (gesto.tipo === 'ancho') {
    // La caja crece para los dos lados: el centro no se mueve y el texto se reacomoda adentro.
    const lx = local(c, px, py)[0];
    c.anchoTexto = Math.round(Math.max(anchoMinTexto(c), 2 * Math.abs(lx) - 2 * margenTexto(c).px));
  } else if (gesto.tipo === 'giro') {
    let g = (Math.atan2(py - c.y, px - c.x) * 180) / Math.PI + 90;
    if (g > 180) g -= 360;
    // Con Shift va de a 15°; sin Shift, igual se pega al derecho cuando pasa cerca.
    g = e.shiftKey ? Math.round(g / 15) * 15 : (Math.abs(g) < 3 ? 0 : g);
    c.rot = Math.round(g);
    sincronizarPanel();
  } else if (gesto.tipo === 'fondo') {
    escena.fondo.dx = gesto.dx0 + (px - gesto.x0);
    escena.fondo.dy = gesto.dy0 + (py - gesto.y0);
  }
  pedir();
}

function alSoltar() {
  if (trazo) { terminarTrazo(); return; }
  if (gesto?.movio) anotar();
  gesto = null;
  guias = [];
  pedir();
}

function alRueda(e) {
  e.preventDefault();
  const [px, py] = aDoc(e);
  if (gomaActiva()) {
    if (trazo) return;   // el tamaño de un trazo se elige antes de empezarlo
    gomaTam = Math.max(1, Math.min(100, gomaTam + (e.deltaY < 0 ? 3 : -3)));
    gomaEn = [px, py];
    sincronizarPanel();
    pedir();
    return;
  }
  const c = (sel && contiene(sel, px, py)) ? sel : capaEn(escena, px, py);
  const paso = e.deltaY < 0 ? 1 : -1;
  if (c) {
    if (c !== sel) { sel = c; pintarPanel(); }
    if (e.altKey) c.rot = unaVuelta(c.rot + paso * 2);
    else if (c.tipo === 'texto') {
      const t = Math.round(Math.min(400 * U, Math.max(24 * U, c.tam * (1 + paso * 0.05))));
      if (c.anchoTexto) c.anchoTexto *= t / c.tam;
      c.tam = t;
    }
    else c.ancho = Math.round(Math.min(W * 1.2, Math.max(W * 0.08, c.ancho * (1 + paso * 0.05))));
  } else if (escena.fondo) {
    escena.fondo.zoom = Math.min(2, Math.max(1, escena.fondo.zoom * (1 + paso * 0.04)));
  } else return;
  sincronizarPanel();
  pedir();
  anotarLuego();
}

/* ── Panel de capas ──────────────────────────────────────────────────────── */

const nombreCapa = c => (c.tipo === 'texto' ? (c.texto.trim() ? `Texto «${c.texto.replace(/\s+/g, ' ')}»` : 'Texto vacío') : `Meme ${escena.capas.filter(x => x.tipo === 'meme').indexOf(c) + 1}`);

function htmlCapas() {
  const filas = [...escena.capas].reverse().map(c => `
    <div class="py-list__row" role="option" data-id="${c.id}" aria-selected="${c === sel}">
      <span>${esc(nombreCapa(c))}</span><span>${c.tipo === 'texto' ? (ESTILOS_TEXTO[c.estiloTexto]?.nombre || 'Texto') : ESTILOS[c.estilo].nombre}</span>
    </div>`).join('');
  const fondo = `
    <div class="py-list__row" role="option" data-id="fondo" aria-selected="${!sel}">
      <span>Fondo</span><span>${escena.fondo ? 'Foto' : 'Vacío'}</span>
    </div>`;
  const hay = !!sel, i = sel ? escena.capas.indexOf(sel) : -1;
  return `
    <div class="py-list" role="listbox" id="cc-lista">
      <div class="py-roll llena"><div class="py-roll__in">${filas}${fondo}</div></div>
    </div>
    <div class="cc-capas__pie">
      <button class="py-btn py-sk solo" id="cc-subir" data-pista="Subir una capa" ${hay && i < escena.capas.length - 1 ? '' : 'disabled'}>${Icons.html7('arriba')}</button>
      <button class="py-btn py-sk solo" id="cc-bajar" data-pista="Bajar una capa" ${hay && i > 0 ? '' : 'disabled'}>${Icons.html7('abajo')}</button>
      <button class="py-btn py-sk solo" id="cc-dup" data-pista="Duplicar  (Ctrl+D)" ${hay ? '' : 'disabled'}>${Icons.html7('duplicar')}</button>
      <span class="py-spacer"></span>
      <button class="py-btn py-sk solo danger" id="cc-borrar" data-pista="Borrar  (Supr)" ${hay || escena.fondo ? '' : 'disabled'}>${Icons.html7('trash')}</button>
    </div>`;
}

// Un deslizador de Pyrite mide un píxel por unidad: el ancho sale del rango.
const rango = (id, rotulo, min, max, valor, sufijo = '') => `
  <div class="cc-prop">
    <div class="cc-prop__cab"><label class="py-label" for="${id}">${rotulo}</label><span class="py-data" id="${id}-v">${valor}${sufijo}</span></div>
    <input id="${id}" type="range" class="py-range" style="width:${max - min + 7}px" min="${min}" max="${max}" step="1" value="${valor}" data-sufijo="${sufijo}">
  </div>`;

/* El giro llega a la vuelta entera en 120 píxeles: hasta 30° va de a uno, que es lo que más se
   usa y pide precisión, y de ahí a 180° de a cinco. */
const gradosDe = p => Math.sign(p) * (Math.abs(p) <= 30 ? Math.abs(p) : 30 + (Math.abs(p) - 30) * 5);
const posGiro = g => Math.sign(g) * Math.round(Math.abs(g) <= 30 ? Math.abs(g) : 30 + (Math.abs(g) - 30) / 5);
const rangoGiro = g => rango('cc-giro', 'Giro', -60, 60, posGiro(g), '°').replace(/(id="cc-giro-v">)[^<]*/, `$1${g}°`);
const unaVuelta = g => (g > 180 ? g - 360 : g < -180 ? g + 360 : g);
// El cuerpo del texto va de 32 a 192 píxeles con el lado corto en 1080: el deslizador, de 0 a 100.
const tamVisible = c => Math.max(0, Math.min(100, Math.round((c.tam / U - 32) / 1.6)));

/** Un desplegable de Pyrite con su rótulo al costado. Las opciones van por nombre. */
const desplegable = (id, rotulo, lista, actual) => `
  <div class="cc-fila"><span class="py-label">${rotulo}</span>
    <div class="py-select cc-select" id="${id}" data-opciones="${Object.values(lista).map(v => v.nombre).join('|')}" data-valor="${(lista[actual] || Object.values(lista)[0]).nombre}"></div>
  </div>`;
const llavePorNombre = (lista, nombre) => Object.keys(lista).find(k => lista[k].nombre === nombre);
const interruptor = (id, rotulo, prendido, pista) =>
  `<button class="py-btn py-sk" id="${id}" aria-pressed="${!!prendido}" data-pista="${pista}">${rotulo}</button>`;

function htmlPropiedades() {
  if (!sel) {
    const formato = `
        ${desplegable('cc-formato', 'Formato', FORMATOS, escena.formato)}
        <p class="py-label cc-nota" id="cc-formato-nota">${W}×${H}. ${FORMATOS[escena.formato].pista}</p>`;
    // Sin foto es cuando importa: lo de atrás sale negro en JPG o transparente en PNG.
    // Con foto sale siempre JPG (ver salida()), así que el selector vive solo acá.
    if (!escena.fondo) return `<h2 class="py-win__bar">Fondo</h2><div class="py-win__body">${formato}
        <div class="cc-fila"><span class="py-label">Archivo</span>
          <div class="py-seg cc-salida" id="cc-salida">
            ${Object.entries(ARCHIVOS).map(([v, a]) => `<button class="py-btn py-sk" data-v="${v}" data-pista="${a.pista}" aria-pressed="${archivo() === v}">${a.nombre}</button>`).join('')}
          </div>
        </div>
        <p class="py-label cc-nota" id="cc-salida-nota">${ARCHIVOS[archivo()].pista}.</p>
        <p class="py-label cc-nota">Abrí una foto, soltala sobre el lienzo o pegala con Ctrl+V.</p></div>`;
    return `
      <h2 class="py-win__bar">Fondo</h2>
      <div class="py-win__body">
        ${formato}
        <div class="py-seg cc-estilos" id="cc-ajuste">
          ${Object.entries(AJUSTES_FONDO).map(([v, a]) => `<button class="py-btn py-sk" data-v="${v}" data-pista="${a.pista}" aria-pressed="${(escena.fondo.ajuste || 'llenar') === v}">${a.nombre}</button>`).join('')}
        </div>
        ${rango('cc-zoom', 'Zoom', 100, 200, Math.round(escena.fondo.zoom * 100), '%')}
        <p class="py-label cc-nota">Arrastrá la foto para encuadrarla. La rueda también hace zoom.</p>
        <p class="py-label cc-nota">Original de ${escena.fondo.iw}×${escena.fondo.ih}</p>
        <div class="cc-columna">
          <button class="py-btn py-sk" id="cc-fondo-recortar" data-pista="La pasa a meme y le quita el fondo con la IA" ${recortando ? 'disabled' : ''}>${Icons.html7('tijera')}Quitar fondo</button>
          <button class="py-btn py-sk" id="cc-fondo-goma" data-pista="La pasa a meme y te da la goma para borrarle partes">${Icons.html7('goma')}Goma</button>
          <button class="py-btn py-sk" id="cc-fondo-meme" data-pista="La foto pasa a ser una capa encima, que se mueve y se recorta">Pasar a meme</button>
        </div>
      </div>`;
  }
  if (sel.tipo === 'texto') {
    return `
      <h2 class="py-win__bar">Texto</h2>
      <div class="py-win__body">
        <div class="py-seg cc-estilos" id="cc-estilo-texto">
          ${ORDEN_TEXTO.map(e => `<button class="py-btn py-sk" data-v="${e}" aria-pressed="${sel.estiloTexto === e}">${ESTILOS_TEXTO[e].nombre}</button>`).join('')}
        </div>
        <div class="py-field py-sk cc-area" id="cc-texto-campo"><textarea id="cc-texto" maxlength="240" rows="1" spellcheck="false" placeholder="${PISTA_TEXTO}">${esc(sel.texto)}</textarea></div>
        ${desplegable('cc-fuente', 'Fuente', FUENTES, sel.fuente)}
        ${desplegable('cc-color', 'Color', COLORES, sel.color)}
        ${rango('cc-tam', 'Tamaño', 0, 100, tamVisible(sel))}
        ${rango('cc-contorno', 'Contorno', 0, 60, sel.contorno ?? 48)}
        <div class="cc-interruptores">
          ${interruptor('cc-negrita', 'Negrita', sel.negrita, 'Letra más gruesa').replace('<button', `<button${tieneNegrita(sel) ? '' : ' disabled'}`)}
          ${interruptor('cc-caja', 'Caja', sel.caja, 'El texto sobre una plaquita, como en Instagram')}
          ${interruptor('cc-sombrita', 'Sombra', sel.sombra, 'Sombra suave abajo, como los subtítulos')}
        </div>
        ${rangoGiro(sel.rot)}
      </div>`;
  }
  const herramientas = `
        <button class="py-btn py-sk" id="cc-varita" aria-pressed="${varitaOn}" data-pista="Clic en un color del meme para borrarlo  (Esc la suelta)">${Icons.html7('varita')}Varita</button>
        <button class="py-btn py-sk" id="cc-goma" aria-pressed="${gomaOn}" data-pista="Borrar partes del meme a mano  (E, y Esc la suelta)">${Icons.html7('goma')}Goma</button>`;
  const restaurar = sel.origen ? '<button class="py-btn py-sk ghost" id="cc-restaurar" data-pista="Deshace todos los recortes de este meme">Volver al original</button>' : '';
  // Con una herramienta en la mano el panel es de ella: lo demás no entra en una ventana chica.
  if (varitaOn || gomaOn) {
    return `
    <h2 class="py-win__bar">Meme</h2>
    <div class="py-win__body">
      <div class="cc-interruptores">${herramientas}</div>
      ${varitaOn ? `${rango('cc-tolerancia', 'Tolerancia', 0, 60, tolerancia)}
      <p class="py-label cc-nota">Clic en un color del meme para borrar esa zona. Con Shift, ese color en toda la imagen.</p>` : `
      <div class="py-seg cc-estilos" id="cc-goma-modo">
        <button class="py-btn py-sk" data-v="borrar" aria-pressed="${!recuperando()}">Borrar</button>
        <button class="py-btn py-sk" data-v="recuperar" data-pista="Devuelve lo borrado, también lo que sacó la IA o la varita" aria-pressed="${recuperando()}" ${sel.origen ? '' : 'disabled'}>Recuperar</button>
      </div>
      ${rango('cc-goma-tam', 'Tamaño', 1, 100, gomaTam)}
      ${rango('cc-goma-suave', 'Suavidad', 0, 100, gomaSuave)}
      <p class="py-label cc-nota">Pintá sobre el meme. La rueda cambia el tamaño de la goma.</p>`}
      ${restaurar}
    </div>`;
  }
  return `
    <h2 class="py-win__bar">Meme</h2>
    <div class="py-win__body">
      <div class="py-seg cc-estilos" id="cc-estilo">
        ${ORDEN_ESTILOS.map(e => `<button class="py-btn py-sk" data-v="${e}" data-pista="${ESTILOS[e].pista}" aria-pressed="${sel.estilo === e}">${ESTILOS[e].nombre}</button>`).join('')}
      </div>
      ${rango('cc-ancho', 'Tamaño', 10, 100, Math.round((sel.ancho / W) * 100), '%')}
      <div class="cc-interruptores">
        <button class="py-btn py-sk" id="cc-quitar-fondo" data-pista="Una IA en tu PC deja solo lo importante" ${recortando ? 'disabled' : ''}>${Icons.html7('tijera')}${esc(textoRecorte || 'Quitar fondo')}</button>
      </div>
      <div class="cc-interruptores">${herramientas}</div>
      ${restaurar}
      ${sel.recortado && sel.estilo !== 'polaroid' ? '' : rango('cc-radio', 'Esquinas', 0, 60, sel.radio)}
      ${rango('cc-sombra', 'Sombra', 0, 100, sel.sombra)}
      ${rangoGiro(sel.rot)}
      <button class="py-btn py-sk ghost" id="cc-hacerfondo" data-pista="Pasa esta imagen a ser la foto de fondo">Usar de fondo</button>
    </div>`;
}

function marcarRango(r) {
  r.style.setProperty('--v', `${Number(r.value) - Number(r.min) + 3}px`);
  const v = $(`${r.id}-v`);
  if (v) v.textContent = `${r.id === 'cc-giro' ? sel.rot : r.value}${r.dataset.sufijo}`;
}

/** Los deslizadores siguen a lo que se hace con el mouse sobre el lienzo, sin repintar el panel. */
function sincronizarPanel() {
  const poner = (id, v) => {
    const r = $(id);
    if (!r) return;
    r.value = v;
    marcarRango(r);
  };
  if (!sel) { if (escena.fondo) poner('cc-zoom', Math.round(escena.fondo.zoom * 100)); return; }
  poner('cc-goma-tam', gomaTam);
  poner('cc-giro', posGiro(sel.rot));
  if (sel.tipo === 'texto') poner('cc-tam', tamVisible(sel));
  else poner('cc-ancho', Math.round((sel.ancho / W) * 100));
}

function cablearPanel() {
  $('cc-lista')?.addEventListener('eleccion', e => {
    sel = e.detail === 'fondo' ? null : escena.capas.find(c => String(c.id) === e.detail) || null;
    pintarPanel();
    pedir();
  });
  $('cc-subir')?.addEventListener('click', () => moverCapa(1));
  $('cc-bajar')?.addEventListener('click', () => moverCapa(-1));
  $('cc-dup')?.addEventListener('click', duplicar);
  $('cc-borrar')?.addEventListener('click', borrar);

  // Cada deslizador: mientras se arrastra, solo se redibuja; al soltarlo, queda en el historial.
  const conRango = (id, aplicar, alSoltarlo = anotar) => {
    const r = $(id);
    if (!r) return;
    marcarRango(r);
    r.addEventListener('input', () => { aplicar(Number(r.value)); marcarRango(r); pedir(); });
    r.addEventListener('change', () => alSoltarlo());
  };
  conRango('cc-zoom', v => { escena.fondo.zoom = v / 100; });
  conRango('cc-ancho', v => { sel.ancho = Math.round((v / 100) * W); });
  conRango('cc-radio', v => { sel.radio = v; });
  conRango('cc-sombra', v => { sel.sombra = v; });
  conRango('cc-giro', v => { sel.rot = gradosDe(v); });
  conRango('cc-tam', v => {
    const t = (32 + v * 1.6) * U;
    if (sel.anchoTexto) sel.anchoTexto *= t / sel.tam;
    sel.tam = t;
  });
  $('cc-formato')?.addEventListener('cambio', e => {
    escena.formato = llavePorNombre(FORMATOS, e.detail);
    guardarAjuste({ formato: escena.formato });   // el próximo documento nace con este
    anotar();
    repintarTodo();
  });
  $('cc-salida')?.addEventListener('cambio', e => {
    guardarAjuste({ archivo: e.detail }).then(() => {
      $('cc-salida-nota').textContent = `${ARCHIVOS[archivo()].pista}.`;
      pistaExportar();
      pedir();
    });
  });
  $('cc-ajuste')?.addEventListener('cambio', e => {
    Object.assign(escena.fondo, { ajuste: e.detail, zoom: 1, dx: 0, dy: 0 });
    anotar();
    sincronizarPanel();
    pedir();
  });

  $('cc-estilo')?.addEventListener('cambio', e => {
    const est = ESTILOS[e.detail];
    Object.assign(sel, { estilo: e.detail, radio: est.radio, sombra: est.sombra });
    anotar();
    pintarPanel();
    pedir();
  });
  // Texto: el estilo pisa todo lo de la capa menos lo escrito, el tamaño y el giro.
  $('cc-estilo-texto')?.addEventListener('cambio', e => {
    Object.assign(sel, { estiloTexto: e.detail, ...sinNombre(ESTILOS_TEXTO[e.detail]) });
    guardarAjuste({ estiloTexto: e.detail });   // el próximo texto nace con este
    anotar();
    pintarPanel();
    pedir();
  });
  $('cc-fuente')?.addEventListener('cambio', e => {
    sel.fuente = llavePorNombre(FUENTES, e.detail);
    // Press Start no tiene negrita: el botón se apaga, pero la capa la recuerda para la próxima fuente.
    $('cc-negrita')?.toggleAttribute('disabled', !tieneNegrita(sel));
    anotar(); pedir();
  });
  $('cc-color')?.addEventListener('cambio', e => { sel.color = llavePorNombre(COLORES, e.detail); anotar(); pedir(); });
  conRango('cc-contorno', v => { sel.contorno = v; });
  for (const [id, campo] of [['cc-negrita', 'negrita'], ['cc-caja', 'caja'], ['cc-sombrita', 'sombra']]) {
    const b = $(id);
    if (!b) continue;
    b.addEventListener('click', () => {
      sel[campo] = !sel[campo];
      b.setAttribute('aria-pressed', String(sel[campo]));
      anotar();
      pedir();
    });
  }
  $('cc-quitar-fondo')?.addEventListener('click', quitarFondo);
  $('cc-fondo-meme')?.addEventListener('click', () => { if (pasarAMeme()) { anotar(); repintarTodo(); } });
  $('cc-fondo-goma')?.addEventListener('click', () => {
    if (!pasarAMeme()) return;
    gomaOn = true;
    anotar();
    repintarTodo();
  });
  $('cc-fondo-recortar')?.addEventListener('click', () => {
    if (!pasarAMeme()) return;
    anotar();
    repintarTodo();
    quitarFondo();
  });
  $('cc-varita')?.addEventListener('click', () => tomar(varitaOn ? null : 'varita'));
  $('cc-goma')?.addEventListener('click', () => tomar(gomaOn ? null : 'goma'));
  $('cc-goma-modo')?.addEventListener('cambio', e => { gomaRecupera = e.detail === 'recuperar'; });
  // Los de una herramienta no tocan la imagen: no van al historial.
  conRango('cc-tolerancia', v => { tolerancia = v; }, () => {});
  // Mientras se ajusta, la goma se ve sobre el meme, del tamaño que va quedando.
  conRango('cc-goma-tam', v => { gomaTam = v; gomaEn = [sel.x, sel.y]; }, () => { gomaEn = null; pedir(); });
  conRango('cc-goma-suave', v => { gomaSuave = v; }, () => {});
  $('cc-restaurar')?.addEventListener('click', () => {
    const cambios = Recorte.original(sel);
    if (!cambios) return;
    Object.assign(sel, cambios);
    anotar();
    repintarTodo();
  });
  $('cc-hacerfondo')?.addEventListener('click', () => {
    const c = sel;
    escena.capas.splice(escena.capas.indexOf(c), 1);
    ponerFondo(c.bmp);
    anotar();
    repintarTodo();
  });
  const t = $('cc-texto');
  if (t) {
    t.addEventListener('input', () => {
      sel.texto = t.value;
      pedir();
      guardarLuego();
      const fila = document.querySelector(`#cc-lista .py-list__row[data-id="${sel.id}"] > span`);
      if (fila) fila.textContent = nombreCapa(sel);
    });
    t.addEventListener('change', anotar);
    t.addEventListener('keydown', e => { if (e.key === 'Escape') t.blur(); });
    // Crece con lo escrito, de a renglones de 12 píxeles, hasta cinco; más allá se desplaza.
    const crecer = () => { t.style.height = '12px'; t.style.height = `${Math.min(60, Math.ceil(t.scrollHeight / 12) * 12)}px`; };
    t.addEventListener('input', crecer);
    crecer();
  }
}

function pintarPanel() {
  const capas = $('cc-capas-cuerpo'), props = $('cc-props');
  if (!capas || !props) return;
  ponerCursor();
  relevar(capas, () => { capas.innerHTML = htmlCapas(); }, { mantener: true });
  relevar(props, () => { props.innerHTML = htmlPropiedades(); });
  cablearPanel();
  pintarEstado();
}

/* ── Quitar el fondo (renderer/js/recorte.js y src/recorte.cjs) ────────────── */

let recortando = false, textoRecorte = '';
let varitaOn = false, tolerancia = 25;

/* La goma: borra a mano alzada sobre el meme elegido, o devuelve lo borrado. */
let gomaOn = false, gomaRecupera = false, gomaTam = 35, gomaSuave = 20;
let gomaEn = null;   // dónde se dibuja el círculo, en píxeles del documento
let trazo = null;    // el trazo en curso: { c, t, antes }

const gomaActiva = () => gomaOn && sel?.tipo === 'meme';
const recuperando = () => gomaRecupera && !!sel?.origen;   // sin nada borrado no hay qué recuperar
// De 2 a 300 píxeles de radio, al cuadrado: abajo, para los detalles, se regula fino.
const radioGoma = () => (2 + 298 * ((gomaTam - 1) / 99) ** 2) * U;

/** Toma una herramienta ('varita' o 'goma') o las suelta (null). */
function tomar(cual) {
  terminarTrazo();
  varitaOn = cual === 'varita';
  gomaOn = cual === 'goma';
  gomaEn = null;
  pintarPanel();
  pedir();
}

function empezarTrazo(e, px, py) {
  if (recortando) { avisar('Esperá a que termine de quitar el fondo', 'error'); return; }
  anotarPendiente();
  // Deshacer el primer trazo tiene que volver con este meme elegido, para seguir con la goma.
  previo.sel = escena.capas.indexOf(sel);
  lienzo.setPointerCapture(e.pointerId);
  trazo = { c: sel, antes: { ...sel }, t: Recorte.goma(sel, { recuperar: recuperando(), radio: radioGoma(), suavidad: gomaSuave }) };
  seguirTrazo(null, px, py);
}

function seguirTrazo(e, px, py) {
  gomaEn = [px, py];
  if (trazo) {
    // Entre dos cuadros el mouse pasó por más puntos: con ellos una curva rápida no sale en rectas.
    const puntos = e?.getCoalescedEvents?.().map(aDoc) || [];
    for (const [x, y] of [...puntos, [px, py]]) {
      const cambios = trazo.t.hasta(x, y);
      if (cambios) Object.assign(trazo.c, cambios);
    }
  }
  pedir();
}

function terminarTrazo() {
  if (!trazo) return;
  const { c, t, antes } = trazo;
  trazo = null;
  if (!t.toco) return;
  const cambios = t.cerrar();
  if (!cambios) {
    // Con asignar no alcanza: `antes` puede no tener `origen` ni `recortado`.
    Object.assign(c, { origen: null, recortado: false }, antes);
    avisar('Eso borraría el meme entero', 'error');
  } else {
    Object.assign(c, cambios);
    anotar();
    if (!antes.origen) pintarPanel();   // aparecen Recuperar y Volver al original
  }
  pedir();
}

/** El botón dice en qué anda (bajando el modelo, recortando) sin repintar el panel entero. */
function marcarRecorte(texto = '') {
  textoRecorte = texto;
  const b = $('cc-quitar-fondo');
  if (!b) return;
  b.disabled = recortando;
  b.lastChild.textContent = texto || 'Quitar fondo';
}

async function quitarFondo() {
  const c = sel;
  if (!c || c.tipo !== 'meme' || recortando) return;
  recortando = true;
  try {
    const st = await puente.recorte.estado();
    if (!st.listo) {
      recortando = false;
      const ok = await confirmar({
        titulo: 'Bajar el recortador',
        texto: `Quitar fondo usa una IA que corre en tu PC, sin mandar tus fotos a ningún lado. La primera vez hay que bajarla: son ${st.megas} MB, una sola vez.`,
        si: 'Bajar',
      });
      if (!ok) return;
      recortando = true;
      marcarRecorte('Bajando 0 %');
      const soltar = puente.recorte.onAvance(p => marcarRecorte(`Bajando ${p} %`));
      try { await puente.recorte.bajar(); } finally { soltar(); }
    }
    marcarRecorte('Recortando');
    const bmp = c.bmp;
    const { cambios } = await Recorte.conIA(c, rgba => puente.recorte.correr(rgba));
    // La borraron, deshicieron o la cambiaron mientras tanto: esa máscara ya no es de esta imagen.
    if (!escena.capas.includes(c) || c.bmp !== bmp) { avisar('El meme cambió mientras tanto: quitale el fondo de nuevo', 'error'); return; }
    if (!cambios) { avisar('No encontré nada que dejar en esa imagen', 'error'); return; }
    Object.assign(c, cambios);
    anotar();
    avisar('Fondo quitado');
  } catch (err) {
    avisar(`No se pudo quitar el fondo: ${err.message}`, 'error');
  } finally {
    recortando = false;
    marcarRecorte();
    repintarTodo();
  }
}

/**
 * La foto de fondo pasa a ser un meme, del tamaño y en el lugar en que se veía, debajo de las
 * demás capas. El fondo queda vacío: Abrir foto pone uno nuevo. Devuelve la capa nueva.
 */
function pasarAMeme() {
  const f = escena.fondo;
  if (!f) return null;
  const r = rectFondo(f);
  const est = ESTILOS[estado.ajustes?.estilo] ? estado.ajustes.estilo : 'flotante';
  const c = { id: siguienteId++, tipo: 'meme', bmp: f.bmp, iw: f.iw, ih: f.ih, ancho: Math.round(r.w), rot: 0,
    estilo: est, radio: ESTILOS[est].radio, sombra: ESTILOS[est].sombra, x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2) };
  escena.capas.unshift(c);
  escena.fondo = null;
  sel = c;
  return c;
}

/** Un clic con la varita sobre el meme elegido. Devuelve false si el clic no era para ella. */
async function clicVarita(px, py, todo) {
  const c = sel;
  if (!varitaOn || !c || c.tipo !== 'meme' || !contiene(c, px, py)) return false;
  if (recortando) { avisar('Esperá a que termine de quitar el fondo', 'error'); return true; }
  const p = Recorte.pixelDe(c, ...local(c, px, py));
  if (!p) return true;
  const { cambios, borrados } = await Recorte.varita(c, p[0], p[1], tolerancia, todo);
  if (!borrados) return true;
  if (!cambios) { avisar('Eso borraría el meme entero', 'error'); return true; }
  Object.assign(c, cambios);
  anotar();
  repintarTodo();
  return true;
}

function apagarVarita() {
  if (varitaOn) tomar(null);
}

/** El cursor de la herramienta. La varita y la goma son de un meme: sin meme elegido se sueltan. */
function ponerCursor() {
  if (sel?.tipo !== 'meme') varitaOn = gomaOn = false;
  if (!sel?.origen) gomaRecupera = false;   // si no, el primer borrado la dejaría en Recuperar sin avisar
  lienzo?.classList.toggle('varita', varitaOn);
  lienzo?.classList.toggle('goma', gomaOn);
}

/* ── Acciones sobre capas ────────────────────────────────────────────────── */

function moverCapa(paso) {
  if (!sel) return;
  const i = escena.capas.indexOf(sel), j = i + paso;
  if (j < 0 || j >= escena.capas.length) return;
  [escena.capas[i], escena.capas[j]] = [escena.capas[j], escena.capas[i]];
  anotar();
  pintarPanel();
  pedir();
}

function duplicar() {
  if (!sel) return;
  const c = { ...sel, id: siguienteId++, x: Math.round(sel.x + 40 * U), y: Math.round(sel.y + 40 * U) };
  escena.capas.splice(escena.capas.indexOf(sel) + 1, 0, c);
  sel = c;
  anotar();
  repintarTodo();
}

function borrar() {
  if (sel) {
    escena.capas.splice(escena.capas.indexOf(sel), 1);
    sel = null;
  } else if (escena.fondo) {
    escena.fondo = null;
  } else return;
  anotar();
  repintarTodo();
}

function empujar(dx, dy) {
  if (!sel) return;
  sel.x += dx; sel.y += dy;
  pedir();
  anotarLuego();
}

/* ── Vista: Editor ───────────────────────────────────────────────────────── */

function pintarEstado() {
  $('btn-nueva').disabled = vacia();
  const n = escena.capas.length;
  $('st-capas').textContent = n ? `${n} ${n === 1 ? 'capa' : 'capas'}` : 'Sin capas';
  $('st-foto').textContent = escena.fondo ? `Foto de ${escena.fondo.iw}×${escena.fondo.ih}` : 'Sin foto';
  $('st-tamano').textContent = `${W}×${H}`;
  pistaExportar();   // con foto o sin foto puede cambiar el archivo que sale
}

function repintarTodo() {
  ajustarDoc();
  if (Router.name === 'editor') Router.refresh();
  pintarEstado();
}

function vistaEditor() {
  const nada = vacia();
  ponerCursor();   // antes de armar el panel: suelta la herramienta si ya no hay meme elegido
  host.innerHTML = `
    <header class="py-viewhead">
      <div><h1>${FORMATOS[escena.formato].nombre}</h1><p class="py-copy" id="st-ultimo"></p></div>
      <div class="py-viewhead__actions">
        <button class="py-btn py-sk" id="cc-meme" data-pista="Sumar un meme desde un archivo">${Icons.html7('plus')}Meme</button>
        <button class="py-btn py-sk" id="cc-pegar" data-pista="Pegar la imagen copiada  (Ctrl+V)">${Icons.html7('pegar')}Pegar</button>
        <button class="py-btn py-sk" id="cc-nuevo-texto" data-pista="Texto de meme  (Ctrl+T)">${Icons.html7('texto')}Texto</button>
        <span class="cc-sep"></span>
        <button class="py-btn py-sk" id="cc-copiar" data-pista="Copiar la imagen entera  (Ctrl+Shift+C)" ${nada ? 'disabled' : ''}>${Icons.html7('copiar')}Copiar</button>
        <button class="py-btn py-sk" id="cc-celu" data-pista="Guardarla y mandarla al celu por Umbral" ${nada ? 'disabled' : ''}>${Icons.html7('celu')}Al celu</button>
        <button class="py-btn py-sk primary" id="cc-exportar" data-pista="${pistaDeExportar()}" ${nada ? 'disabled' : ''}>${Icons.html7('bajar')}Exportar</button>
      </div>
    </header>
    <div class="cc-editor">
      <div class="cc-escenario" id="cc-escenario">
        <canvas class="cc-lienzo" id="cc-lienzo"></canvas>
        ${nada ? `<div class="cc-vacio py-sk py-c3" id="cc-vacio">
          <span class="py-pix" data-ico="marca"></span>
          <p class="py-data">Soltá una foto acá</p>
          <p class="py-label">o pegala con Ctrl+V</p>
          <button class="py-btn py-sk primary" id="cc-vacio-abrir">${Icons.html7('plus')}Abrir foto</button>
        </div>` : ''}
      </div>
      <aside class="cc-panel">
        <section class="py-win py-sk py-c3 py-shadow cc-capas">
          <h2 class="py-win__bar">Capas</h2>
          <div class="py-win__body cc-capas__cuerpo" id="cc-capas-cuerpo">${htmlCapas()}</div>
        </section>
        <section class="py-win py-sk py-c3 py-shadow cc-props" id="cc-props">${htmlPropiedades()}</section>
      </aside>
    </div>`;

  lienzo = $('cc-lienzo');
  ctx = lienzo.getContext('2d');
  ponerCursor();
  pintarUltimo();
  cablearPanel();

  $('cc-meme').addEventListener('click', () => elegirArchivo(false));
  $('cc-pegar').addEventListener('click', pegar);
  $('cc-nuevo-texto').addEventListener('click', nuevoTexto);
  $('cc-copiar').addEventListener('click', copiar);
  $('cc-celu').addEventListener('click', alCelu);
  $('cc-exportar').addEventListener('click', () => exportar());
  $('cc-vacio-abrir')?.addEventListener('click', () => elegirArchivo(true));
  $('st-ultimo').addEventListener('click', () => { if (estado.ultimo) puente.calco.mostrar(estado.ultimo).catch(() => {}); });

  lienzo.addEventListener('pointerdown', alApretar);
  lienzo.addEventListener('pointermove', alMover);
  lienzo.addEventListener('pointerup', alSoltar);
  lienzo.addEventListener('pointercancel', alSoltar);
  lienzo.addEventListener('pointerleave', () => {
    if (!gesto) delete lienzo.dataset.sobre;
    if (gomaEn && !trazo) { gomaEn = null; pedir(); }
  });
  lienzo.addEventListener('wheel', alRueda, { passive: false });
  lienzo.addEventListener('dblclick', e => {
    const [px, py] = aDoc(e);
    if (capaEn(escena, px, py)?.tipo === 'texto') { const t = $('cc-texto'); if (t) { t.focus(); t.select(); } }
  });

  const ro = new ResizeObserver(() => ubicar());
  ro.observe($('cc-escenario'));
  Router.onLeave(() => { ro.disconnect(); lienzo = null; ctx = null; });
  ubicar();
}

/* ── Soltar archivos sobre la ventana ────────────────────────────────────── */

function cablearSoltar() {
  const zona = () => $('cc-escenario');
  document.addEventListener('dragover', e => {
    if (![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    zona()?.classList.add('encima');
  });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) zona()?.classList.remove('encima'); });
  document.addEventListener('drop', async e => {
    e.preventDefault();
    zona()?.classList.remove('encima');
    const imgs = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
    if (!imgs.length) { if (e.dataTransfer.files.length) avisar('Eso no es una imagen', 'error'); return; }
    for (const f of imgs) await recibir(f);
  });
  $('cc-archivo').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (f) await recibir(f, { comoFondo: archivoDestino });
  });
}

/* ── Teclado ─────────────────────────────────────────────────────────────── */

function cablearTeclado() {
  document.addEventListener('keydown', e => {
    if (document.querySelector('.py-modal')) return;
    const enCampo = (e.target.tagName === 'INPUT' && e.target.type !== 'range') || e.target.tagName === 'TEXTAREA';
    const ctrl = e.ctrlKey || e.metaKey, tecla = e.key.toLowerCase();
    if (ctrl && tecla === 'o') { e.preventDefault(); elegirArchivo(true); return; }
    if (ctrl && !e.shiftKey && tecla === 'n') { e.preventDefault(); nuevaStory(); return; }
    if (Router.name !== 'editor') return;
    if (trazo) { e.preventDefault(); return; }   // con la goma apoyada, el teclado espera
    // Estos dos andan también escribiendo un texto: es justo cuando uno termina.
    if (ctrl && !e.shiftKey && tecla === 's') { e.preventDefault(); exportar(); return; }
    if (ctrl && e.shiftKey && tecla === 'c') { e.preventDefault(); copiar(); return; }
    if (enCampo) return;
    if (ctrl && tecla === 'v') { e.preventDefault(); pegar(); }
    else if (ctrl && tecla === 'z' && !e.shiftKey) { e.preventDefault(); volver(atras, adelante); }
    else if (ctrl && (tecla === 'y' || (tecla === 'z' && e.shiftKey))) { e.preventDefault(); volver(adelante, atras); }
    else if (ctrl && tecla === 'd') { e.preventDefault(); duplicar(); }
    else if (ctrl && tecla === 't') { e.preventDefault(); nuevoTexto(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); borrar(); }
    else if (!ctrl && !e.altKey && tecla === 'e' && sel?.tipo === 'meme') tomar(gomaOn ? null : 'goma');
    else if (e.key === 'Escape' && (varitaOn || gomaOn)) tomar(null);
    else if (e.key === 'Escape' && sel) { sel = null; pintarPanel(); pedir(); }
    else if (e.key.startsWith('Arrow') && sel) {
      e.preventDefault();
      const p = e.shiftKey ? 20 : 2;
      empujar({ ArrowLeft: -p, ArrowRight: p }[e.key] || 0, { ArrowUp: -p, ArrowDown: p }[e.key] || 0);
    }
  });
}

/* ── Vista: Ajustes ──────────────────────────────────────────────────────── */

async function guardarAjuste(parche) {
  try { estado.ajustes = await puente.settings.save(parche); } catch (err) { avisar(`No se pudo guardar: ${err.message}`, 'error'); }
}

function pintarAspecto() {
  $('st-aspecto').textContent = `${titulo(paletaActual())} · ${estado.escalas.z}×`;
}

/** La fila de actualizaciones de Ajustes. Cambia con relevar(): nada de golpe. */
let ultimoUpdate = '';
function pintarUpdate() {
  const fila = $('aj-update-fila');
  if (!fila) return;
  const v = vistaUpdate();
  const clave = `${v.texto}|${v.boton}|${v.apagado}`;
  if (clave === ultimoUpdate && fila.childNodes.length) return;
  const primera = !fila.childNodes.length;
  ultimoUpdate = clave;
  const pintar = () => {
    fila.innerHTML = `<div><b class="py-data">Actualizaciones</b><p class="py-label">${esc(v.texto)}</p></div>
      <button class="py-btn py-sk" id="aj-update" ${v.apagado ? 'disabled' : ''}>${esc(v.boton)}</button>`;
    $('aj-update').addEventListener('click', accionUpdate);
  };
  // El porcentaje de la descarga cambia seguido: ese va directo, sin trama.
  if (primera || /^Bajando/.test(v.texto)) { fila.replaceChildren(); pintar(); } else relevar(fila, pintar, { mantener: true });
}

function vistaAjustes() {
  const seg = (id, opciones, actual) => `<div class="py-seg" id="${id}">${opciones.map(([v, rotulo, apagado]) =>
    `<button class="py-btn py-sk" data-v="${v}" aria-pressed="${String(v) === String(actual)}"${apagado ? ' disabled' : ''}>${rotulo}</button>`).join('')}</div>`;
  const { z, posibles } = estado.escalas;
  const noEntran = [2, 3, 4].filter(n => !posibles.includes(n));

  host.innerHTML = `
    <header class="py-viewhead"><div><h1>Ajustes</h1><p>Cada cambio se guarda en el momento</p></div></header>
    <div class="py-roll llena py-viewroll"><div class="py-roll__in">
      <section class="py-win py-sk py-c3 py-shadow ap-panel">
        <h2 class="py-win__bar">Memes</h2>
        <div class="py-win__body">
          <div class="ap-ajuste">
            <div><b class="py-data">Estilo de entrada</b><p class="py-label">Con el que llega cada meme nuevo</p></div>
            ${seg('aj-estilo', ORDEN_ESTILOS.map(e => [e, ESTILOS[e].nombre]), estado.ajustes.estilo)}
          </div>
          <div class="ap-ajuste">
            <div><b class="py-data">Imán</b><p class="py-label">Pega los memes a los márgenes y al medio. Con Alt se suelta</p></div>
            <label class="py-opt"><input type="checkbox" class="py-switch py-sk py-c1" id="aj-guias" ${estado.ajustes.guias ? 'checked' : ''}></label>
          </div>
        </div>
      </section>
      <section class="py-win py-sk py-c3 py-shadow ap-panel">
        <h2 class="py-win__bar">Apariencia</h2>
        <div class="py-win__body">
          <div class="ap-ajuste">
            <div><b class="py-data">Paleta</b><p class="py-label">Los 23 colores de toda la app</p></div>
            ${seg('aj-paleta', estado.info.paletas.map(p => [p, titulo(p)]), paletaActual())}
          </div>
          <div class="ap-ajuste">
            <div><b class="py-data">Escala</b><p class="py-label">${noEntran.length
              ? `Píxeles reales por píxel. ${noEntran.map(n => `${n}×`).join(' y ')} no ${noEntran.length > 1 ? 'entran' : 'entra'} en este monitor`
              : 'Píxeles reales por cada píxel de la interfaz'}</p></div>
            ${seg('aj-escala', [2, 3, 4].map(n => [n, `${n}×`, !posibles.includes(n)]), z)}
          </div>
          <div class="ap-ajuste">
            <div><b class="py-data">Movimiento</b><p class="py-label">Por cuadros de un píxel, o interpolado</p></div>
            ${seg('aj-mov', [['cuadros', 'Cuadros'], ['suave', 'Suave']], movimientoActual())}
          </div>
        </div>
      </section>
      <section class="py-win py-sk py-c3 py-shadow ap-panel">
        <h2 class="py-win__bar">Programa</h2>
        <div class="py-win__body">
          <div class="ap-ajuste">
            <div><b class="py-data">Seguir en la bandeja</b><p class="py-label">La X esconde la ventana y la story queda como estaba. Para salir del todo, clic derecho en el ícono de la bandeja</p></div>
            <label class="py-opt"><input type="checkbox" class="py-switch py-sk py-c1" id="aj-tray" ${estado.ajustes.cerrarAlTray !== false ? 'checked' : ''}></label>
          </div>
          <div class="ap-ajuste" id="aj-update-fila"></div>
        </div>
      </section>
      <section class="py-win py-sk py-c3 py-shadow ap-panel">
        <h2 class="py-win__bar">Datos</h2>
        <div class="py-win__body">
          <div class="ap-dato"><span class="py-label">Stories</span><span class="py-data py-copy">Imágenes\\Calco</span></div>
          <div class="ap-dato"><span class="py-label">Ajustes</span><span class="py-data py-copy">${esc(estado.info.dataDir)}</span></div>
          <div class="ap-dato"><span class="py-label">Versión</span><span class="py-data py-copy">${esc(estado.info.version)} · Electron ${esc(estado.info.electron)}</span></div>
        </div>
      </section>
    </div></div>`;

  $('aj-estilo').addEventListener('cambio', e => guardarAjuste({ estilo: e.detail }));
  $('aj-guias').addEventListener('change', e => guardarAjuste({ guias: e.target.checked }));
  $('aj-tray').addEventListener('change', e => guardarAjuste({ cerrarAlTray: e.target.checked }));
  ultimoUpdate = '';
  pintarUpdate();
  $('aj-paleta').addEventListener('cambio', async e => {
    guardarAjuste({ paleta: e.detail });
    await paleta(e.detail);
    // La ventana tiene que saber su fondo nuevo: es lo que tapa el cuadro fantasma al restaurar.
    puente.win.setBackground(color('n1'));
    pintarAspecto();
  });
  $('aj-escala').addEventListener('cambio', async e => {
    const r = await puente.win.escalar(Number(e.detail));
    estado.escalas.z = r.z;
    pintarAspecto();
  });
  $('aj-mov').addEventListener('cambio', e => {
    movimiento(e.detail);
    guardarAjuste({ movimiento: e.detail });
  });
}

/* ── Shell ───────────────────────────────────────────────────────────────── */

function cablearVentana() {
  $('win-min').addEventListener('click', () => puente.win.minimize());
  $('win-max').addEventListener('click', () => puente.win.toggleMaximize());
  $('win-close').addEventListener('click', () => puente.win.close());
  const marcar = max => {
    $('win-max').firstElementChild.dataset.i = max ? 'winRestore' : 'winMax';
    $('win-max').setAttribute('aria-label', max ? 'Restaurar' : 'Maximizar');
  };
  puente.win.isMaximized().then(marcar);
  puente.win.onMaximized(marcar);
  puente.win.onEscala(e => {
    reescalar(e); estado.escalas.z = e.z; estado.escalas.s = e.s; pintarAspecto();
    // Con otra escala cambia devicePixelRatio: el lienzo se vuelve a medir.
    requestAnimationFrame(ubicar);
  });
}

function pintarAtajos() {
  const atajos = [['Ctrl+V', 'pegar'], ['Ctrl+Z', 'deshacer'], ['Ctrl+S', 'exportar'], ['Supr', 'borrar'], ['Rueda', 'tamaño'], ['Alt+rueda', 'giro'], ['E', 'goma']];
  $('rail-atajos').innerHTML = atajos.map(([t, q]) => `<div class="cc-atajo"><b>${t}</b><span>${q}</span></div>`).join('');
}

async function arrancar() {
  iniciar(document);
  cablearVentana();

  [estado.info, estado.ajustes, estado.escalas] = await Promise.all([puente.info(), puente.settings.get(), puente.win.escalas()]);
  // El documento nace con el último formato que se eligió.
  escena.formato = FORMATOS[estado.ajustes.formato] ? estado.ajustes.formato : 'story';
  fijarTamano(...tamanoDe(escena.formato, null));
  await recuperarBorrador();
  previo = foto();
  puente.borrador.onVaciar(async () => {
    try {
      anotarPendiente();
      terminarTrazo();
      if (borradorT) await guardarBorrador(); else await Borrador.enCurso();
      await Borrador.firme();
    } catch (err) { console.warn('[borrador]', err); }
    puente.borrador.vaciado();
  });

  Router.define({
    editor: { view: vistaEditor, titulo: 'Editor' },
    ajustes: { view: vistaAjustes, titulo: 'Ajustes' },
  }, host);
  Router.onChange(({ name }) => { $('titlebar-ctx').textContent = Router.route(name).titulo || ''; });

  document.querySelector('.py-rail').addEventListener('click', e => {
    const item = e.target.closest('.py-nav');
    if (item) Router.go(item.dataset.view);
  });
  $('btn-abrir').addEventListener('click', () => elegirArchivo(true));
  $('btn-nueva').addEventListener('click', nuevaStory);
  $('btn-carpeta').addEventListener('click', () => puente.calco.carpeta().catch(err => avisar(`No se pudo abrir la carpeta: ${err.message}`, 'error')));
  cablearSoltar();
  cablearTeclado();
  pintarAtajos();

  $('rail-foot').textContent = `v${estado.info.version}`;
  iniciarActualizaciones();
  onUpdate(() => { if (Router.name === 'ajustes') pintarUpdate(); });
  pintarAspecto();
  pintarEstado();
  // Un texto pintado antes de que llegue su fuente sale con la de reemplazo: al llegar, se repinta.
  document.fonts.addEventListener('loadingdone', () => pedir());
  cargarFuentes().then(() => pedir());
  Router.go('editor');
  puente.win.setBackground(color('n1'));

  // El splash se va recién cuando la primera vista ya está pintada debajo. El reloj es el
  // respaldo: con la ventana tapada no corren los cuadros, y la app no puede quedar detrás del splash.
  let ido = false;
  const destapar = () => { if (!ido) { ido = true; salir($('boot-splash')); } };
  requestAnimationFrame(() => requestAnimationFrame(destapar));
  setTimeout(destapar, 500);
}

// A mano en las devtools y en el humo.
window.Calco = { escena, get sel() { return sel; }, tamano: () => [W, H], manijasSel: () => sel && manijas(sel, k, devicePixelRatio), caja, quitarFondo, clicVarita, get varita() { return varitaOn; }, get goma() { return { on: gomaOn, tam: gomaTam, radio: radioGoma(), suave: gomaSuave, recupera: recuperando(), trazo: !!trazo }; }, recibir, exportar, renderFinal, ESTILOS, ESTILOS_TEXTO };

arrancar().catch(err => {
  console.error('[arranque]', err);
  const nombre = $('boot-nombre');
  if (nombre) nombre.textContent = `No pudo arrancar: ${err.message}`;
});
