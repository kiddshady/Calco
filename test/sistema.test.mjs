/* ═══════════════════════════════════════════════════════════════════════════
   Las reglas del medio, verificadas contra el disco.

   Pyrite se sostiene en unas pocas prohibiciones (nada de opacidad, nada de
   colores sueltos, nada de esquinas redondeadas) y en que lo generado esté al
   día con sus masters. Ninguna de las dos cosas se ve mirando la app: una
   regla rota aparece semanas después como un borde borroso o un color que no
   cambia con la paleta. Por eso se miran acá, archivo por archivo.
   ═══════════════════════════════════════════════════════════════════════════ */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { leer, css, RANURAS } from '../tools/paletas.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const leerTexto = (...p) => fs.readFileSync(path.join(RAIZ, ...p), 'utf8');

let pass = 0; let fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log(`  ok   ${n}`); } else { fail++; console.log(`  FALLA ${n} ${x}`); } };

console.log('\n1. Paletas');
const datos = leer();
ok('paletas.css está al día con src/paletas.json', leerTexto('renderer', 'css', 'paletas.css') === css(datos),
  '→ corré: node tools/paletas.mjs');

const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Texto sobre el fondo donde de verdad se usa. El gris de los rótulos (n6) es el que
// siempre queda corto: sobre un panel (n3) tiene que seguir leyéndose.
const PARES = [['n6', 'n1'], ['n6', 'n2'], ['n6', 'n3'], ['n7', 'n3'], ['n7', 'n4'], ['n8', 'n4'],
  ['n0', 'a2'], ['n0', 'r2'], ['a3', 'n1'], ['a3', 'n2']];
for (const [nombre, p] of Object.entries(datos.paletas)) {
  const cortos = PARES.map(([a, b]) => [a, b, contraste(p[a], p[b])]).filter(([, , c]) => c < 4.5);
  ok(`${nombre}: todo el texto llega a 4,5:1`, cortos.length === 0, cortos.map(([a, b, c]) => `${a}/${b} ${c.toFixed(2)}`).join(' · '));
}

console.log('\n2. El color sale solo de las ranuras');
const HOJAS = ['pyrite.css', 'shell.css', 'app.css'];
for (const hoja of HOJAS) {
  const texto = leerTexto('renderer', 'css', hoja).replace(/\/\*[\s\S]*?\*\//g, '');
  const sueltos = texto.match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/gi) || [];
  ok(`${hoja}: ningún color literal`, sueltos.length === 0, sueltos.slice(0, 4).join(' '));
  const usadas = [...texto.matchAll(/var\(--([narei]\d)\b/g)].map((m) => m[1]).filter((r) => !RANURAS.includes(r));
  ok(`${hoja}: no nombra ranuras que no existen`, usadas.length === 0, [...new Set(usadas)].join(' '));
}
ok('main.cjs no guarda ningún hex: el fondo sale del JSON', !/#[0-9a-f]{6}\b/i.test(leerTexto('main.cjs').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
ok('index.html tampoco', !/#[0-9a-f]{6}\b/i.test(leerTexto('renderer', 'index.html')));

console.log('\n3. Lo que el pixel art no admite');
const PROHIBIDO = [
  [/\bopacity\s*:/i, 'opacity (los fundidos son tramas)'],
  [/border-radius/i, 'border-radius (las esquinas son escalonadas)'],
  [/\bblur\(/i, 'blur'],
  [/backdrop-filter/i, 'backdrop-filter'],
  [/text-shadow/i, 'text-shadow'],
];
for (const hoja of HOJAS) {
  const texto = leerTexto('renderer', 'css', hoja).replace(/\/\*[\s\S]*?\*\//g, '');
  const rotas = PROHIBIDO.filter(([re]) => re.test(texto)).map(([, n]) => n);
  ok(`${hoja}: sin opacidad, radios ni desenfoques`, rotas.length === 0, rotas.join(' · '));
  // Una sombra con desenfoque (tercer valor distinto de 0) deja píxeles a medio tono.
  const borrosas = [...texto.matchAll(/box-shadow\s*:([^;]+);/g)].flatMap((m) => m[1].split(/,(?![^(]*\))/))
    .filter((s) => { const n = s.match(/-?\d+(?:\.\d+)?px|\b0\b/g) || []; return n.length >= 3 && !/^0(px)?$/.test(n[2]); });
  ok(`${hoja}: todas las sombras son duras`, borrosas.length === 0, borrosas.slice(0, 2).join(' | '));
}
// Cero emojis y cero glifos usados como íconos: todo símbolo es una grilla.
const GLIFOS = /[←-⇿⌀-⏿■-➿⬀-⯿]|[\u{1f000}-\u{1faff}]/u;
for (const archivo of ['index.html', 'js/app.js', 'js/lienzo.js', 'js/actualizar.js', 'js/recorte.js', 'js/pyrite.js', 'js/router.js']) {
  const sinComentarios = leerTexto('renderer', ...archivo.split('/')).replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|\/\/.*$/gm, '');
  const hallado = sinComentarios.match(GLIFOS);
  ok(`${archivo}: sin emojis ni glifos de ícono`, !hallado, hallado ? `«${hallado[0]}»` : '');
}

// La trama de la titlebar en un ::after hereda su zona de arrastre y, por ir después de los
// controles, le tapa a Windows el no-drag de los botones: minimizar, maximizar y cerrar no andan.
const shellCss = leerTexto('renderer', 'css', 'shell.css').replace(/\/\*[\s\S]*?\*\//g, '');
ok('shell.css: nada dibujado en .py-titlebar::after (taparía los botones de la ventana)', !/\.py-titlebar::after/.test(shellCss));

console.log('\n4. La fuente');
const ttfAntes = ['Regular', 'Bold'].map((c) => fs.readFileSync(path.join(RAIZ, 'renderer', 'fonts', `Pyrite-${c}.ttf`)));
const corrida = spawnSync(process.execPath, [path.join(RAIZ, 'tools', 'font.mjs')], { encoding: 'utf8' });
ok('tools/font.mjs corre sin errores (las grillas de glifos.txt son válidas)', corrida.status === 0, corrida.stderr.split('\n')[0]);
const ttfDespues = ['Regular', 'Bold'].map((c) => fs.readFileSync(path.join(RAIZ, 'renderer', 'fonts', `Pyrite-${c}.ttf`)));
ok('los .ttf del repo son los que salen de glifos.txt', ttfAntes.every((b, i) => b.equals(ttfDespues[i])), '→ corré: node tools/font.mjs');
// Sin la tabla COLR, Windows le pone un halo de ClearType a cada letra.
ok('llevan la tabla COLR', ttfDespues.every((b) => b.includes(Buffer.from('COLR'))));
const fuentesCss = leerTexto('renderer', 'css', 'fonts.css');
const rutas = [...fuentesCss.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]);
ok('fonts.css apunta a archivos que existen', rutas.length === 2 && rutas.every((r) => fs.existsSync(path.join(RAIZ, 'renderer', 'css', r))), rutas.join(' '));

console.log('\n5. La marca');
const html = leerTexto('renderer', 'index.html');
const splash = html.match(/<!-- marca:inicio[\s\S]*?marca:fin -->/)?.[0] || '';
const { default: marca } = await import('data:text/javascript,' + encodeURIComponent(leerTexto('renderer', 'js', 'marca.js')));
const pixeles = marca.filas.join('').split('').filter((c) => marca.tinta[c]).length;
const pintados = [...splash.matchAll(/width="(\d+)" height="1"/g)].reduce((n, m) => n + Number(m[1]), 0);
ok('el splash de index.html dibuja la misma grilla que marca.js', pixeles > 0 && pixeles === pintados, `${pintados} de ${pixeles} → corré: node tools/marca.mjs`);
ok('build/icon.ico y build/icon.png existen', fs.existsSync(path.join(RAIZ, 'build', 'icon.ico')) && fs.existsSync(path.join(RAIZ, 'build', 'icon.png')));

console.log(`\n═══ ${pass} ok · ${fail} fallas ═══`);
process.exit(fail ? 1 : 0);
