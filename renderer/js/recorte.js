/* ═══════════════════════════════════════════════════════════════════════════
   CALCO — quitarle el fondo a un meme
   Tres herramientas que terminan igual: una imagen con transparencia que se
   recorta a lo que quedó y reemplaza a la de la capa.

   · La IA (src/recorte.cjs, en el proceso principal) devuelve una máscara de
     1024×1024; acá se estira al tamaño de la imagen y se usa de alfa.
   · La varita borra la zona del color donde se hizo clic: la continua, o con
     Shift la de toda la imagen.
   · La goma borra a mano alzada, y también al revés: devuelve lo borrado.

   Nunca se re-muestrea: un recorte solo achica el lienzo de la imagen. Así la
   capa guarda el original (`origen`) y dónde cae lo actual adentro de él, y
   «Volver al original» lo devuelve exacto, en su lugar.
   ═══════════════════════════════════════════════════════════════════════════ */

import { caja, local, radioImagen } from './lienzo.js';

const LADO = 1024;
const rad = (g) => (g * Math.PI) / 180;

/**
 * Los cambios de una capa cuya imagen pasa a ser `bmp` (iw×ih). `dd` es cuánto se
 * corre el centro de la imagen nueva respecto del de la vieja, en píxeles de imagen.
 * La escala no cambia: la capa sigue midiendo lo mismo por píxel, y el contenido no se mueve.
 */
function reencuadre(c, { bmp, iw, ih, dd }) {
  const esc = c.ancho / c.iw;
  const nueva = { ...c, bmp, iw, ih, ancho: Math.max(1, iw * esc) };
  const v = caja(c), n = caja(nueva);
  // El centro de la imagen, medido desde el centro de la caja (cambia con los marcos).
  const ox = v.cx + v.cw / 2 + dd[0] * esc - (n.cx + n.cw / 2);
  const oy = v.cy + v.ch / 2 + dd[1] * esc - (n.cy + n.ch / 2);
  const co = Math.cos(rad(c.rot)), si = Math.sin(rad(c.rot));
  return { bmp, iw, ih, ancho: nueva.ancho, x: c.x + ox * co - oy * si, y: c.y + ox * si + oy * co };
}

/**
 * Recorta `lienzo` (del tamaño de la imagen de la capa) a lo que no es transparente. null = no quedó nada.
 * `muestra` es el mismo dibujo más chico: con ella se mide sin leer la imagen entera, que con 12
 * megapíxeles frena. El corte queda a un par de píxeles de lo justo, siempre del lado de afuera.
 */
function aplicar(c, lienzo, muestra = lienzo) {
  const W0 = lienzo.width, H0 = lienzo.height, w = muestra.width, h = muestra.height;
  const d = muestra.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  if (muestra !== lienzo) {
    const fx = W0 / w, fy = H0 / h;
    x0 = Math.max(0, Math.floor((x0 - 1) * fx)); x1 = Math.min(W0, Math.ceil((x1 + 2) * fx)) - 1;
    y0 = Math.max(0, Math.floor((y0 - 1) * fy)); y1 = Math.min(H0, Math.ceil((y1 + 2) * fy)) - 1;
  }
  const iw = x1 - x0 + 1, ih = y1 - y0 + 1;
  // Sin await: la goma puede empezar otro trazo en el cuadro siguiente.
  const justo = new OffscreenCanvas(iw, ih);
  justo.getContext('2d').drawImage(lienzo, -x0, -y0);
  const bmp = justo.transferToImageBitmap();
  const origen = c.origen || { bmp: c.bmp, iw: c.iw, ih: c.ih, bx: 0, by: 0 };
  return {
    ...reencuadre(c, { bmp, iw, ih, dd: [x0 + iw / 2 - W0 / 2, y0 + ih / 2 - H0 / 2] }),
    recortado: true,
    origen: { ...origen, bx: origen.bx + x0, by: origen.by + y0 },
  };
}

/** La imagen de la capa en un lienzo propio, para leerla y escribirla. */
function lienzoDe(c) {
  const l = new OffscreenCanvas(c.iw, c.ih);
  l.getContext('2d', { willReadFrequently: true }).drawImage(c.bmp, 0, 0);
  return l;
}

/** Quita el fondo con la IA. `correr` manda el RGBA de 1024×1024 al proceso principal. */
export async function conIA(c, correr) {
  const chico = new OffscreenCanvas(LADO, LADO);
  const g = chico.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(c.bmp, 0, 0, LADO, LADO);
  const { mascara, dispositivo } = await correr(g.getImageData(0, 0, LADO, LADO).data);

  const m = new OffscreenCanvas(LADO, LADO);
  const mg = m.getContext('2d');
  const datos = mg.createImageData(LADO, LADO);
  for (let i = 0; i < mascara.length; i++) datos.data[i * 4 + 3] = mascara[i];
  mg.putImageData(datos, 0, 0);

  const salida = lienzoDe(c);
  const sg = salida.getContext('2d');
  sg.globalCompositeOperation = 'destination-in';
  sg.imageSmoothingQuality = 'high';
  sg.drawImage(m, 0, 0, c.iw, c.ih);
  return { cambios: aplicar(c, salida), dispositivo };
}

/** Del punto del documento al píxel de la imagen de la capa. null = cae afuera de la imagen. */
export function pixelDe(c, lx, ly) {
  const m = caja(c);
  const ix = Math.floor(((lx - m.cx) / m.cw) * c.iw), iy = Math.floor(((ly - m.cy) / m.ch) * c.ih);
  return ix >= 0 && iy >= 0 && ix < c.iw && iy < c.ih ? [ix, iy] : null;
}

/**
 * La varita: borra los píxeles del color de (ix, iy), con `tol` de 0 a 100 de diferencia
 * por canal. Por defecto la zona continua; con `todo`, ese color en toda la imagen. El
 * borde de lo borrado queda a media transparencia si se parece, para no dejar un halo.
 */
export async function varita(c, ix, iy, tol, todo = false) {
  const l = lienzoDe(c);
  const g = l.getContext('2d', { willReadFrequently: true });
  const img = g.getImageData(0, 0, c.iw, c.ih);
  const d = img.data, w = c.iw, h = c.ih;
  const i0 = (iy * w + ix) * 4;
  if (d[i0 + 3] === 0) return { cambios: null, borrados: 0 };
  const r0 = d[i0], g0 = d[i0 + 1], b0 = d[i0 + 2];
  const lim = Math.round(tol * 2.55);
  const dist = (i) => Math.max(Math.abs(d[i] - r0), Math.abs(d[i + 1] - g0), Math.abs(d[i + 2] - b0));
  const igual = (i) => d[i + 3] > 0 && dist(i) <= lim;

  const marca = new Uint8Array(w * h);
  let borrados = 0;
  if (todo) {
    for (let p = 0; p < w * h; p++) if (igual(p * 4)) { marca[p] = 1; borrados++; }
  } else {
    const pila = [iy * w + ix];
    marca[iy * w + ix] = 1;
    while (pila.length) {
      const p = pila.pop();
      borrados++;
      const x = p % w, y = (p - x) / w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q >= 0 && !marca[q] && igual(q * 4)) { marca[q] = 1; pila.push(q); }
      }
    }
  }
  for (let p = 0; p < w * h; p++) {
    if (marca[p]) { d[p * 4 + 3] = 0; continue; }
    // El borde: un vecino borrado y un color parecido (el antialias del fondo viejo).
    const x = p % w;
    const vecino = (x > 0 && marca[p - 1]) || (x < w - 1 && marca[p + 1]) || (p >= w && marca[p - w]) || (p < w * (h - 1) && marca[p + w]);
    if (vecino && dist(p * 4) <= lim * 2 + 24) d[p * 4 + 3] = Math.round(d[p * 4 + 3] * 0.45);
  }
  g.putImageData(img, 0, 0);
  return { cambios: aplicar(c, l), borrados };
}

const MUESTRA = 1600;

/** Dibuja `bmp` (w×h) con las esquinas redondeadas a `r`. */
function conEsquinas(g, bmp, w, h, r) {
  g.save();
  if (r > 0) { g.beginPath(); g.roundRect(0, 0, w, h, Math.min(r, w / 2, h / 2)); g.clip(); }
  g.drawImage(bmp, 0, 0);
  g.restore();
}

/**
 * Un trazo de la goma sobre la capa `c`. `radio` va en píxeles del documento y `suavidad` de 0 a 100.
 *
 *   t.hasta(px, py)  lleva la goma hasta ese punto. La primera vez que toca la imagen devuelve los
 *                    cambios para la capa, que pasa a mostrar el trazo en vivo; después, null.
 *   t.cerrar()       los cambios finales, recortados a lo que quedó. null = no quedó nada.
 *   t.toco           si llegó a tocar la imagen.
 *
 * Borrar trabaja sobre la imagen actual. Recuperar, sobre el cuadro entero del original, porque
 * lo borrado puede estar afuera de lo que quedó.
 *
 * Una foto grande se borra en dos lienzos a la vez: el de verdad, a resolución completa, y una
 * muestra de hasta 1600 de lado, que es la que se ve durante el trazo (con 12 megapíxeles, la
 * sombra desenfocada tardaba 100 ms por cuadro). Ninguno es `willReadFrequently`: viven
 * en la placa, y se lee una sola vez, al cerrar.
 */
export function goma(c, { recuperar, radio, suavidad }) {
  const esc = c.ancho / c.iw;
  // Las esquinas redondeadas quedan hechas en la imagen (ver radioImagen), y `r` las recuerda para recuperar.
  const o = c.origen || { bmp: c.bmp, iw: c.iw, ih: c.ih, bx: 0, by: 0, r: radioImagen(c) / esc };
  const base = recuperar
    ? { ...c, ...aOriginal(c, o), recortado: true, origen: { ...o, bx: 0, by: 0 } }
    : { ...c, recortado: true, origen: o };
  const m = caja(base), w = base.iw, h = base.ih;
  const R = Math.max(0.5, radio / esc), s = suavidad / 100;
  // El centro es parejo y el borde cae hasta cero. Aun dura, deja un píxel de borde: sin él, dentado.
  const centro = Math.max(0, Math.min(R * (1 - s), R - 1));
  const paso = Math.max(0.5, R * (0.08 + 0.17 * s));
  let lienzo = null, muestra = null, ux = null, uy = null;

  /** Un lienzo con la imagen a escala `f` y la función que le apoya la goma, en píxeles de la imagen. */
  function mesa(f) {
    const mw = Math.max(1, Math.round(w * f)), mh = Math.max(1, Math.round(h * f)), r = R * f;
    const l = new OffscreenCanvas(mw, mh), g = l.getContext('2d');
    const pincel = (ctx, x, y) => {
      const d = ctx.createRadialGradient(x, y, centro * f, x, y, r);
      for (const [en, alfa] of [[0, 1], [0.25, 0.85], [0.5, 0.5], [0.75, 0.15], [1, 0]]) d.addColorStop(en, `rgba(0,0,0,${alfa})`);
      ctx.fillStyle = d;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    g.imageSmoothingQuality = 'high';
    g.save();
    g.scale(mw / w, mh / h);
    if (recuperar) g.drawImage(c.bmp, o.bx, o.by);
    else conEsquinas(g, c.bmp, w, h, c.recortado ? 0 : o.r);
    g.restore();
    if (!recuperar) {
      g.globalCompositeOperation = 'destination-out';
      return { lienzo: l, apoyar: (x, y) => pincel(g, x * f, y * f) };
    }
    const entera = new OffscreenCanvas(mw, mh), eg = entera.getContext('2d');
    eg.imageSmoothingQuality = 'high';
    eg.scale(mw / w, mh / h);
    conEsquinas(eg, o.bmp, w, h, o.r);
    const sello = new OffscreenCanvas(Math.min(mw, Math.ceil(2 * r) + 2), Math.min(mh, Math.ceil(2 * r) + 2)), sg = sello.getContext('2d');
    return {
      lienzo: l,
      // El pedazo del original que cae bajo la goma, con la forma de la goma, encima de lo que hay.
      apoyar(ix, iy) {
        const x = ix * f, y = iy * f;
        const x0 = Math.max(0, Math.min(mw - sello.width, Math.floor(x - r))), y0 = Math.max(0, Math.min(mh - sello.height, Math.floor(y - r)));
        sg.globalCompositeOperation = 'source-over';
        sg.clearRect(0, 0, sello.width, sello.height);
        pincel(sg, x - x0, y - y0);
        sg.globalCompositeOperation = 'source-in';
        sg.drawImage(entera, -x0, -y0);
        g.drawImage(sello, x0, y0);
      },
    };
  }

  /** Apoya la goma en (x, y), en píxeles de la imagen. */
  function apoyar(x, y) {
    if (x + R <= 0 || y + R <= 0 || x - R >= w || y - R >= h) return;
    if (!lienzo) {
      lienzo = mesa(1);
      const f = MUESTRA / Math.max(w, h);
      muestra = f < 1 ? mesa(f) : lienzo;
    }
    lienzo.apoyar(x, y);
    if (muestra !== lienzo) muestra.apoyar(x, y);
  }

  return {
    get toco() { return !!lienzo; },
    hasta(px, py) {
      const antes = lienzo;
      const [lx, ly] = local(base, px, py);
      const x = (lx - m.cx) / esc, y = (ly - m.cy) / esc;
      if (ux === null) { apoyar(x, y); ux = x; uy = y; }
      for (let d = Math.hypot(x - ux, y - uy); d >= paso; d = Math.hypot(x - ux, y - uy)) {
        ux += ((x - ux) / d) * paso; uy += ((y - uy) / d) * paso;
        apoyar(ux, uy);
      }
      if (antes || !lienzo) return null;
      return { bmp: muestra.lienzo, iw: w, ih: h, ancho: base.ancho, x: base.x, y: base.y, recortado: true, origen: base.origen };
    },
    cerrar: () => aplicar(base, lienzo.lienzo, muestra.lienzo),
  };
}

/** El reencuadre que lleva la capa al cuadro entero de su original, sin mover el contenido. */
const aOriginal = (c, o) =>
  reencuadre(c, { bmp: o.bmp, iw: o.iw, ih: o.ih, dd: [o.iw / 2 - (o.bx + c.iw / 2), o.ih / 2 - (o.by + c.ih / 2)] });

/** Devuelve la capa a su imagen de antes de cualquier recorte, en el mismo lugar. */
export function original(c) {
  const o = c.origen;
  if (!o) return null;
  return {
    ...aOriginal(c, o),
    recortado: false,
    origen: null,
  };
}
