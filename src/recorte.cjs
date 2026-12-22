'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   CALCO — quitar el fondo con IA, en la PC

   El modelo es BiRefNet lite (MIT), en fp16: 115 MB que NO viajan en el
   instalador. Se bajan la primera vez que alguien toca «Quitar fondo», de una
   versión fija de Hugging Face, y se verifican con su sha256 antes de usarse.
   Corre con onnxruntime-node: primero en la placa (DirectML) y, si no se
   puede, en el procesador. En la 3060 tarda ~3 s; en el procesador, ~9.

   Este módulo no sabe de imágenes: recibe la foto ya llevada a 1024×1024 en
   RGBA (eso lo hace el renderer con un canvas, que lo hace mejor) y devuelve
   la máscara: 1024×1024 bytes, 255 = lo que queda.
   ═══════════════════════════════════════════════════════════════════════════ */

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const store = require('./store.cjs');

const MODELO = {
  archivo: 'birefnet-lite-fp16.onnx',
  url: 'https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model_fp16.onnx',
  bytes: 114538221,
  sha256: 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402',
};
const LADO = 1024;
const MEDIA = [0.485, 0.456, 0.406];
const DESVIO = [0.229, 0.224, 0.225];

/** Dónde vive el modelo. CALCO_MODELOS lo desvía (el humo usa el del repo y no baja nada). */
const carpeta = () => process.env.CALCO_MODELOS || path.join(store.ROOT, 'modelos');
const ruta = () => path.join(carpeta(), MODELO.archivo);

function listo() {
  try { return fs.statSync(ruta()).size === MODELO.bytes; } catch { return false; }
}

/* ── Bajar el modelo ────────────────────────────────────────────────────────
   A un .part, con el hash calculado mientras llega, y recién verificado se
   renombra: un corte a mitad nunca deja un modelo roto con el nombre bueno. */

let bajando = null;
function bajar(alAvanzar = () => {}) {
  if (listo()) return Promise.resolve(true);
  if (bajando) return bajando;
  bajando = (async () => {
    const { net } = require('electron');
    await fsp.mkdir(carpeta(), { recursive: true });
    const parte = `${ruta()}.part`;
    const res = await net.fetch(MODELO.url);
    if (!res.ok) throw new Error(`Hugging Face contestó ${res.status}`);
    const hash = crypto.createHash('sha256');
    const salida = fs.createWriteStream(parte);
    let llegaron = 0, ultimo = 0;
    // Un disco lleno llega por acá, no por write(): sin escucharlo tiraba la app abajo.
    const roto = new Promise((_, x) => salida.once('error', x));
    roto.catch(() => {});
    try {
      const lector = res.body.getReader();
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        hash.update(value);
        llegaron += value.length;
        if (!salida.write(value)) await Promise.race([roto, new Promise((r) => salida.once('drain', r))]);
        const pct = Math.floor((llegaron / MODELO.bytes) * 100);
        if (pct !== ultimo) { ultimo = pct; alAvanzar(pct); }
      }
      await Promise.race([roto, new Promise((r, x) => salida.end((e) => (e ? x(e) : r())))]);
    } catch (err) {
      if (!salida.closed) await new Promise((r) => { salida.once('close', r); salida.destroy(); });
      await fsp.rm(parte, { force: true }).catch(() => {});
      throw err.code === 'ENOSPC' ? new Error('no queda lugar en el disco') : err;
    }
    if (llegaron !== MODELO.bytes || hash.digest('hex') !== MODELO.sha256) {
      await fsp.rm(parte, { force: true });
      throw new Error('el modelo llegó incompleto o distinto, probá de nuevo');
    }
    await fsp.rename(parte, ruta());
    return true;
  })().finally(() => { bajando = null; });
  return bajando;
}

/* ── La sesión ──────────────────────────────────────────────────────────────
   Cargarla tarda unos segundos y ocupa memoria de la placa: se arma con el
   primer recorte y se suelta tras dos minutos sin uso. */

let sesion = null, dispositivo = null, soltarT = null;
async function abrir() {
  if (sesion) return sesion;
  const ort = require('onnxruntime-node');
  for (const ep of ['dml', 'cpu']) {
    try {
      sesion = await ort.InferenceSession.create(ruta(), { executionProviders: [ep], logSeverityLevel: 3 });
      dispositivo = ep === 'dml' ? 'placa' : 'procesador';
      return sesion;
    } catch (err) {
      if (ep === 'cpu') throw err;
    }
  }
  return sesion;
}
function soltarLuego() {
  clearTimeout(soltarT);
  soltarT = setTimeout(() => {
    const s = sesion;
    sesion = null;
    s?.release().catch(() => {});
  }, 2 * 60 * 1000);
}

/* De a uno: dos recortes a la vez pelearían por la placa y no ganarían nada. */
let cola = Promise.resolve();
function recortar(rgba) {
  const tarea = cola.then(async () => {
    if (!listo()) throw new Error('falta bajar el modelo');
    const px = new Uint8Array(rgba.buffer ?? rgba, rgba.byteOffset ?? 0, rgba.byteLength ?? rgba.length);
    if (px.length !== LADO * LADO * 4) throw new Error('la imagen tiene que llegar en 1024×1024');
    const ort = require('onnxruntime-node');
    const n = LADO * LADO, t = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) t[c * n + i] = (px[i * 4 + c] / 255 - MEDIA[c]) / DESVIO[c];
    }
    // La cuenta para soltarla se frena mientras trabaja: si no, un recorte que
    // empezaba justo antes de los dos minutos se quedaba sin sesión.
    clearTimeout(soltarT);
    let s, out;
    try {
      s = await abrir();
      out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, LADO, LADO]) });
    } finally { soltarLuego(); }
    const logits = out[s.outputNames[0]].data;
    const mascara = new Uint8Array(n);
    for (let i = 0; i < n; i++) mascara[i] = Math.round(255 / (1 + Math.exp(-logits[i])));
    return { mascara, dispositivo };
  });
  cola = tarea.catch(() => {});
  return tarea;
}

module.exports = { MODELO, LADO, listo, bajar, recortar, estado: () => ({ listo: listo(), bajando: !!bajando, megas: Math.round(MODELO.bytes / 1e6) }) };
