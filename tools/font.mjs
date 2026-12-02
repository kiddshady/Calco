// Pyrite — la fuente vive en tools/glifos.txt, en grillas. Los .ttf son derivados:
// se regeneran con `node tools/font.mjs` y nunca se editan a mano.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FUENTES = join(AQUI, '..', 'renderer', 'fonts');
const CSS_FUENTES = join(AQUI, '..', 'renderer', 'css', 'fonts.css');

const U = 100;      // unidades de fuente por píxel
const ARRIBA = 3;   // filas reservadas sobre la mayúscula (tilde + respiro)
const BASE = 10;    // filas por encima de la línea base: 3 + 7 de mayúscula
const FILAS = 12;   // BASE + 2 de descendente = el eme

const base = new Map();      // carácter -> string[FILAS]
const propias = new Map();   // negritas dibujadas a mano: las que el arrastre empasta

function poner(mapa, car, filas) {
  if (!filas.length || ARRIBA + filas.length > FILAS) throw new Error(`glifo «${car}»: ${filas.length} filas`);
  const ancho = filas[0].length;
  for (const f of filas) {
    if (f.length !== ancho || /[^#.]/.test(f)) throw new Error(`glifo «${car}» mal formado: "${f}"`);
  }
  const lienzo = Array.from({ length: FILAS }, () => '.'.repeat(ancho));
  filas.forEach((f, i) => { lienzo[ARRIBA + i] = f; });
  mapa.set(car, lienzo);
}

function cargar(texto) {
  let car = null, filas = [], mapa = base;
  const cerrar = () => { if (car !== null) poner(mapa, car, filas); car = null; };
  for (const linea of texto.split(/\r?\n/)) {
    const l = linea.trim();
    if (l === '== negrita ==') { cerrar(); mapa = propias; }
    else if ([...l].length === 2 && l[0] === '@') { cerrar(); car = [...l][1]; filas = []; }
    else if (car !== null && l) filas.push(l);
  }
  cerrar();
}

// Las marcas se apoyan dos filas sobre la mayúscula o pegadas al tope de la altura de x.
const MARCAS = { aguda: ['.#', '#.'], dieresis: ['#.#'], virgulilla: ['.##.#', '#.##.'] };
const MARCAS_NEGRITA = { aguda: ['.##', '##.'], dieresis: ['##.##'], virgulilla: ['.##.##', '##.##.'] };

function componer(glifos, car, letra, marca, mayus) {
  const b = glifos.get(letra);
  const dx = Math.max(0, Math.ceil((b[0].length - marca[0].length) / 2));
  const ancho = Math.max(b[0].length, dx + marca[0].length);
  const m = b.map(f => f.padEnd(ancho, '.').split(''));
  const pie = mayus ? ARRIBA - 2 : ARRIBA;
  marca.forEach((f, i) => {
    const y = pie - (marca.length - 1) + i;
    [...f].forEach((c, x) => { if (c === '#') m[y][dx + x] = '#'; });
  });
  glifos.set(car, m.map(f => f.join('')));
}

cargar(readFileSync(join(AQUI, 'glifos.txt'), 'utf8'));

const NOTDEF = [...Array(ARRIBA).fill('.....'), '#####', '#...#', '#...#', '#...#', '#...#', '#...#', '#####', '.....', '.....'];

// Negrita por arrastre: cada píxel se repite un lugar a la derecha.
function engordar(lienzo) {
  return lienzo.map(f => {
    const c = (f + '.').split('');
    for (let x = f.length; x > 0; x--) if (f[x - 1] === '#') c[x] = '#';
    return c.join('');
  });
}

// El juego completo de una cara: letras (arrastradas o propias), después las marcas y los espacios.
function juego(negrita) {
  const g = new Map();
  for (const [car, lienzo] of base) g.set(car, negrita ? (propias.get(car) || engordar(lienzo)) : lienzo);
  const m = negrita ? MARCAS_NEGRITA : MARCAS;
  for (const [car, letra] of [['á', 'a'], ['é', 'e'], ['í', 'ı'], ['ó', 'o'], ['ú', 'u']]) componer(g, car, letra, m.aguda, false);
  for (const [car, letra] of [['Á', 'A'], ['É', 'E'], ['Í', 'I'], ['Ó', 'O'], ['Ú', 'U']]) componer(g, car, letra, m.aguda, true);
  componer(g, 'ü', 'u', m.dieresis, false);
  componer(g, 'Ü', 'U', m.dieresis, true);
  componer(g, 'ñ', 'n', m.virgulilla, false);
  componer(g, 'Ñ', 'N', m.virgulilla, true);
  for (const espacio of [' ', ' ']) g.set(espacio, Array.from({ length: FILAS }, () => '...'));
  return g;
}

// Un rectángulo por tramo horizontal, fundiendo los tramos idénticos de filas seguidas.
function rectangulos(lienzo) {
  const out = [], abiertos = new Map();
  for (let y = 0; y <= FILAS; y++) {
    const tramos = new Set();
    if (y < FILAS) for (const m of lienzo[y].matchAll(/#+/g)) tramos.add(`${m.index},${m.index + m[0].length}`);
    for (const [k, y0] of abiertos) {
      if (tramos.has(k)) continue;
      const [x0, x1] = k.split(',').map(Number);
      out.push([x0 * U, (BASE - y) * U, x1 * U, (BASE - y0) * U]);
      abiertos.delete(k);
    }
    for (const k of tramos) if (!abiertos.has(k)) abiertos.set(k, y);
  }
  return out;   // [xMin, yMin, xMax, yMax]
}

class Bytes {
  constructor() { this.b = []; }
  u8(v) { this.b.push(v & 255); return this; }
  u16(v) { this.b.push((v >>> 8) & 255, v & 255); return this; }
  i16(v) { return this.u16(v < 0 ? v + 0x10000 : v); }
  u32(v) { this.b.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); return this; }
  txt(s) { for (const c of s) this.b.push(c.charCodeAt(0)); return this; }
  add(arr) { for (const x of arr) this.b.push(x); return this; }
  pad() { while (this.b.length % 4) this.b.push(0); return this; }
}

function suma(bytes) {
  let s = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    s = (s + (((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0)) >>> 0;
  }
  return s;
}

function construir({ subfamilia, negrita }) {
  const glifos = juego(negrita);
  const orden = [...glifos.keys()].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
  const codigos = orden.map(c => c.codePointAt(0));
  const lista = [negrita ? engordar(NOTDEF) : NOTDEF, ...orden.map(c => glifos.get(c))];

  const glyf = new Bytes(), loca = new Bytes(), hmtx = new Bytes();
  let maxPuntos = 0, maxContornos = 0, avanceMax = 0, avanceSuma = 0;
  let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity, lsbMin = Infinity, rsbMin = Infinity;

  for (const lienzo of lista) {
    loca.u32(glyf.b.length);
    const rs = rectangulos(lienzo);
    const avance = (lienzo[0].length + 1) * U;
    let xMin = 0;
    if (rs.length) {
      xMin = Math.min(...rs.map(r => r[0]));
      const yMin = Math.min(...rs.map(r => r[1])), xMax = Math.max(...rs.map(r => r[2])), yMax = Math.max(...rs.map(r => r[3]));
      const pts = rs.flatMap(([x0, y0, x1, y1]) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);   // horario
      glyf.i16(rs.length).i16(xMin).i16(yMin).i16(xMax).i16(yMax);
      rs.forEach((_, i) => glyf.u16(i * 4 + 3));
      glyf.u16(0);
      pts.forEach(() => glyf.u8(1));
      let p = 0;
      for (const [x] of pts) { glyf.i16(x - p); p = x; }
      p = 0;
      for (const [, y] of pts) { glyf.i16(y - p); p = y; }
      glyf.pad();
      maxPuntos = Math.max(maxPuntos, pts.length);
      maxContornos = Math.max(maxContornos, rs.length);
      X0 = Math.min(X0, xMin); Y0 = Math.min(Y0, yMin); X1 = Math.max(X1, xMax); Y1 = Math.max(Y1, yMax);
      lsbMin = Math.min(lsbMin, xMin); rsbMin = Math.min(rsbMin, avance - xMax);
    }
    hmtx.u16(avance).i16(xMin);
    avanceMax = Math.max(avanceMax, avance);
    avanceSuma += avance;
  }
  loca.u32(glyf.b.length);
  const n = lista.length;

  // cmap formato 4: los glifos van en orden de código, así cada tramo corrido es un segmento con delta.
  const segs = [];
  for (let i = 1, s = 0; i <= codigos.length; i++) {
    if (i === codigos.length || codigos[i] !== codigos[i - 1] + 1) {
      segs.push([codigos[s], codigos[i - 1], (s + 1 - codigos[s]) & 0xffff]);
      s = i;
    }
  }
  segs.push([0xffff, 0xffff, 1]);
  const ns = segs.length, pot = 2 ** Math.floor(Math.log2(ns));
  const sub = new Bytes().u16(4).u16(16 + ns * 8).u16(0).u16(ns * 2).u16(pot * 2).u16(Math.log2(pot)).u16(ns * 2 - pot * 2);
  segs.forEach(s => sub.u16(s[1]));
  sub.u16(0);
  segs.forEach(s => sub.u16(s[0]));
  segs.forEach(s => sub.u16(s[2]));
  segs.forEach(() => sub.u16(0));
  const cmap = new Bytes().u16(0).u16(1).u16(3).u16(1).u32(12).add(sub.b);

  const completo = subfamilia === 'Regular' ? 'Pyrite' : `Pyrite ${subfamilia}`;
  const nombres = [
    [1, 'Pyrite'], [2, subfamilia], [3, `Umbrovex Systems: ${completo}: 2026`],
    [4, completo], [5, 'Version 0.1'], [6, `Pyrite-${subfamilia}`],
  ];
  const cadenas = new Bytes(), name = new Bytes().u16(0).u16(nombres.length).u16(6 + 12 * nombres.length);
  for (const [id, s] of nombres) {
    name.u16(3).u16(1).u16(0x0409).u16(id).u16(s.length * 2).u16(cadenas.b.length);
    for (const c of s) cadenas.u16(c.charCodeAt(0));
  }
  name.add(cadenas.b);

  const fecha = Math.floor(Date.UTC(2026, 9, 5) / 1000) + 2082844800;   // fija: la salida es reproducible
  const head = new Bytes().u16(1).u16(0).u32(0x00010000).u32(0).u32(0x5f0f3cf5).u16(0x000b).u16(FILAS * U)
    .u32(0).u32(fecha).u32(0).u32(fecha)
    .i16(X0).i16(Y0).i16(X1).i16(Y1).u16(negrita ? 1 : 0).u16(8).i16(2).i16(1).i16(0);

  const sube = BASE * U, baja = (FILAS - BASE) * U;
  const hhea = new Bytes().u32(0x00010000).i16(sube).i16(-baja).i16(0).u16(avanceMax).i16(lsbMin).i16(rsbMin).i16(X1)
    .i16(1).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).u16(n);

  const maxp = new Bytes().u32(0x00010000).u16(n).u16(maxPuntos).u16(maxContornos)
    .u16(0).u16(0).u16(2).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);

  const os2 = new Bytes().u16(4).i16(Math.round(avanceSuma / n)).u16(negrita ? 700 : 400).u16(5).u16(0)
    .i16(6 * U).i16(6 * U).i16(0).i16(U).i16(6 * U).i16(6 * U).i16(0).i16(4 * U).i16(U).i16(3 * U)
    .i16(0).add(Array(10).fill(0))
    .u32(3).u32(0).u32(0).u32(0).txt('UMBX').u16(0x80 | (negrita ? 0x20 : 0x40))
    .u16(Math.min(...codigos)).u16(Math.max(...codigos))
    .i16(sube).i16(-baja).i16(0).u16(sube).u16(baja).u32(1).u32(0)
    .i16(5 * U).i16(7 * U).u16(0).u16(32).u16(0);

  const post = new Bytes().u32(0x00030000).u32(0).i16(-U).i16(U).u32(0).u32(0).u32(0).u32(0).u32(0);
  const gasp = new Bytes().u16(1).u16(1).u16(0xffff).u16(0x000a);   // sin hinting, a cualquier tamaño

  // COLR/CPAL: cada glifo es una sola capa de sí mismo, pintada con el color del texto (0xFFFF).
  // No agrega color: hace que Chromium rellene el contorno como una figura, sin pasar por ClearType,
  // que le deja un halo a cada borde vertical aunque caiga justo en el píxel.
  const conTinta = [];
  lista.forEach((lienzo, i) => { if (lienzo.some(f => f.includes('#'))) conTinta.push(i); });
  const colr = new Bytes().u16(0).u16(conTinta.length).u32(14).u32(14 + conTinta.length * 6).u16(conTinta.length);
  conTinta.forEach((gid, i) => colr.u16(gid).u16(i).u16(1));
  conTinta.forEach(gid => colr.u16(gid).u16(0xffff));
  const cpal = new Bytes().u16(0).u16(1).u16(1).u16(1).u32(14).u16(0).add([255, 255, 255, 255]);

  const tablas = [['COLR', colr], ['CPAL', cpal], ['OS/2', os2], ['cmap', cmap], ['gasp', gasp], ['glyf', glyf], ['head', head], ['hhea', hhea],
    ['hmtx', hmtx], ['loca', loca], ['maxp', maxp], ['name', name], ['post', post]];
  const nt = tablas.length, potT = 2 ** Math.floor(Math.log2(nt));
  const archivo = new Bytes().u32(0x00010000).u16(nt).u16(potT * 16).u16(Math.log2(potT)).u16(nt * 16 - potT * 16);
  let desde = 12 + nt * 16, posHead = 0;
  for (const [tag, t] of tablas) {
    const largo = t.b.length;
    t.pad();
    if (tag === 'head') posHead = desde;
    archivo.txt(tag).u32(suma(t.b)).u32(desde).u32(largo);
    desde += t.b.length;
  }
  for (const [, t] of tablas) archivo.add(t.b);
  const ajuste = (0xb1b0afba - suma(archivo.b)) >>> 0;
  [24, 16, 8, 0].forEach((d, i) => { archivo.b[posHead + 8 + i] = (ajuste >>> d) & 255; });
  return Buffer.from(archivo.b);
}

mkdirSync(FUENTES, { recursive: true });
const caras = [['Regular', false, 400], ['Bold', true, 700]];
let css = '/* Generado por tools/font.mjs. No editar: el master es tools/glifos.txt. */\n';
for (const [subfamilia, negrita, peso] of caras) {
  const ttf = construir({ subfamilia, negrita });
  writeFileSync(join(FUENTES, `Pyrite-${subfamilia}.ttf`), ttf);
  css += `@font-face { font-family: 'Pyrite'; font-weight: ${peso}; font-style: normal; src: url('../fonts/Pyrite-${subfamilia}.ttf') format('truetype'); }\n`;
  console.log(`Pyrite-${subfamilia}.ttf  ${ttf.length} bytes`);
}
writeFileSync(CSS_FUENTES, css);
console.log(`${juego(false).size} glifos, ${propias.size} negritas propias`);
