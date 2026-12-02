// Pyrite — las paletas viven en src/paletas.json. De ahí salen renderer/css/paletas.css
// (lo que ve el renderer) y el fondo de la ventana (lo lee main.cjs directo del JSON).
//
//   node tools/paletas.mjs                      regenera el CSS
//   node tools/paletas.mjs --por-defecto NOMBRE cambia la paleta con la que nace la app
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const JSON_PALETAS = join(RAIZ, 'src', 'paletas.json');
const CSS_PALETAS = join(RAIZ, 'renderer', 'css', 'paletas.css');

export const RANURAS = ['n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'a0', 'a1', 'a2', 'a3', 'a4',
  'r1', 'r2', 'r3', 'e1', 'e2', 'e3', 'i1', 'i2', 'i3'];

export function leer() {
  const datos = JSON.parse(readFileSync(JSON_PALETAS, 'utf8'));
  for (const [nombre, p] of Object.entries(datos.paletas)) {
    for (const r of RANURAS) {
      if (!/^#[0-9a-f]{6}$/.test(p[r] || '')) throw new Error(`paleta «${nombre}»: la ranura ${r} no es un hex de 6 dígitos`);
    }
    const sobran = Object.keys(p).filter(k => !RANURAS.includes(k));
    if (sobran.length) throw new Error(`paleta «${nombre}»: ranuras desconocidas ${sobran.join(', ')}`);
  }
  if (!datos.paletas[datos.porDefecto]) throw new Error(`la paleta por defecto «${datos.porDefecto}» no existe`);
  return datos;
}

export function css(datos) {
  const bloque = p => RANURAS.map(r => `--${r}: ${p[r]};`).join(' ');
  const lineas = ['/* Generado por tools/paletas.mjs desde src/paletas.json. No editar a mano. */', ''];
  for (const [nombre, p] of Object.entries(datos.paletas)) {
    const sel = nombre === datos.porDefecto ? `:root, :root[data-pal="${nombre}"]` : `:root[data-pal="${nombre}"]`;
    lineas.push(`${sel} { ${bloque(p)} }`);
  }
  lineas.push('', '/* Tinta de los íconos de varios tonos: cada clase es una ranura. */');
  lineas.push(RANURAS.map(r => `.py-pix .${r} { fill: var(--${r}); }`).join('\n'));
  return lineas.join('\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const datos = leer();
  const i = process.argv.indexOf('--por-defecto');
  if (i > 0) {
    const nombre = process.argv[i + 1];
    if (!datos.paletas[nombre]) {
      console.error(`No existe la paleta «${nombre}». Hay: ${Object.keys(datos.paletas).join(', ')}`);
      process.exit(1);
    }
    datos.porDefecto = nombre;
    const texto = readFileSync(JSON_PALETAS, 'utf8').replace(/"porDefecto":\s*"[^"]*"/, `"porDefecto": "${nombre}"`);
    writeFileSync(JSON_PALETAS, texto);
  }
  writeFileSync(CSS_PALETAS, css(datos));
  console.log(`paletas.css: ${Object.keys(datos.paletas).join(', ')} (por defecto: ${datos.porDefecto})`);
}
