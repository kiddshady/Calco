/* ═══════════════════════════════════════════════════════════════════════════
   CALCO — la story a medio armar (el disco es de src/borrador.cjs)
   Acá se pasa de la escena, que tiene imágenes vivas, a algo que se puede
   escribir: cada imagen lleva un id y sus bytes. Una foto que entró guarda los
   mismos bytes con los que llegó; una recortada se escribe como PNG.
   ═══════════════════════════════════════════════════════════════════════════ */

const api = window.pyrite.borrador;
const fichas = new WeakMap();   // imagen → { id, blob: promesa }
let enDisco = new Set();
let serie = 0;
const sesion = Date.now().toString(36);

/** Anota de dónde salió una imagen: con eso no hay que volver a comprimirla. */
export function recordar(bmp, blob, id = `${sesion}-${++serie}`) {
  const f = { id, blob: Promise.resolve(blob) };
  fichas.set(bmp, f);
  return f;
}

function ficha(bmp) {
  const hay = fichas.get(bmp);
  if (hay) return hay;
  // La copia se hace ya: la imagen se puede cerrar mientras se comprime.
  const l = new OffscreenCanvas(bmp.width, bmp.height);
  l.getContext('2d').drawImage(bmp, 0, 0);
  const f = recordar(bmp, l.convertToBlob());
  f.blob.catch(() => fichas.delete(bmp));   // falló: la próxima vez se intenta de nuevo
  return f;
}

async function escribir(e) {
  if (!e) { await api.borrar(); enDisco = new Set(); return; }
  const usadas = new Map();
  const conId = (o) => { const f = ficha(o.bmp); usadas.set(f.id, f); return { ...o, bmp: f.id }; };
  const escena = {
    ...e,
    fondo: e.fondo && conId(e.fondo),
    capas: e.capas.map((c) => (c.bmp ? { ...conId(c), origen: c.origen ? conId(c.origen) : null } : { ...c })),
  };
  for (const [id, f] of usadas) {
    if (enDisco.has(id)) continue;
    await api.imagen(id, new Uint8Array(await (await f.blob).arrayBuffer()));
    enDisco.add(id);
  }
  await api.guardar({ ...escena, imagenes: [...usadas.keys()] });
  enDisco = new Set(usadas.keys());
}

/* De a uno: si llega otro mientras se escribe, se hace después, con lo último. */
let cola = Promise.resolve();
export function guardar(e) {
  const tarea = cola.then(() => escribir(e));
  cola = tarea.catch(() => {});
  return tarea;
}

/** Lo que se esté escribiendo ahora, terminado. */
export const enCurso = () => cola;

/** La escena guardada, con sus imágenes vivas otra vez. null = no había nada. */
export async function leer() {
  const r = await api.leer();
  if (!r) return null;
  const vivas = new Map();
  await Promise.all(r.imagenes.map(async ({ id, bytes }) => {
    const blob = new Blob([bytes]);
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    recordar(bmp, blob, id);
    vivas.set(id, bmp);
  }));
  const con = (o) => {
    if (!vivas.has(o.bmp)) throw new Error('falta una imagen');
    return { ...o, bmp: vivas.get(o.bmp) };
  };
  const { fondo, capas } = r.escena;
  const e = { ...r.escena, fondo: fondo && con(fondo), capas: capas.map((c) => (c.bmp ? { ...con(c), origen: c.origen ? con(c.origen) : null } : c)) };
  enDisco = new Set(vivas.keys());
  return e;
}

export const firme = () => api.firme();
export const apartar = () => api.apartar();
