'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   PYRITE — puente IPC (heredado de Onyx)
   El renderer no tiene fs, ni require, ni red: `contextIsolation` está activo.
   Todo lo que necesite del sistema pasa por acá, y acá se decide qué se puede
   pedir. Es la superficie de ataque de la app: todo lo que agregues es una
   puerta más.

   Convención: cada handler devuelve {ok:true, data} o {ok:false, error}. El
   preload la desenvuelve y convierte el error en una excepción real, así el
   renderer escribe try/catch normal en vez de chequear banderas.
   ═══════════════════════════════════════════════════════════════════════════ */

const { ipcMain, app, clipboard, ClipboardItem, shell } = require('electron');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { spawn } = require('child_process');
const { fileURLToPath } = require('url');
const store = require('./store.cjs');
const actualizador = require('./actualizador.cjs');
const recorte = require('./recorte.cjs');
const borrador = require('./borrador.cjs');
const PALETAS = require('./paletas.json');

/* Las colecciones que el renderer puede tocar. Es una lista blanca a
   propósito: sin ella, cualquier bug en el renderer puede crear carpetas
   sueltas en tu directorio de datos. Agregá las tuyas acá. */
const COLLECTIONS = [];

function coll(name) {
  if (!COLLECTIONS.includes(name)) throw new Error(`colección no permitida: ${name}`);
  return store.collection(name);
}

/** Envuelve un handler para que un throw viaje como error y no como crash. */
function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      console.error(`[ipc] ${channel}:`, err);
      return { ok: false, error: err?.message || String(err) };
    }
  });
}

function register({ alGuardarAjustes } = {}) {
  handle('app:info', () => ({
    name: app.getName(),
    version: app.getVersion(),
    dataDir: store.ROOT,
    electron: process.versions.electron,
    paletas: Object.keys(PALETAS.paletas),
    paletaPorDefecto: PALETAS.porDefecto,
  }));

  handle('settings:get', () => store.loadSettings());
  // El main también quiere saber: `cerrarAlTray` decide qué hace la X.
  handle('settings:save', async (patch) => {
    const st = await store.saveSettings(patch);
    alGuardarAjustes?.(st);
    return st;
  });

  /* Actualizaciones (src/actualizador.cjs). El estado cambia solo y llega por 'update:cambio'. */
  handle('update:estado', () => actualizador.leer());
  handle('update:buscar', (opts) => actualizador.buscar(opts));
  handle('update:descargar', () => actualizador.descargar());
  handle('update:instalar', () => actualizador.instalar());

  handle('doc:read', (name, fallback = null) => store.doc(name, fallback).read());
  handle('doc:write', (name, data) => store.doc(name).write(data).then(() => true));

  handle('col:list', (name) => coll(name).list());
  handle('col:get', (name, id) => coll(name).get(id));
  handle('col:save', (name, item) => coll(name).save(item));
  handle('col:remove', (name, id) => coll(name).remove(id).then(() => true));
  handle('col:next-id', (name, prefix) => coll(name).nextId(prefix));
}

/* ── Calco: lo que el lienzo necesita del sistema ────────────────────────────
   El renderer arma el JPG o el PNG; acá solo se escribe, se copia o se manda.
   Las imágenes van a Imágenes\Calco con la fecha en el nombre, así nunca se pisan. */

// CALCO_SALIDA es para el humo: que sus pruebas no caigan en tus Imágenes.
const carpetaSalida = () => process.env.CALCO_SALIDA || path.join(app.getPath('pictures'), 'Calco');
// Umbral (la puerta PC ↔ celu) recibe archivos por argumento: la instancia abierta los toma.
const UMBRAL = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Umbral', 'Umbral.exe');

const sello = () => {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

// Un JPG empieza con FF D8 y un PNG con 89 'PNG': lo que llegue de otra cosa no se escribe.
const PNG = [0x89, 0x50, 0x4e, 0x47];
function extension(buf) {
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.length >= 8 && PNG.every((b, i) => buf[i] === b)) return 'png';
  throw new Error('no es un JPG ni un PNG');
}

async function guardar(bytes) {
  const buf = Buffer.from(bytes);
  const ext = extension(buf);
  await fsp.mkdir(carpetaSalida(), { recursive: true });
  let file = path.join(carpetaSalida(), `calco_${sello()}.${ext}`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(carpetaSalida(), `calco_${sello()}_${n}.${ext}`);
  // Al lado y después el nombre bueno: un corte no deja una imagen a medias.
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    await fsp.writeFile(tmp, buf);
    await fsp.rename(tmp, file);
  } catch (err) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
  return file;
}

// Solo se muestran o se mandan archivos que Calco mismo escribió.
function propio(file) {
  const f = path.resolve(String(file || ''));
  if (path.dirname(f) !== carpetaSalida() || !/^calco_[\d_]+\.(jpg|png)$/.test(path.basename(f))) throw new Error('archivo ajeno');
  return f;
}

function registerCalco() {
  handle('calco:guardar', (bytes) => guardar(bytes));
  handle('calco:mostrar', (file) => { shell.showItemInFolder(propio(file)); return true; });
  // La carpeta de salida en el Explorador. Se crea si todavía no se exportó nada.
  handle('calco:carpeta', async () => {
    await fsp.mkdir(carpetaSalida(), { recursive: true });
    const error = await shell.openPath(carpetaSalida());
    if (error) throw new Error(error);
    return true;
  });
  handle('calco:umbral', async (file) => {
    const f = propio(file);
    if (!fs.existsSync(UMBRAL)) throw new Error('no encontré Umbral instalada');
    const p = spawn(UMBRAL, [f], { detached: true, stdio: 'ignore' });
    await new Promise((r, x) => { p.once('spawn', r); p.once('error', x); });
    p.unref();
    return true;
  });
  // Desde Electron 44 el clipboard del main es el de la web: sin readImage ni writeImage.
  handle('calco:copiar', async (bytes) => {
    const png = Buffer.from(bytes);
    if (!png.length) throw new Error('la imagen salió vacía');
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
    return true;
  });
  // Lo que haya copiado: una imagen (ShareX, el navegador, WhatsApp, Win+Shift+S)
  // o archivos copiados en el Explorador, que llegan como text/uri-list.
  handle('calco:portapapeles', async () => {
    const items = await clipboard.read();
    for (const item of items) {
      const tipo = item.types.find((t) => t.startsWith('image/'));
      if (tipo) return [{ tipo, bytes: Buffer.from(await (await item.getType(tipo)).arrayBuffer()) }];
    }
    for (const item of items) {
      if (!item.types.includes('text/uri-list')) continue;
      const lista = await (await item.getType('text/uri-list')).text();
      const rutas = lista.split(/\r?\n/).map((u) => u.trim()).filter((u) => u.startsWith('file:'))
        .map((u) => fileURLToPath(u)).filter((r) => IMAGEN[path.extname(r).toLowerCase()]);
      const salida = [];
      for (const r of rutas.slice(0, 12)) {
        const st = await fsp.stat(r).catch(() => null);
        if (st && st.isFile() && st.size <= 80 * 1024 * 1024) salida.push({ tipo: IMAGEN[path.extname(r).toLowerCase()], bytes: await fsp.readFile(r) });
      }
      return salida;
    }
    return [];
  });
}

const IMAGEN = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.bmp': 'image/bmp', '.avif': 'image/avif' };

/* Quitar el fondo (src/recorte.cjs). La bajada del modelo avisa su avance a la
   ventana que la pidió; por eso este canal no pasa por handle(), que no ve al emisor. */
function registerRecorte() {
  handle('recorte:estado', () => recorte.estado());
  handle('recorte:correr', (rgba) => recorte.recortar(rgba));
  ipcMain.handle('recorte:bajar', async (e) => {
    try {
      await recorte.bajar((pct) => { if (!e.sender.isDestroyed()) e.sender.send('recorte:avance', pct); });
      return { ok: true, data: true };
    } catch (err) {
      console.error('[ipc] recorte:bajar:', err);
      return { ok: false, error: err?.message || String(err) };
    }
  });
}

/* La story a medio armar (src/borrador.cjs). */
function registerBorrador() {
  handle('borrador:leer', () => borrador.leer());
  handle('borrador:imagen', (id, bytes) => borrador.imagen(id, bytes));
  handle('borrador:guardar', (escena) => borrador.guardar(escena));
  handle('borrador:firme', () => borrador.firme());
  handle('borrador:borrar', () => borrador.borrar());
  handle('borrador:apartar', () => borrador.apartar());
}

module.exports = { register: (opts) => { register(opts); registerCalco(); registerRecorte(); registerBorrador(); }, COLLECTIONS };
