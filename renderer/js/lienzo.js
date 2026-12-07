/* ═══════════════════════════════════════════════════════════════════════════
   CALCO — el lienzo
   Una imagen (una story de 1080×1920 de entrada, o el formato que se elija): una
   foto de fondo y encima capas (memes y textos).
   Este archivo no sabe nada de la interfaz: arma la escena, la pinta a la escala
   que le pidan y responde qué hay bajo un punto. La vista previa y el JPG o PNG
   final salen de la MISMA función `pintar()`, así lo que se ve es lo que se exporta.

   Todo se mide en píxeles del documento. La vista previa pinta con un factor
   k = ancho del canvas / W.

   Ojo: esto es contenido, no interfaz. Las reglas de Pyrite (nada de difuso,
   nada de transparencia) son para la UI; la foto y la sombra suave de un meme
   flotante son justamente lo que se quiere.
   ═══════════════════════════════════════════════════════════════════════════ */

/* ── El tamaño del documento ─────────────────────────────────────────────────
   Variable: W, H y compañía son `let` exportados, y los módulos que los importan
   ven siempre el valor vivo (así funcionan los export de ES). Solo fijarTamano()
   los cambia. U es la unidad de las medidas que no son proporcionales al ancho
   (el cuerpo de un texto, la cascada de memes): 1 con el lado corto de 1080. */
export let W = 1080;
export let H = 1920;
// Los márgenes donde se imanta: 6 % del ancho a los costados y 6 % del alto arriba y abajo.
export let MX = Math.round(W * 0.06);
export let MY = Math.round(H * 0.06);
export let U = 1;

export function fijarTamano(w, h) {
  W = w; H = h;
  MX = Math.round(W * 0.06);
  MY = Math.round(H * 0.06);
  U = Math.min(W, H) / 1080;
}

export const FORMATOS = {
  story: { nombre: 'Story', w: 1080, h: 1920, pista: 'Instagram y WhatsApp' },
  post: { nombre: 'Post', w: 1080, h: 1350, pista: 'El post vertical de Instagram' },
  cuadrado: { nombre: 'Cuadrado', w: 1080, h: 1080, pista: 'Un post cuadrado' },
  horizontal: { nombre: 'Horizontal', w: 1920, h: 1080, pista: 'Pantallas y videos' },
  original: { nombre: 'Original', pista: 'El tamaño de la foto de fondo' },
};
export const ORDEN_FORMATOS = ['story', 'post', 'cuadrado', 'horizontal', 'original'];

/* El archivo que sale al exportar. El JPG no sabe de transparencia: lo que no
   tiene foto sale negro. El PNG lo deja transparente, para los recortes. */
export const ARCHIVOS = {
  jpg: { nombre: 'JPG', tipo: 'image/jpeg', calidad: 0.92, pista: 'Lo de atrás sale negro' },
  png: { nombre: 'PNG', tipo: 'image/png', pista: 'Lo de atrás queda transparente' },
};

/** El tamaño que le toca al documento. «Original» sigue a la foto (con el lado largo hasta 4096). */
export function tamanoDe(formato, fondo) {
  if (formato === 'original') {
    if (!fondo) return [FORMATOS.story.w, FORMATOS.story.h];
    const s = Math.min(1, 4096 / Math.max(fondo.iw, fondo.ih));
    return [Math.round(fondo.iw * s), Math.round(fondo.ih * s)];
  }
  const f = FORMATOS[formato] || FORMATOS.story;
  return [f.w, f.h];
}

/* ── Estilos ─────────────────────────────────────────────────────────────────
   Cada uno trae sus valores de entrada para esquinas y sombra (0–60 y 0–100,
   lo que muestran los deslizadores). Después se ajustan a mano por capa. */
export const ESTILOS = {
  flotante: { nombre: 'Flotante', radio: 18, sombra: 55, pista: 'Tarjeta con sombra suave: flota sobre la foto' },
  pegado: { nombre: 'Pegado', radio: 22, sombra: 45, pista: 'Calcomanía con borde blanco y sombra corta' },
  polaroid: { nombre: 'Polaroid', radio: 2, sombra: 50, pista: 'Foto instantánea con el marco ancho abajo' },
  pixel: { nombre: 'Pixel', radio: 16, sombra: 60, pista: 'El meme pixelado, con sombra dura' },
};
export const ORDEN_ESTILOS = ['flotante', 'pegado', 'polaroid', 'pixel'];

const PAPEL = '#f4f1ea';   // el blanco del marco de la polaroid y del borde de la calcomanía
const rad = g => (g * Math.PI) / 180;

/* ── Medidas de una capa ─────────────────────────────────────────────────── */

const medidor = new OffscreenCanvas(1, 1).getContext('2d');

/* ── Texto ───────────────────────────────────────────────────────────────────
   Fuentes que vienen con Windows y, al final, las pixel que trae Calco (renderer/fonts):
   esas se cargan al arrancar (cargarFuentes). `pixel` las dibuja con esquinas rectas;
   `negrita: false` es que no tienen negrita propia, y una sintetizada empasta los píxeles.
   Pyrite, la de la interfaz, no sirve acá: es COLR, y el lienzo no la contornea y la parte en tiras.
   Los estilos de texto son puntos de partida: después cada capa ajusta lo suyo. */
export const FUENTES = {
  impact: { nombre: 'Impact', css: 'Impact, "Arial Black", sans-serif' },
  arialblack: { nombre: 'Arial Black', css: '"Arial Black", Arial, sans-serif' },
  segoeblack: { nombre: 'Segoe Black', css: '"Segoe UI Black", "Segoe UI", sans-serif' },
  arial: { nombre: 'Arial', css: 'Arial, sans-serif' },
  bahnschrift: { nombre: 'Bahnschrift', css: 'Bahnschrift, Arial, sans-serif' },
  comic: { nombre: 'Comic Sans', css: '"Comic Sans MS", cursive' },
  georgia: { nombre: 'Georgia', css: 'Georgia, serif' },
  courier: { nombre: 'Courier', css: '"Courier New", monospace' },
  pressstart: { nombre: 'Press Start', css: '"Press Start 2P", monospace', pixel: true, negrita: false },
  silkscreen: { nombre: 'Silkscreen', css: 'Silkscreen, monospace', pixel: true },
};
const fuenteDe = c => FUENTES[c.fuente] || FUENTES.impact;
export const tieneNegrita = c => fuenteDe(c).negrita !== false;

/** Carga las fuentes pixel: el lienzo no espera a una fuente, la dibuja con la de reemplazo. */
export const cargarFuentes = () => Promise.all(Object.values(FUENTES).filter(f => f.pixel).flatMap(f =>
  [400, 700].filter(p => p === 400 || f.negrita !== false).map(p => document.fonts.load(`${p} 32px ${f.css}`)))).catch(() => {});
export const COLORES = {
  blanco: { nombre: 'Blanco', relleno: '#ffffff', borde: '#000000' },
  amarillo: { nombre: 'Amarillo', relleno: '#ffe01a', borde: '#000000' },
  negro: { nombre: 'Negro', relleno: '#000000', borde: '#ffffff' },
  rosa: { nombre: 'Rosa', relleno: '#ff4fa8', borde: '#000000' },
  cian: { nombre: 'Cian', relleno: '#2fe3ff', borde: '#000000' },
  rojo: { nombre: 'Rojo', relleno: '#ff2b2b', borde: '#ffffff' },
};
// contorno: 0–60 (el deslizador); el trazo mide tam·contorno/300.
export const ESTILOS_TEXTO = {
  meme: { nombre: 'Meme', fuente: 'impact', color: 'blanco', contorno: 48, negrita: false, caja: false, sombra: false },
  subtitulo: { nombre: 'Subtítulo', fuente: 'arial', color: 'amarillo', contorno: 18, negrita: true, caja: false, sombra: true },
  comic: { nombre: 'Comic', fuente: 'comic', color: 'blanco', contorno: 42, negrita: true, caja: false, sombra: false },
  etiqueta: { nombre: 'Etiqueta', fuente: 'arial', color: 'negro', contorno: 0, negrita: true, caja: true, sombra: false },
};
export const ORDEN_TEXTO = ['meme', 'subtitulo', 'comic', 'etiqueta'];

export const fuenteTexto = c =>
  `${c.negrita && tieneNegrita(c) ? 700 : 400} ${Math.round(c.tam)}px ${fuenteDe(c).css}`;
const trazo = c => (c.tam * (c.contorno ?? 48)) / 300;
const colorDe = c => COLORES[c.color] || COLORES.blanco;

/* Un texto recién creado está vacío: en el editor muestra esta pista, a media tinta, y
   en el JPG no sale nada. La caja se mide con la pista para que se pueda agarrar. */
export const PISTA_TEXTO = 'Escribí acá';
const escrito = (c) => (c.texto || '').trim().length > 0;

/* ── Renglones ───────────────────────────────────────────────────────────────
   Cada Enter es un renglón, y además las palabras que no entran en el ancho
   máximo bajan (una palabra sola más ancha se parte por letras). El máximo es
   `anchoTexto`, el que fija la manija del costado; sin él, el 90 % del
   documento, así un texto largo nunca se sale de la imagen. La caja abraza a lo
   escrito: un «NO» no queda en una caja de lado a lado. */
export const anchoMinTexto = c => c.tam * 0.6;

function partirPalabra(palabra, max) {
  const trozos = [];
  let t = '';
  for (const ch of palabra) {
    if (t && medidor.measureText(t + ch).width > max) { trozos.push(t); t = ch; } else t += ch;
  }
  if (t) trozos.push(t);
  return trozos;
}

function renglones(texto, max) {
  const salida = [];
  for (const parrafo of texto.split('\n')) {
    if (!max) { salida.push(parrafo); continue; }
    let linea = '';
    for (const palabra of parrafo.split(/ +/)) {
      const prueba = linea ? `${linea} ${palabra}` : palabra;
      if (medidor.measureText(prueba).width <= max) { linea = prueba; continue; }
      if (linea) salida.push(linea);
      const trozos = medidor.measureText(palabra).width > max ? partirPalabra(palabra, max) : [palabra];
      salida.push(...trozos.slice(0, -1));
      linea = trozos.at(-1) || '';
    }
    salida.push(linea);
  }
  return salida;
}

/** Las medidas del texto: los renglones, el ancho y dónde va la línea de base de cada uno. */
function medirTexto(c) {
  medidor.font = fuenteTexto(c);
  const max = c.anchoTexto || Math.max(anchoMinTexto(c), W * 0.9 - 2 * margenTexto(c).px);
  const lineas = renglones(escrito(c) ? c.texto : PISTA_TEXTO, max);
  const m = medidor.measureText(lineas[0] || ' ');
  // La altura sale de la fuente y no de las letras escritas: así la caja no salta al tipear una "g".
  const asc = m.fontBoundingBoxAscent * 0.78, desc = m.fontBoundingBoxDescent * 0.5;
  const uno = asc + desc, paso = uno * 1.14;
  const ancho = Math.max(...lineas.map(l => medidor.measureText(l).width));
  const alto = uno + (lineas.length - 1) * paso;
  return {
    lineas,
    w: Math.max(c.tam * 0.4, ancho),
    alto,
    // La línea de base de cada renglón, medida desde el centro de la caja.
    bases: lineas.map((_, i) => -alto / 2 + uno / 2 + i * paso + (asc - desc) / 2),
  };
}

/** Lo que el texto agrega alrededor de sus renglones: el aire (más con caja) y el contorno. */
export function margenTexto(c) {
  const [px, py] = c.caja ? [c.tam * 0.32, c.tam * 0.2] : [c.tam * 0.08, c.tam * 0.12];
  return { px: px + trazo(c) / 2, py: py + trazo(c) / 2 };
}

/**
 * La caja de una capa, sin girar y centrada en (0,0): ancho y alto totales (marco incluido)
 * y el rectángulo del contenido adentro. Todo en píxeles del documento.
 */
export function caja(c) {
  if (c.tipo === 'texto') {
    const t = medirTexto(c), { px, py } = margenTexto(c);
    const w = t.w + 2 * px, h = t.alto + 2 * py;
    return { bw: w, bh: h, cx: -w / 2, cy: -h / 2, cw: w, ch: h };
  }
  const cw = c.ancho, ch = c.ancho * (c.ih / c.iw);
  let l = 0, t = 0, r = 0, b = 0;
  if (c.estilo === 'polaroid') { l = r = t = cw * 0.055; b = cw * 0.2; }
  if (c.estilo === 'pegado') { l = r = t = b = Math.min(cw, ch) * 0.045; }
  const bw = cw + l + r, bh = ch + t + b;
  return { bw, bh, cx: -bw / 2 + l, cy: -bh / 2 + t, cw, ch };
}

/** Las cuatro esquinas de la caja ya giradas y en su lugar: [arriba-izq, arriba-der, abajo-der, abajo-izq]. */
export function esquinas(c) {
  const { bw, bh } = caja(c);
  const co = Math.cos(rad(c.rot)), si = Math.sin(rad(c.rot));
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const x = (sx * bw) / 2, y = (sy * bh) / 2;
    return [c.x + x * co - y * si, c.y + x * si + y * co];
  });
}

/** Un punto del documento, en las coordenadas de la capa (sin giro, centro en 0,0). */
export function local(c, px, py) {
  const dx = px - c.x, dy = py - c.y;
  const co = Math.cos(rad(-c.rot)), si = Math.sin(rad(-c.rot));
  return [dx * co - dy * si, dx * si + dy * co];
}

export function contiene(c, px, py, holgura = 0) {
  const { bw, bh } = caja(c);
  const [lx, ly] = local(c, px, py);
  return Math.abs(lx) <= bw / 2 + holgura && Math.abs(ly) <= bh / 2 + holgura;
}

/** La capa de más arriba bajo el punto, o null. */
export function capaEn(escena, px, py, holgura = 0) {
  for (let i = escena.capas.length - 1; i >= 0; i--) if (contiene(escena.capas[i], px, py, holgura)) return escena.capas[i];
  return null;
}

/** Medio ancho y medio alto de la caja ya girada, alineada a los ejes. */
function extension(c) {
  const { bw, bh } = caja(c);
  const co = Math.abs(Math.cos(rad(c.rot))), si = Math.abs(Math.sin(rad(c.rot)));
  return [(bw / 2) * co + (bh / 2) * si, (bw / 2) * si + (bh / 2) * co];
}

/**
 * Imán: si un borde o el centro de la capa cae cerca de un margen o del medio, se pega.
 * Devuelve la posición corregida y las guías que hay que dibujar.
 */
export function imantar(c, x, y, umbral) {
  const [hx, hy] = extension(c);
  const guias = [];
  const pegar = (pos, h, lineas, eje) => {
    let mejor = null;
    for (const v of lineas) for (const f of [pos - h, pos, pos + h]) {
      const d = v - f;
      if (Math.abs(d) <= umbral && (!mejor || Math.abs(d) < Math.abs(mejor.d))) mejor = { d, v };
    }
    if (!mejor) return pos;
    guias.push({ eje, v: mejor.v });
    return pos + mejor.d;
  };
  return {
    x: pegar(x, hx, [MX, W / 2, W - MX], 'x'),
    y: pegar(y, hy, [MY, H / 2, H - MY], 'y'),
    guias,
  };
}

/* ── El fondo ────────────────────────────────────────────────────────────────
   Dos ajustes. «Llenar» cubre el documento entero y recorta lo que sobra. «Entera»
   muestra la foto completa y el hueco se rellena con la misma foto, agrandada y
   desenfocada (como Instagram con una foto cuadrada en una story). zoom ≥ 1 la
   agranda; dx/dy la corren: si es más grande que el documento, nunca tanto como
   para dejar ver un borde; si es más chica, nunca tanto como para salirse. */

export const AJUSTES_FONDO = {
  llenar: { nombre: 'Llenar', pista: 'Cubre todo y recorta lo que sobra' },
  entera: { nombre: 'Entera', pista: 'La foto completa, con el resto desenfocado' },
};

export function rectFondo(f) {
  const base = f.ajuste === 'entera' ? Math.min(W / f.iw, H / f.ih) : Math.max(W / f.iw, H / f.ih);
  const s = base * f.zoom;
  const dw = f.iw * s, dh = f.ih * s;
  const mx = Math.abs(dw - W) / 2, my = Math.abs(dh - H) / 2;
  f.dx = Math.max(-mx, Math.min(mx, f.dx));
  f.dy = Math.max(-my, Math.min(my, f.dy));
  return { x: (W - dw) / 2 + f.dx, y: (H - dh) / 2 + f.dy, w: dw, h: dh };
}

/* El relleno desenfocado de «Entera». Se arma una vez por foto y por tamaño, a un
   cuarto de resolución (desenfocado no pierde nada y es 16 veces más liviano), y
   pintar() lo estira. La foto va un 15 % más grande que el documento: el desenfoque
   tira del borde hacia adentro y así lo que entra es foto, no un marco oscuro. */
let difusoCache = null;
function difuso(f) {
  const clave = `${W}x${H}`;
  if (difusoCache?.bmp === f.bmp && difusoCache.clave === clave) return difusoCache.lienzo;
  const q = 4, w = Math.max(1, Math.round(W / q)), h = Math.max(1, Math.round(H / q));
  const lienzo = new OffscreenCanvas(w, h);
  const c = lienzo.getContext('2d');
  const s = Math.max(w / f.iw, h / f.ih) * 1.15;
  c.filter = `blur(${Math.round(Math.min(w, h) * 0.045)}px) brightness(0.8)`;
  c.drawImage(f.bmp, (w - f.iw * s) / 2, (h - f.ih * s) / 2, f.iw * s, f.ih * s);
  difusoCache = { bmp: f.bmp, clave, lienzo };
  return lienzo;
}

/* ── Formas ──────────────────────────────────────────────────────────────── */

function redondeado(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

/** La misma caja con las esquinas en escalera, de bloques de `b`: la del estilo pixel. */
function escalonado(ctx, x, y, w, h, r, b) {
  ctx.beginPath();
  const rb = Math.min(Math.round(r / b), Math.floor(w / b / 2), Math.floor(h / b / 2));
  for (let j = 0; j < rb; j++) {
    const dentro = rb - Math.floor(Math.sqrt(rb * rb - (rb - j - 0.5) ** 2));
    ctx.rect(x + dentro * b, y + j * b, w - 2 * dentro * b, b);
    ctx.rect(x + dentro * b, y + h - (j + 1) * b, w - 2 * dentro * b, b);
  }
  ctx.rect(x, y + rb * b, w, h - 2 * rb * b);
}

/* ── El estilo pixel ─────────────────────────────────────────────────────────
   El meme se achica a una grilla de bloques y se vuelve a agrandar sin suavizar.
   Se guarda por capa: rehacerlo en cada cuadro del arrastre sería tirar trabajo. */

/* Mientras la goma pinta, la imagen de la capa es un OffscreenCanvas que cambia en cada cuadro;
   terminado el trazo vuelve a ser un ImageBitmap. Lo que sale de una imagen viva no se guarda. */
const viva = bmp => bmp instanceof OffscreenCanvas;

const pixelados = new WeakMap();
const bloqueDe = c => Math.max(6, Math.round(c.ancho / 44));
function pixelado(c) {
  const b = bloqueDe(c);
  const cols = Math.max(1, Math.round(c.ancho / b)), filas = Math.max(1, Math.round((c.ancho * c.ih) / c.iw / b));
  const hecho = !viva(c.bmp) && pixelados.get(c.bmp);
  if (hecho && hecho.cols === cols && hecho.filas === filas) return hecho.lienzo;
  const lienzo = new OffscreenCanvas(cols, filas);
  const g = lienzo.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(c.bmp, 0, 0, cols, filas);
  if (c.recortado) {
    const d = g.getImageData(0, 0, cols, filas);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] < 128 ? 0 : 255;
    g.putImageData(d, 0, 0);
  }
  pixelados.set(c.bmp, { cols, filas, lienzo });
  return lienzo;
}

/* ── Pintar ──────────────────────────────────────────────────────────────── */

function sombra(ctx, k, c, forma) {
  const p = paramsSombra(c);
  if (!p) return;
  const { blur, dx, dy, alfa } = p;
  // La luz viene de arriba: el corrimiento es de la pantalla, no gira con la capa.
  ctx.save();
  ctx.translate(c.x + dx, c.y + dy);
  ctx.rotate(rad(c.rot));
  // El desenfoque del canvas se mide en píxeles del lienzo, no del documento: va por k.
  if (blur > 0) ctx.filter = `blur(${(blur * k).toFixed(2)}px)`;
  ctx.fillStyle = `rgba(0,0,0,${alfa.toFixed(3)})`;
  forma();
  ctx.fill();
  ctx.restore();
}

/** Cuánto se corre, se desenfoca y se oscurece la sombra de un meme. null = sin sombra. */
function paramsSombra(c) {
  const s = c.sombra / 100;
  if (s <= 0) return null;
  const { bw, bh } = caja(c);
  const lado = Math.min(bw, bh);
  let blur, dx, dy, alfa;
  if (c.estilo === 'pixel') {
    const b = bloqueDe(c);
    dx = dy = Math.max(1, Math.round((s * lado * 0.07) / b)) * b;
    blur = 0; alfa = 0.3 + s * 0.6;
  } else if (c.estilo === 'pegado') {
    dx = s * lado * 0.02; dy = s * lado * 0.045; blur = s * lado * 0.015; alfa = 0.2 + s * 0.55;
  } else {
    dx = 0; dy = s * lado * 0.05; blur = s * lado * 0.09; alfa = 0.15 + s * 0.6;
  }
  return { blur, dx, dy, alfa };
}

/* ── Memes recortados ────────────────────────────────────────────────────────
   Sin fondo, el rectángulo deja de existir: la sombra y el borde blanco de
   «Pegado» siguen la silueta. El borde se arma dibujando la imagen corrida en
   dos anillos alrededor de su lugar y pintando todo eso de blanco: una
   dilatación barata, hecha una vez por imagen y por grosor. Polaroid sigue
   siendo un marco: el recorte queda sobre el papel. */
const contornos = new WeakMap();
function contorno(fuente, p) {
  const hecho = !viva(fuente) && contornos.get(fuente);
  if (hecho && hecho.p === p) return hecho.lienzo;
  const w = fuente.width + 2 * p, h = fuente.height + 2 * p;
  const lienzo = new OffscreenCanvas(w, h);
  const g = lienzo.getContext('2d');
  const pasos = 32;
  for (const r of [p, p * 0.5]) {
    for (let i = 0; i < pasos; i++) {
      const a = (i / pasos) * Math.PI * 2;
      g.drawImage(fuente, p + Math.cos(a) * r, p + Math.sin(a) * r);
    }
  }
  g.drawImage(fuente, p, p);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = PAPEL;
  g.fillRect(0, 0, w, h);
  contornos.set(fuente, { p, lienzo });
  return lienzo;
}

/** Con la goma en la mano el borde blanco se rehace en cada cuadro: sale de una copia de hasta 512. */
function achicada(bmp) {
  const f = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
  const lienzo = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * f)), Math.max(1, Math.round(bmp.height * f)));
  const g = lienzo.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
  return lienzo;
}

/**
 * El radio de las esquinas de la imagen (sin el marco), en píxeles del documento. Un meme recortado
 * ya no se redondea al pintar: la goma las deja hechas en la imagen antes de borrar.
 */
export function radioImagen(c) {
  if (c.estilo === 'polaroid') return 0;
  const m = caja(c);
  return Math.max(0, (c.radio / 400) * Math.min(m.bw, m.bh) - (m.bw - m.cw) / 2);
}

function pintarRecortado(ctx, k, c, m) {
  const pixel = c.estilo === 'pixel', pegado = c.estilo === 'pegado';
  const fuente = pixel ? pixelado(c) : c.bmp;
  const borde = pegado ? (m.bw - m.cw) / 2 : 0;
  const molde = pegado && viva(fuente) ? achicada(fuente) : fuente;
  const p = pegado ? Math.max(1, Math.round(borde * (molde.width / m.cw))) : 0;
  const forma = pegado ? contorno(molde, p) : fuente;
  const fx = m.cx - borde, fy = m.cy - borde, fw = m.cw + 2 * borde, fh = m.ch + 2 * borde;

  const s = paramsSombra(c);
  if (s) {
    ctx.save();
    ctx.translate(c.x + s.dx, c.y + s.dy);
    ctx.rotate(rad(c.rot));
    ctx.filter = `${s.blur > 0 ? `blur(${(s.blur * k).toFixed(2)}px) ` : ''}brightness(0)`;
    ctx.globalAlpha = s.alfa;
    ctx.imageSmoothingEnabled = !pixel;
    ctx.drawImage(forma, fx, fy, fw, fh);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(rad(c.rot));
  ctx.imageSmoothingEnabled = !pixel;
  ctx.imageSmoothingQuality = 'high';
  if (pegado) ctx.drawImage(forma, fx, fy, fw, fh);
  ctx.drawImage(fuente, m.cx, m.cy, m.cw, m.ch);
  ctx.restore();
}

function pintarMeme(ctx, k, c) {
  const m = caja(c);
  if (c.recortado && c.estilo !== 'polaroid') { pintarRecortado(ctx, k, c, m); return; }
  const lado = Math.min(m.bw, m.bh);
  const r = (c.radio / 400) * lado;
  const pixel = c.estilo === 'pixel';
  const b = bloqueDe(c);
  const forma = () => (pixel ? escalonado(ctx, -m.bw / 2, -m.bh / 2, m.bw, m.bh, r, b) : redondeado(ctx, -m.bw / 2, -m.bh / 2, m.bw, m.bh, r));

  sombra(ctx, k, c, forma);

  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(rad(c.rot));
  if (c.estilo === 'polaroid' || c.estilo === 'pegado') {
    forma();
    ctx.fillStyle = PAPEL;
    ctx.fill();
    if (c.estilo === 'polaroid') {
      ctx.beginPath();
      ctx.rect(m.cx, m.cy, m.cw, m.ch);
    } else {
      redondeado(ctx, m.cx, m.cy, m.cw, m.ch, Math.max(0, r - (m.bw - m.cw) / 2));
    }
  } else {
    forma();
  }
  ctx.clip();
  if (pixel) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(pixelado(c), m.cx, m.cy, m.cw, m.ch);
  } else {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c.bmp, m.cx, m.cy, m.cw, m.ch);
  }
  ctx.restore();
}

function pintarTexto(ctx, c, ui) {
  const vacio = !escrito(c);
  if (vacio && !ui) return;
  ctx.save();
  if (vacio) ctx.globalAlpha = 0.5;
  ctx.translate(c.x, c.y);
  ctx.rotate(rad(c.rot));
  const col = colorDe(c), t = medirTexto(c), lw = trazo(c);
  if (c.caja) {
    // Etiqueta: el texto sobre una plaquita del color del contorno, como los textos de Instagram.
    const { bw, bh } = caja(c);
    ctx.beginPath();
    ctx.roundRect(-bw / 2, -bh / 2, bw, bh, c.tam * 0.22);
    ctx.fillStyle = col.borde;
    ctx.fill();
  }
  ctx.font = fuenteTexto(c);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // En una fuente pixel todas las esquinas son de 90°: el contorno en punta las deja cuadradas.
  ctx.lineJoin = fuenteDe(c).pixel ? 'miter' : 'round';
  ctx.miterLimit = 2;
  if (c.sombra) {
    // La de los subtítulos: corta y suave, para que se lea sobre cualquier foto.
    // shadowBlur y shadowOffset van en píxeles del lienzo: no siguen la escala ni el giro.
    const { a, b } = ctx.getTransform(), k = Math.hypot(a, b);
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = c.tam * 0.12 * k;
    ctx.shadowOffsetY = c.tam * 0.05 * k;
  }
  if (lw > 0) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = c.caja ? col.relleno : col.borde;
    t.lineas.forEach((l, i) => ctx.strokeText(l, 0, t.bases[i]));
    ctx.shadowColor = 'transparent';   // la sombra ya la dio el contorno: dos veces la oscurece
  }
  ctx.fillStyle = col.relleno;
  t.lineas.forEach((l, i) => ctx.fillText(l, 0, t.bases[i]));
  ctx.restore();
}

/**
 * Pinta la escena en `ctx`, cuyo lienzo mide W·k × H·k.
 * `ui` (solo en la vista previa): { sel, guias, goma, colores, px } dibuja la selección, las guías
 * y el círculo de la goma.
 * Con `transparente`, lo que no tiene foto no se pinta de negro: en el PNG queda
 * transparente y en la vista previa se ve el damero de siempre.
 */
export function pintar(ctx, k, escena, ui = null, { transparente = false } = {}) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = 'none';
  if (!transparente) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  } else {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (ui && !escena.fondo) damero(ctx, ui);
  }
  ctx.setTransform(k, 0, 0, k, 0, 0);

  const f = escena.fondo;
  if (f) {
    const r = rectFondo(f);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (r.x > 0.5 || r.y > 0.5 || r.x + r.w < W - 0.5 || r.y + r.h < H - 0.5) ctx.drawImage(difuso(f), 0, 0, W, H);
    ctx.drawImage(f.bmp, r.x, r.y, r.w, r.h);
  }
  for (const c of escena.capas) (c.tipo === 'texto' ? pintarTexto(ctx, c, ui) : pintarMeme(ctx, k, c));

  if (ui) pintarUI(ctx, k, escena, ui);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/* El damero de lo transparente: cuadros de 8 píxeles lógicos, en dos grises de la paleta. */
function damero(ctx, { colores, px }) {
  const { width: w, height: h } = ctx.canvas, l = 8 * Math.max(1, Math.round(px));
  ctx.fillStyle = colores.damero[0];
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = colores.damero[1];
  for (let y = 0; y < h; y += l) for (let x = ((y / l) % 2) * l; x < w; x += 2 * l) ctx.fillRect(x, y, l, l);
}

/* ── La interfaz sobre el lienzo ─────────────────────────────────────────────
   Esto sí es interfaz: va en píxeles enteros de la grilla de Pyrite (px = cuántos
   píxeles reales mide un píxel lógico) y con los colores de la paleta. */

/** Dónde caen las dos manijas de la capa elegida, en píxeles del documento. */
export function manijas(c, k, px) {
  const [, , bd] = esquinas(c);
  const lejos = (16 * px) / k;   // la de giro sale 16 píxeles lógicos por arriba del borde
  const { bh } = caja(c);
  const co = Math.cos(rad(c.rot)), si = Math.sin(rad(c.rot));
  const ly = -bh / 2 - lejos;
  const { bw } = caja(c);
  return {
    escala: bd,
    giro: [c.x - ly * si, c.y + ly * co],
    arriba: [c.x - (-bh / 2) * si, c.y + (-bh / 2) * co],
    ancho: c.tipo === 'texto' ? [c.x + (bw / 2) * co, c.y + (bw / 2) * si] : null,
  };
}

function pintarUI(ctx, k, escena, { sel, guias = [], goma = null, colores, px }) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = 'none';
  const a = v => Math.round(v * k);   // del documento al lienzo
  const g = v => Math.round(v / px) * px;   // a la grilla de píxeles lógicos

  for (const gu of guias) {
    ctx.fillStyle = colores.guia;
    if (gu.eje === 'x') ctx.fillRect(g(a(gu.v)) - Math.floor(px / 2), 0, px, ctx.canvas.height);
    else ctx.fillRect(0, g(a(gu.v)) - Math.floor(px / 2), ctx.canvas.width, px);
  }

  if (goma) {
    ctx.beginPath();
    // Muy chica no se vería: el círculo nunca baja de 2 píxeles lógicos de radio.
    ctx.arc(goma.x * k, goma.y * k, Math.max(2 * px, goma.radio * k), 0, Math.PI * 2);
    ctx.lineWidth = px * 3; ctx.strokeStyle = colores.oscuro; ctx.stroke();
    ctx.lineWidth = px; ctx.strokeStyle = colores.brillo; ctx.stroke();
  }

  if (!sel) return;
  const pts = esquinas(sel).map(([x, y]) => [a(x), a(y)]);
  const contorno = (ancho, color) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.lineWidth = ancho;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  contorno(px * 3, colores.oscuro);
  contorno(px, colores.sel);

  const m = manijas(sel, k, px);
  const [ux, uy] = m.arriba.map(a), [gx, gy] = m.giro.map(a);
  ctx.beginPath();
  ctx.moveTo(ux, uy);
  ctx.lineTo(gx, gy);
  ctx.lineWidth = px * 3; ctx.strokeStyle = colores.oscuro; ctx.stroke();
  ctx.lineWidth = px; ctx.strokeStyle = colores.sel; ctx.stroke();

  // Manijas cuadradas de 7 píxeles lógicos, con el contorno oscuro de la paleta.
  const cuadro = ([x, y], relleno) => {
    const lx = g(x) - 3 * px, ly = g(y) - 3 * px;
    ctx.fillStyle = colores.oscuro; ctx.fillRect(lx - px, ly - px, 9 * px, 9 * px);
    ctx.fillStyle = relleno; ctx.fillRect(lx, ly, 7 * px, 7 * px);
    ctx.fillStyle = colores.brillo; ctx.fillRect(lx, ly, 7 * px, px); ctx.fillRect(lx, ly, px, 7 * px);
  };
  cuadro(m.escala.map(a), colores.sel);
  if (m.ancho) cuadro(m.ancho.map(a), colores.guia);
  cuadro([gx, gy], colores.giro);
}
