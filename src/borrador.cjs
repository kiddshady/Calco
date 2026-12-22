'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   CALCO — la story a medio armar, en el disco
   Una carpeta, `borrador/`, con escena.json (qué hay y dónde) y un archivo por
   imagen (`<id>.img`, los bytes tal como entraron). Las imágenes se escriben una
   sola vez: mover un meme reescribe solo el JSON.

   El orden es lo que la hace segura: primero las imágenes nuevas, después la
   escena que las nombra, y recién ahí se borran las que ya no usa nadie. Un corte
   en cualquier punto deja la escena anterior, entera.

   `abriendo` es la salida de emergencia: si la app se cae cada vez que abre este
   borrador, a la tercera se lo aparta y Calco arranca con el lienzo vacío.
   ═══════════════════════════════════════════════════════════════════════════ */

const fsp = require('fs/promises');
const path = require('path');
const store = require('./store.cjs');

const DIR = path.join(store.ROOT, 'borrador');
const ESCENA = path.join(DIR, 'escena.json');
const ABRIENDO = path.join(DIR, 'abriendo');
const INTENTOS = 2;

const deImagen = (id) => path.join(DIR, `${store.assertId(id)}.img`);

async function imagen(id, bytes) {
  const file = deImagen(id);
  const buf = Buffer.from(bytes);
  if (!buf.length) throw new Error('la imagen llegó vacía');
  await fsp.mkdir(DIR, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    await fsp.writeFile(tmp, buf);
    await fsp.rename(tmp, file);
  } catch (err) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
  return true;
}

async function guardar(escena) {
  if (!escena || !Array.isArray(escena.capas) || !Array.isArray(escena.imagenes)) throw new Error('escena inválida');
  const quedan = new Set(escena.imagenes.map((id) => path.basename(deImagen(id))));
  await store.writeJSON(ESCENA, escena);
  await firme();
  for (const f of await fsp.readdir(DIR)) {
    if ((f.endsWith('.img') || f.endsWith('.tmp')) && !quedan.has(f)) await fsp.rm(path.join(DIR, f), { force: true }).catch(() => {});
  }
  return true;
}

/** La escena con los bytes de sus imágenes, o null si no hay nada guardado. */
async function leer() {
  const escena = await store.readJSON(ESCENA, null);
  if (!escena) return null;
  const veces = Number(await fsp.readFile(ABRIENDO, 'utf8').catch(() => 0)) || 0;
  if (veces >= INTENTOS) throw new Error('Calco se cerró las últimas veces que la abrió');
  await fsp.writeFile(ABRIENDO, String(veces + 1));
  const imagenes = [];
  for (const id of escena.imagenes || []) imagenes.push({ id, bytes: await fsp.readFile(deImagen(id)) });
  return { escena, imagenes };
}

/** Se abrió bien: la cuenta de intentos vuelve a cero. */
const firme = () => fsp.rm(ABRIENDO, { force: true }).then(() => true);

const borrar = () => fsp.rm(DIR, { recursive: true, force: true }).then(() => true);

/** No se pudo abrir: se corre a un costado, sin borrarlo. Devuelve cómo quedó. */
async function apartar() {
  const a = `${DIR}-roto-${Date.now()}`;
  await fsp.rename(DIR, a);
  await fsp.rm(path.join(a, 'abriendo'), { force: true }).catch(() => {});
  return path.basename(a);
}

module.exports = { DIR, imagen, guardar, leer, firme, borrar, apartar };
