// Pyrite — todo lo que sale de la marca (renderer/js/marca.js) y no se puede dibujar en vivo:
//   · build/icon.png y build/icon.ico, en la baldosa estándar: a sangre, sin borde, esquinas al 19 %.
//   · el splash de renderer/index.html, entre las marcas «marca:inicio» y «marca:fin».
// Sin dependencias: el PNG y el ICO se arman acá.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { leer } from './paletas.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const HTML = join(RAIZ, 'renderer', 'index.html');

// El módulo de la marca es del renderer (ESM sin package "type"): se importa por contenido.
const fuente = readFileSync(join(RAIZ, 'renderer', 'js', 'marca.js'), 'utf8');
const { default: marca } = await import('data:text/javascript,' + encodeURIComponent(fuente));
const datos = leer();
const paleta = datos.paletas[datos.porDefecto];
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

if (marca.filas.length !== 16 || marca.filas.some(f => f.length !== 16)) throw new Error('la marca tiene que ser de 16×16');

// Pixel art no se achica: cada tamaño usa un múltiplo entero, el más cercano a un dibujo del 62 %.
const MULTIPLO = { 16: 1, 20: 1, 24: 1, 32: 2, 40: 2, 48: 2, 64: 3, 256: 11, 512: 23 };

function dibujar(n) {
  const px = Buffer.alloc(n * n * 4);
  const [fr, fg, fb] = rgb(paleta.n1), r = 0.19 * n;
  const dentro = (x, y) => {
    const cx = Math.min(Math.max(x, r), n - r), cy = Math.min(Math.max(y, r), n - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let cubre = 16;
      if ((x < r || x >= n - r) && (y < r || y >= n - r)) {   // solo las esquinas necesitan supermuestreo
        cubre = 0;
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (dentro(x + (i + 0.5) / 4, y + (j + 0.5) / 4)) cubre++;
      }
      px.set([fr, fg, fb, Math.round((cubre / 16) * 255)], (y * n + x) * 4);
    }
  }
  const k = MULTIPLO[n], o = Math.round((n - 16 * k) / 2);
  marca.filas.forEach((fila, gy) => [...fila].forEach((c, gx) => {
    const ranura = marca.tinta[c];
    if (!ranura) return;
    const tono = [...rgb(paleta[ranura]), 255];
    for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) px.set(tono, ((o + gy * k + y) * n + o + gx * k + x) * 4);
  }));
  return px;
}

const TABLA = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = buf => { let c = 0xffffffff; for (const b of buf) c = TABLA[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function png(n, rgba) {
  const trozo = (tipo, cuerpo) => {
    const cab = Buffer.alloc(8), cola = Buffer.alloc(4);
    cab.writeUInt32BE(cuerpo.length, 0);
    cab.write(tipo, 4, 'ascii');
    cola.writeUInt32BE(crc(Buffer.concat([cab.subarray(4), cuerpo])), 0);
    return Buffer.concat([cab, cuerpo, cola]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 6;
  const crudo = Buffer.alloc(n * (n * 4 + 1));
  for (let y = 0; y < n; y++) rgba.copy(crudo, y * (n * 4 + 1) + 1, y * n * 4, (y + 1) * n * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr),
    trozo('IDAT', zlib.deflateSync(crudo, { level: 9 })), trozo('IEND', Buffer.alloc(0))]);
}

function ico(tamanos) {
  const imgs = tamanos.map(n => png(n, dibujar(n)));
  const cab = Buffer.alloc(6 + 16 * imgs.length);
  cab.writeUInt16LE(1, 2); cab.writeUInt16LE(imgs.length, 4);
  let desde = cab.length;
  imgs.forEach((img, i) => {
    const e = 6 + 16 * i, n = tamanos[i];
    cab[e] = n % 256; cab[e + 1] = n % 256;      // 256 se anota como 0
    cab.writeUInt16LE(1, e + 4); cab.writeUInt16LE(32, e + 6);
    cab.writeUInt32LE(img.length, e + 8); cab.writeUInt32LE(desde, e + 12);
    desde += img.length;
  });
  return Buffer.concat([cab, ...imgs]);
}

mkdirSync(join(RAIZ, 'build'), { recursive: true });
writeFileSync(join(RAIZ, 'build', 'icon.png'), png(512, dibujar(512)));
writeFileSync(join(RAIZ, 'build', 'icon.ico'), ico([16, 20, 24, 32, 40, 48, 64, 256]));

// El splash: la misma grilla, como SVG estático. Las clases son ranuras (ver paletas.css).
let svg = '';
for (const [letra, ranura] of Object.entries(marca.tinta)) {
  marca.filas.forEach((fila, y) => {
    for (const m of fila.matchAll(new RegExp(`${letra}+`, 'g'))) svg += `<rect class="${ranura}" x="${m.index}" y="${y}" width="${m[0].length}" height="1"/>`;
  });
}
const bloque = `<!-- marca:inicio (generado por tools/marca.mjs) -->\n    <svg viewBox="0 0 16 16" width="16" height="16" shape-rendering="crispEdges">${svg}</svg>\n    <!-- marca:fin -->`;
const html = readFileSync(HTML, 'utf8');
if (!/<!-- marca:inicio[\s\S]*?marca:fin -->/.test(html)) throw new Error('index.html no tiene las marcas del splash');
writeFileSync(HTML, html.replace(/<!-- marca:inicio[\s\S]*?marca:fin -->/, bloque));

console.log('build/icon.png, build/icon.ico y el splash de index.html');
