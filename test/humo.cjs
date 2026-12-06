'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   Humo: Calco de verdad, arrancada y usada.

       npm run humo                 corre los casos
       npm run humo -- --capturas   además deja PNGs en .capturas/

   Usa main.cjs tal cual, con una carpeta de datos temporal y otra de salida
   temporal (no toca data/ ni tus Imágenes). La ventana se ve en pantalla unos
   segundos y se cierra sola: Chromium no recompone una ventana oculta, y acá
   las capturas son parte del test.

   Copiar y Pegar pisan tu portapapeles de verdad: solo se prueban con
   `npm run humo -- --portapapeles`, y lo copiado hay que respaldarlo antes.
   ═══════════════════════════════════════════════════════════════════════════ */

const { app, BrowserWindow, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'calco-humo-'));
const SALIDA = path.join(DIR, 'salida');
process.env.CALCO_DATA = DIR;
process.env.CALCO_SALIDA = SALIDA;
// El aviso de «sigue en la bandeja» ya dado: si no, cada humo te tira una notificación de Windows.
fs.writeFileSync(path.join(DIR, 'settings.json'), JSON.stringify({ avisoBandeja: true }));
const CAPTURAS = process.argv.includes('--capturas') ? path.join(__dirname, '..', '.capturas') : null;
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true });
const PORTAPAPELES = process.argv.includes('--portapapeles');
// El modelo de quitar fondo, si ya está bajado en el repo: así el humo lo prueba de verdad sin bajar 115 MB.
const MODELOS = path.join(__dirname, '..', 'data', 'modelos');
const HAY_MODELO = fs.existsSync(path.join(MODELOS, 'birefnet-lite-fp16.onnx'));
if (HAY_MODELO) process.env.CALCO_MODELOS = MODELOS;

// Si la ventana se cierra antes de tiempo, Electron termina solo y con código 0:
// el test quedaría incompleto y "pasando". Nace en 1 y solo el resumen lo baja.
process.exitCode = 1;

let pass = 0; let fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log(`  ok   ${n}`); } else { fail++; console.log(`  FALLA ${n} ${x}`); } };
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

const consola = [];
app.on('browser-window-created', (_e, w) => {
  w.webContents.on('console-message', (e) => {
    const nivel = typeof e.level === 'number' ? ['debug', 'info', 'warning', 'error'][e.level] : e.level;
    if (nivel === 'warning' || nivel === 'error') consola.push(`${nivel}: ${e.message}`);
  });
});

require('../main.cjs');

/** @type {BrowserWindow} */
let win;
const js = (codigo) => win.webContents.executeJavaScript(`(async () => { ${codigo} })()`, true);

/** Bloques z×z de píxeles reales que no son de un solo color, sin contar el lienzo (que es una foto). */
async function fueraDeGrilla(nombre) {
  const z = await js('return Pyrite.escala()');
  const r = await js(`const c = document.getElementById('cc-lienzo'); if (!c) return null; const b = c.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom];`);
  // El lienzo con su contorno y su sombra dura, en píxeles reales.
  const fuera = r ? r.map((v, i) => Math.round(v * z) + (i < 2 ? -2 * z : 4 * z)) : null;
  await win.webContents.capturePage();   // la primera captura puede salir vacía
  await dormir(250);
  const img = await win.webContents.capturePage();
  if (CAPTURAS && nombre) fs.writeFileSync(path.join(CAPTURAS, `${nombre}.png`), img.toPNG());
  const { width, height } = img.getSize();
  const px = img.toBitmap();   // BGRA
  let malos = 0; let primero = '';
  for (let y = 0; y + z <= height; y += z) {
    for (let x = 0; x + z <= width; x += z) {
      if (fuera && x >= fuera[0] && x < fuera[2] && y >= fuera[1] && y < fuera[3]) continue;
      const o = (y * width + x) * 4;
      let parejo = true;
      for (let j = 0; j < z && parejo; j++) {
        for (let i = 0; i < z && parejo; i++) {
          const p = ((y + j) * width + x + i) * 4;
          if (Math.abs(px[p] - px[o]) > 2 || Math.abs(px[p + 1] - px[o + 1]) > 2 || Math.abs(px[p + 2] - px[o + 2]) > 2) parejo = false;
        }
      }
      if (!parejo) { malos++; if (!primero) primero = `(${x}, ${y})`; }
    }
  }
  return { malos, primero, width, height, z };
}

async function ir(vista) {
  await js(`document.querySelector('.py-nav[data-view="${vista}"]').click()`);
  await dormir(450);   // el relevo dura 120 ms; el margen es para que el calco salga del DOM
}

/** Del documento de la story (1080×1920) a coordenadas de ventana para mandar el mouse. */
async function enPantalla(dx, dy) {
  const [x, y] = await js(`const b = document.getElementById('cc-lienzo').getBoundingClientRect();
    return [b.left + ${dx} / 1080 * b.width, b.top + ${dy} / 1920 * b.height];`);
  const z = win.webContents.getZoomFactor();
  return [Math.round(x * z), Math.round(y * z)];
}
async function arrastrar([x0, y0], [x1, y1], pasos = 8) {
  const wc = win.webContents;
  wc.sendInputEvent({ type: 'mouseMove', x: x0, y: y0 });
  wc.sendInputEvent({ type: 'mouseDown', x: x0, y: y0, button: 'left', clickCount: 1 });
  for (let i = 1; i <= pasos; i++) {
    wc.sendInputEvent({ type: 'mouseMove', x: Math.round(x0 + ((x1 - x0) * i) / pasos), y: Math.round(y0 + ((y1 - y0) * i) / pasos), button: 'left' });
    await dormir(20);
  }
  wc.sendInputEvent({ type: 'mouseUp', x: x1, y: y1, button: 'left', clickCount: 1 });
  await dormir(120);
}
const tecla = async (keyCode, modifiers = []) => {
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
  await dormir(450);
};

// Imágenes de prueba armadas en el renderer: una "pared" de fondo y un meme apaisado.
const FABRICA = `
  const hacer = async (w, h, a, b, texto) => {
    const o = new OffscreenCanvas(w, h), g = o.getContext('2d');
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, a); gr.addColorStop(1, b);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.25)'; for (let i = 0; i < 9; i++) g.fillRect(i * w / 9, 0, 3, h);
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 8; g.font = 'bold ' + Math.round(h / 6) + 'px Impact';
    g.textAlign = 'center'; g.strokeText(texto, w / 2, h * 0.85); g.fillText(texto, w / 2, h * 0.85);
    return o.convertToBlob();
  };`;

async function correr() {
  for (let i = 0; i < 100 && !win; i++) { win = BrowserWindow.getAllWindows()[0]; await dormir(50); }
  let lista = false;
  for (let i = 0; i < 120 && !lista; i++) {
    lista = await js(`return !!window.Pyrite && !document.getElementById('boot-splash') && !!document.getElementById('cc-lienzo')`).catch(() => false);
    if (!lista) await dormir(100);
  }

  console.log('\n1. Arranque');
  ok('la app monta en el editor y el splash se va', lista, await js(`return document.getElementById('boot-nombre')?.textContent || 'sin splash'`).catch((e) => e.message));
  if (!lista) { console.log(`       consola: ${consola.join(' · ') || '(vacía)'}`); return; }
  win.setContentSize(1360, 880);
  await dormir(700);
  const escala = await js('return { dpr: devicePixelRatio, w: innerWidth, h: innerHeight, z: Pyrite.escala() }');
  ok('cada píxel lógico son 2×2 reales', escala.dpr === 2 && escala.z === 2, JSON.stringify(escala));
  ok('la ventana mide 680×440 lógicos', escala.w === 680 && escala.h === 440, JSON.stringify(escala));
  ok('con el lienzo vacío se ofrece abrir una foto', await js(`return !!document.getElementById('cc-vacio')`));
  const lz = await js(`const c = document.getElementById('cc-lienzo'); return { cw: c.getBoundingClientRect().width, ch: c.getBoundingClientRect().height, w: c.width, h: c.height }`);
  ok('el lienzo es 9:16 y su canvas mide en píxeles reales', Math.abs(lz.cw / lz.ch - 9 / 16) < 0.01 && lz.w === lz.cw * 2 && lz.h === lz.ch * 2, JSON.stringify(lz));
  ok('ninguna caja entre dos píxeles', (await js('return Pyrite.auditar().fuera')) === 0, JSON.stringify(await js('return Pyrite.auditar().muestra')));
  const g0 = await fueraDeGrilla(CAPTURAS && 'vacio');
  ok('la interfaz es una grilla pareja de 2×2', g0.malos === 0, `${g0.malos} bloques, el primero en ${g0.primero}`);

  // Los botones de la ventana, con el mouse. Ojo: sendInputEvent entra directo a la página y no
  // pasa por el hit test de Windows; que los botones no queden bajo la zona de arrastre lo cuida
  // test/sistema.test.mjs (y se mide de verdad con WM_NCHITTEST, ver el README).
  const clicEn = async (id) => {
    const [x, y] = await js(`const b = document.getElementById('${id}').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];`);
    const z = win.webContents.getZoomFactor();
    win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(x * z), y: Math.round(y * z), button: 'left', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(x * z), y: Math.round(y * z), button: 'left', clickCount: 1 });
    await dormir(600);
  };
  await clicEn('win-max');
  ok('Maximizar maximiza', win.isMaximized());
  ok('y el botón pasa a Restaurar', await js(`return document.getElementById('win-max').getAttribute('aria-label')`) === 'Restaurar');
  await clicEn('win-max');
  ok('Restaurar la devuelve', !win.isMaximized());
  win.setContentSize(1360, 880);
  await dormir(500);

  console.log('\n2. Foto y meme');
  await js(`${FABRICA} await Calco.recibir(await hacer(1500, 2000, '#3a6b4c', '#c9b48a', 'FONDO'));`);
  await dormir(450);
  ok('la primera imagen es el fondo', await js(`return !!Calco.escena.fondo && Calco.escena.capas.length === 0`));
  await js(`${FABRICA} await Calco.recibir(await hacer(800, 600, '#5a3d8a', '#d04a7a', 'PA CUANDO'));`);
  await dormir(450);
  const meme = await js(`const c = Calco.escena.capas[0]; return c && { tipo: c.tipo, estilo: c.estilo, x: c.x, y: c.y, ancho: c.ancho, sel: Calco.sel === c }`);
  ok('la segunda entra como meme, elegido, con el estilo flotante', meme?.tipo === 'meme' && meme.estilo === 'flotante' && meme.sel, JSON.stringify(meme));
  ok('el panel muestra sus propiedades', await js(`return !!document.getElementById('cc-estilo') && !!document.getElementById('cc-sombra')`));
  ok('el lienzo pintó la foto', await js(`const c = document.getElementById('cc-lienzo'); const d = c.getContext('2d').getImageData(10, c.height - 10, 1, 1).data; return d[0] + d[1] + d[2] > 60;`));
  const g1 = await fueraDeGrilla(CAPTURAS && 'editor');
  ok('con la foto, el resto de la interfaz sigue en la grilla', g1.malos === 0, `${g1.malos} bloques, el primero en ${g1.primero}`);

  console.log('\n3. Arrastrar');
  const centro = await enPantalla(meme.x, meme.y);
  await arrastrar(centro, [centro[0] - 4, centro[1]]);
  ok('cerca del margen, el imán lo devuelve a su lugar', await js(`return Calco.escena.capas[0].x`) === meme.x, String(await js(`return Calco.escena.capas[0].x`)));
  await arrastrar(centro, [centro[0] - 120, centro[1] + 200]);
  const movido = await js(`const c = Calco.escena.capas[0]; return [c.x, c.y]`);
  ok('lejos del margen, se mueve', movido[0] < meme.x - 100 && movido[1] > meme.y + 100, JSON.stringify(movido));
  await tecla('Z', ['control']);
  ok('Ctrl+Z lo deja donde estaba', await js(`const c = Calco.escena.capas[0]; return c.x === ${meme.x} && c.y === ${meme.y}`));
  await tecla('Y', ['control']);
  ok('Ctrl+Y lo vuelve a mover', await js(`return Calco.escena.capas[0].x`) === movido[0]);

  console.log('\n4. Estilos y texto');
  for (const est of ['pegado', 'polaroid', 'pixel', 'flotante']) {
    await js(`document.querySelector('#cc-estilo [data-v="${est}"]').click()`);
    await dormir(350);
    if (CAPTURAS) await fueraDeGrilla(`estilo-${est}`);
  }
  ok('los cuatro estilos se aplican', await js(`return Calco.escena.capas[0].estilo`) === 'flotante');
  // Con --capturas, cada estilo tal como sale en el JPG: sin la selección encima, que tapa la sombra.
  if (CAPTURAS) {
    for (const est of ['flotante', 'pegado', 'polaroid', 'pixel']) {
      const b64 = await js(`const c = Calco.escena.capas[0], antes = { ...c }, e = Calco.ESTILOS['${est}'];
        Object.assign(c, { estilo: '${est}', radio: e.radio, sombra: e.sombra });
        const u8 = await Calco.renderFinal('image/png');
        Object.assign(c, antes);
        let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
        return btoa(s);`);
      fs.writeFileSync(path.join(CAPTURAS, `final-${est}.png`), Buffer.from(b64, 'base64'));
    }
  }
  await js(`document.getElementById('cc-nuevo-texto').click()`);
  await dormir(450);
  ok('Texto suma una capa con el campo enfocado', await js(`return Calco.escena.capas.length === 2 && Calco.sel?.tipo === 'texto' && document.activeElement?.id === 'cc-texto'`));
  if (CAPTURAS) await fueraDeGrilla('texto-nuevo');
  ok('el texto nuevo arranca vacío, con la pista en el campo', await js(`return Calco.sel.texto === '' && document.getElementById('cc-texto').placeholder === 'Escribí acá'`));
  ok('vacío no sale en el JPG', await js(`const igual = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    const con = await Calco.renderFinal('image/png'); const capa = Calco.escena.capas.pop();
    const sin = await Calco.renderFinal('image/png'); Calco.escena.capas.push(capa); return igual(con, sin);`));
  await js(`const t = document.getElementById('cc-texto'); t.value = 'yo papá Dios'; t.dispatchEvent(new Event('input')); t.blur();`);
  await dormir(200);
  ok('el texto se escribe en la capa', await js(`return Calco.sel.texto`) === 'yo papá Dios');
  await js(`document.querySelector('#cc-estilo-texto [data-v="subtitulo"]').click()`);
  await dormir(400);
  ok('Subtítulo lo pone amarillo, en Arial y con sombra', await js(`const c = Calco.sel; return c.color === 'amarillo' && c.fuente === 'arial' && c.sombra && c.texto === 'yo papá Dios'`));
  await js(`document.querySelector('#cc-fuente .py-btn').click()`);
  await dormir(250);
  await js(`[...document.querySelectorAll('#cc-fuente .py-menu__it')].find(i => i.textContent === 'Comic Sans').click()`);
  await dormir(300);
  ok('el desplegable cambia la fuente', await js(`return Calco.sel.fuente`) === 'comic');
  await js(`document.getElementById('cc-caja').click()`);
  await dormir(200);
  ok('el interruptor de caja se prende', await js(`return Calco.sel.caja === true && document.getElementById('cc-caja').getAttribute('aria-pressed') === 'true'`));
  // Cada estilo de texto tal como sale en el JPG, sin la selección encima.
  if (CAPTURAS) {
    for (const est of ['meme', 'subtitulo', 'comic', 'etiqueta']) {
      const b64 = await js(`const c = Calco.sel, antes = { ...c }; const { nombre, ...v } = Calco.ESTILOS_TEXTO['${est}'];
        Object.assign(c, v);
        const u8 = await Calco.renderFinal('image/png');
        Object.assign(c, antes);
        let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
        return btoa(s);`);
      fs.writeFileSync(path.join(CAPTURAS, `texto-${est}.png`), Buffer.from(b64, 'base64'));
    }
  }

  // Las fuentes pixel: se eligen del desplegable, llegan cargadas y Press Start apaga la negrita.
  await js(`document.querySelector('#cc-fuente .py-btn').click()`);
  await dormir(250);
  if (CAPTURAS) await fueraDeGrilla('fuentes-menu');
  await js(`[...document.querySelectorAll('#cc-fuente .py-menu__it')].find(i => i.textContent === 'Press Start').click()`);
  await dormir(300);
  ok('el desplegable ofrece las fuentes pixel', await js(`return Calco.sel.fuente`) === 'pressstart');
  ok('las fuentes pixel están cargadas', await js(`await document.fonts.ready; return ['400 32px "Press Start 2P"', '400 32px Silkscreen', '700 32px Silkscreen'].every(f => document.fonts.check(f))`));
  ok('Press Start no tiene negrita: el botón se apaga', await js(`return document.getElementById('cc-negrita').disabled`));
  if (CAPTURAS) {
    for (const fuente of ['pressstart', 'silkscreen']) {
      for (const negrita of [false, true]) {
        // Solo la capa de texto: las otras del humo la tapan.
        const b64 = await js(`const c = Calco.sel, antes = { ...c }, capas = Calco.escena.capas;
          Object.assign(c, { fuente: '${fuente}', negrita: ${negrita}, caja: false, sombra: false, contorno: 30, color: 'blanco', texto: 'Ñandú ¿qué onda?\\n1234 ¡ÁÉÍÓÚ!' });
          Calco.escena.capas = [c];
          const u8 = await Calco.renderFinal('image/png');
          Calco.escena.capas = capas;
          Object.assign(c, antes);
          let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
          return btoa(s);`);
        fs.writeFileSync(path.join(CAPTURAS, `pixel-${fuente}${negrita ? '-negrita' : ''}.png`), Buffer.from(b64, 'base64'));
      }
    }
  }
  await js(`document.querySelector('#cc-estilo-texto [data-v="meme"]').click()`);
  await dormir(400);
  ok('volver a una fuente con negrita la prende de nuevo', await js(`return Calco.sel.fuente === 'impact' && !document.getElementById('cc-negrita').disabled`));
  await js(`document.querySelector('#cc-estilo-texto [data-v="meme"]').click()`);
  await dormir(400);

  // Renglones: la manija del costado achica la caja y el texto baja.
  const escribir = (t) => js(`const a = document.getElementById('cc-texto'); a.value = ${JSON.stringify(t)}; a.dispatchEvent(new Event('input')); a.dispatchEvent(new Event('change'));`);
  await escribir('uno dos tres cuatro cinco seis siete');
  await dormir(200);
  const caja1 = await js(`const b = Calco.caja(Calco.sel); return [b.bw, b.bh]`);
  const [mx, my] = await js(`return Calco.manijasSel().ancho`);
  await arrastrar(await enPantalla(mx, my), await enPantalla(mx - caja1[0] * 0.3, my));
  await dormir(300);
  const caja2 = await js(`const b = Calco.caja(Calco.sel); return [b.bw, b.bh, Calco.sel.anchoTexto]`);
  ok('un texto largo no se sale de la imagen: baja solo', caja1[0] <= 1080 * 0.9 + 1, JSON.stringify(caja1));
  ok('la manija del costado achica la caja y el texto baja de renglón', caja2[2] > 0 && caja2[0] < caja1[0] * 0.8 && caja2[1] > caja1[1] * 1.3, JSON.stringify([caja1, caja2]));
  if (CAPTURAS) await fueraDeGrilla('texto-renglones');
  await tecla('Z', ['control']);
  await dormir(300);
  ok('Ctrl+Z devuelve el ancho de antes', await js(`const b = Calco.caja(Calco.sel); return !Calco.sel.anchoTexto && Math.abs(b.bh - ${caja1[1]}) < 1`));
  await escribir('arriba');
  await dormir(200);
  const unRenglon = await js(`return Calco.caja(Calco.sel).bh`);
  await escribir('arriba\nabajo');
  await dormir(200);
  const dosRenglones = await js(`return [Calco.caja(Calco.sel).bh, JSON.stringify(Calco.sel.texto)]`);
  ok('un Enter en el campo es un renglón más', dosRenglones[0] > unRenglon * 1.5, JSON.stringify([unRenglon, dosRenglones]));
  await escribir('yo papá Dios');
  await dormir(200);
  await dormir(300);
  const g2 = await fueraDeGrilla(CAPTURAS && 'texto');
  ok('con el panel de texto, sigue en la grilla', g2.malos === 0, `${g2.malos} bloques, el primero en ${g2.primero}`);

  console.log('\n5. Exportar');
  await js(`document.getElementById('cc-exportar').click()`);
  let jpg = null;
  for (let i = 0; i < 40 && !jpg; i++) { await dormir(100); jpg = fs.existsSync(SALIDA) ? fs.readdirSync(SALIDA).find((f) => f.endsWith('.jpg')) : null; }
  ok('Exportar escribe un JPG', !!jpg);
  if (jpg) {
    const img = nativeImage.createFromPath(path.join(SALIDA, jpg));
    const t = img.getSize();
    ok('de 1080×1920', t.width === 1080 && t.height === 1920, JSON.stringify(t));
    if (CAPTURAS) fs.copyFileSync(path.join(SALIDA, jpg), path.join(CAPTURAS, 'exportada.jpg'));
  }
  // No se toca: abriría una ventana del Explorador en tu pantalla.
  ok('el rail ofrece Abrir carpeta, con su ícono', await js(`const b = document.getElementById('btn-carpeta'); return b?.textContent === 'Abrir carpeta' && !!b.querySelector('.py-ico[data-i="carpeta"]') && typeof window.pyrite.calco.carpeta === 'function'`));
  ok('los dos botones del rail entran enteros', await js(`return [...document.querySelectorAll('.py-rail__top .py-btn')].every(b => b.scrollWidth <= b.clientWidth)`), await js(`return JSON.stringify([...document.querySelectorAll('.py-rail__top .py-btn')].map(b => [b.scrollWidth, b.clientWidth]))`));
  ok('la cabecera muestra la última', /calco_\d{8}_\d{6}\.jpg/.test(await js(`return document.getElementById('st-ultimo').textContent`)));
  ok('mandar un archivo ajeno se rechaza', await js(`try { await window.pyrite.calco.umbral('C:\\\\Windows\\\\notepad.exe'); return false; } catch { return true; }`));

  console.log('\n5b. Formatos y foto entera');
  const formato = async (nombre) => {
    if (!await js(`return !!document.getElementById('cc-formato')`)) {
      await js(`document.querySelector('#cc-lista .py-list__row[data-id="fondo"]').click()`);
      await dormir(450);
    }
    await js(`document.querySelector('#cc-formato .py-btn').click()`);
    await dormir(250);
    await js(`[...document.querySelectorAll('#cc-formato .py-menu__it')].find(i => i.textContent === '${nombre}').click()`);
    await dormir(500);
  };
  const relativa = () => js(`const [w, h] = Calco.tamano(), c = Calco.escena.capas[0]; return [c.x / w, c.y / h]`);
  await js(`document.querySelector('#cc-lista .py-list__row[data-id="fondo"]').click()`);
  await dormir(450);
  ok('con el fondo elegido, el panel ofrece el formato', await js(`return !!document.getElementById('cc-formato') && !!document.getElementById('cc-ajuste')`));
  const r0 = await relativa();
  const story = await js(`return { ...Calco.escena.capas[0] }`);
  await formato('Cuadrado');
  ok('Cuadrado pasa el documento a 1080×1080', String(await js(`return Calco.tamano()`)) === '1080,1080');
  const r1 = await relativa();
  ok('el meme queda en el mismo lugar, en proporción', Math.abs(r1[0] - r0[0]) < 0.002 && Math.abs(r1[1] - r0[1]) < 0.002, JSON.stringify([r0, r1]));
  ok('el lienzo en pantalla es cuadrado y la cabecera lo dice', await js(`const l = document.getElementById('cc-lienzo'); return l.width === l.height && document.querySelector('.py-viewhead h1').textContent === 'Cuadrado' && document.getElementById('st-tamano').textContent === '1080×1080'`));
  const gf = await fueraDeGrilla(CAPTURAS && 'formato-cuadrado');
  ok('con otro formato, sigue en la grilla', gf.malos === 0, `${gf.malos} bloques, el primero en ${gf.primero}`);
  await js(`document.querySelector('#cc-ajuste [data-v="entera"]').click()`);
  await dormir(300);
  // La foto de prueba es de 3:4: entera en un cuadrado deja una franja a cada costado.
  const franja = await js(`const u8 = await Calco.renderFinal('image/png'); const b = await createImageBitmap(new Blob([u8]));
    const c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true }); c.drawImage(b, 0, 0);
    const borde = c.getImageData(20, 540, 1, 1).data, foto = c.getImageData(540, 1060, 1, 1).data;
    return { borde: [...borde].slice(0, 3), foto: [...foto].slice(0, 3) };`);
  ok('Entera rellena el costado con la foto desenfocada, no con negro', franja.borde.reduce((a, b) => a + b, 0) > 60, JSON.stringify(franja));
  if (CAPTURAS) {
    const b64 = await js(`const u8 = await Calco.renderFinal('image/png');
      let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s);`);
    fs.writeFileSync(path.join(CAPTURAS, 'final-entera.png'), Buffer.from(b64, 'base64'));
  }
  await tecla('Z', ['control']);
  await dormir(300);
  ok('Ctrl+Z vuelve a Llenar', await js(`return Calco.escena.fondo.ajuste`) === 'llenar');
  await tecla('Z', ['control']);
  await dormir(500);
  ok('y otro Ctrl+Z vuelve a la story, con el meme exacto donde estaba', await js(`const c = Calco.escena.capas[0]; return String(Calco.tamano()) === '1080,1920' && c.x === ${story.x} && c.y === ${story.y} && c.ancho === ${story.ancho}`));
  await formato('Original');
  ok('Original toma el tamaño de la foto', String(await js(`return Calco.tamano()`)) === '1500,2000');
  ok('y queda guardado para el próximo documento', JSON.parse(fs.readFileSync(path.join(DIR, 'settings.json'), 'utf8')).formato === 'original');
  await formato('Story');
  ok('Story lo devuelve a 1080×1920', String(await js(`return Calco.tamano()`)) === '1080,1920');

  console.log('\n5c. Quitar fondo');
  // Un sticker de prueba: un círculo rojo con un cuadrado azul adentro, sobre blanco liso.
  await js(`const o = new OffscreenCanvas(600, 600), g = o.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 600, 600);
    g.fillStyle = '#d0302a'; g.beginPath(); g.arc(300, 300, 180, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a50d0'; g.fillRect(250, 250, 100, 100);
    await Calco.recibir(await o.convertToBlob());`);
  await dormir(450);
  const sticker = await js(`const c = Calco.sel; return { iw: c.iw, x: c.x, y: c.y, ancho: c.ancho }`);
  ok('el panel del meme ofrece Quitar fondo y Varita', await js(`return !!document.getElementById('cc-quitar-fondo') && !!document.getElementById('cc-varita')`));
  const gq = await fueraDeGrilla(CAPTURAS && 'recorte-panel');
  ok('con los botones nuevos, sigue en la grilla', gq.malos === 0, `${gq.malos} bloques, el primero en ${gq.primero}`);
  await js(`document.getElementById('cc-varita').click()`);
  await dormir(400);
  ok('la varita se prende y ofrece la tolerancia', await js(`return Calco.varita && !!document.getElementById('cc-tolerancia')`));
  // Clic en el blanco, cerca de la esquina de arriba a la izquierda del meme.
  await js(`const c = Calco.sel, h = c.ancho * c.ih / c.iw; await Calco.clicVarita(c.x - c.ancho / 2 + 6, c.y - h / 2 + 6, false);`);
  await dormir(300);
  const conVarita = await js(`const c = Calco.sel; return { iw: c.iw, ih: c.ih, recortado: c.recortado }`);
  ok('la varita borra el blanco y el meme queda del tamaño del círculo', conVarita.recortado && conVarita.iw >= 355 && conVarita.iw <= 370, JSON.stringify(conVarita));
  await tecla('Z', ['control']);
  await dormir(300);
  ok('Ctrl+Z devuelve el blanco', await js(`return Calco.sel?.iw ?? Calco.escena.capas.at(-1).iw`) === 600);
  await tecla('Escape');
  await dormir(300);
  ok('Esc suelta la varita', !(await js(`return Calco.varita`)));
  await js(`const c = Calco.escena.capas.at(-1); if (Calco.sel !== c) document.querySelector('#cc-lista .py-list__row[data-id="' + c.id + '"]').click();`);
  await dormir(400);
  if (HAY_MODELO) {
    const t0 = Date.now();
    await js(`await Calco.quitarFondo()`);
    const ms = Date.now() - t0;
    const ia = await js(`const c = Calco.sel; const o = new OffscreenCanvas(c.iw, c.ih), g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c.bmp, 0, 0);
      const a = (x, y) => g.getImageData(x, y, 1, 1).data[3];
      return { iw: c.iw, ih: c.ih, recortado: c.recortado, esquina: a(3, 3), centro: a(c.iw >> 1, c.ih >> 1), x: c.x, y: c.y };`);
    ok(`la IA deja solo el círculo (${(ms / 1000).toFixed(1)} s)`, ia.recortado && ia.iw <= 400 && ia.esquina < 30 && ia.centro > 225, JSON.stringify(ia));
    ok('y el círculo no se movió de lugar', Math.abs(ia.x - sticker.x) < 3 && Math.abs(ia.y - sticker.y) < 3, JSON.stringify([ia.x, ia.y, sticker.x, sticker.y]));
    if (CAPTURAS) {
      for (const est of ['flotante', 'pegado', 'pixel']) {
        const b64 = await js(`const c = Calco.sel, antes = { ...c }, e = Calco.ESTILOS['${est}'];
          Object.assign(c, { estilo: '${est}', radio: e.radio, sombra: e.sombra });
          const u8 = await Calco.renderFinal('image/png'); Object.assign(c, antes);
          let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s);`);
        fs.writeFileSync(path.join(CAPTURAS, `recorte-${est}.png`), Buffer.from(b64, 'base64'));
      }
    }
    await js(`document.getElementById('cc-restaurar').click()`);
    await dormir(400);
    ok('Volver al original lo deja exacto como entró', await js(`const c = Calco.sel; return c.iw === 600 && !c.recortado && Math.abs(c.x - ${sticker.x}) < 0.01 && Math.abs(c.y - ${sticker.y}) < 0.01 && Math.abs(c.ancho - ${sticker.ancho}) < 0.01`));
  } else {
    console.log('  (sin el modelo en data/modelos: la IA no se prueba)');
  }
  await js(`const c = Calco.escena.capas.at(-1); Calco.escena.capas.pop();`);
  await tecla('Escape');
  await dormir(300);

  console.log('\n5d. Pasar el fondo a meme');
  await formato('Original');
  const capasAntesFondo = await js(`return Calco.escena.capas.length`);
  ok('el panel del fondo ofrece Quitar fondo y Pasar a meme', await js(`return !!document.getElementById('cc-fondo-recortar') && !!document.getElementById('cc-fondo-meme')`));
  const gpm = await fueraDeGrilla(CAPTURAS && 'fondo-panel');
  ok('con los botones del fondo, sigue en la grilla', gpm.malos === 0, `${gpm.malos} bloques, el primero en ${gpm.primero}`);
  await js(`document.getElementById('cc-fondo-meme').click()`);
  await dormir(450);
  ok('Pasar a meme deja la foto como la capa de abajo, elegida, y el fondo vacío',
    await js(`const c = Calco.escena.capas[0]; return !Calco.escena.fondo && Calco.escena.capas.length === ${capasAntesFondo + 1} && Calco.sel === c && c.iw === 1500 && !!document.getElementById('cc-quitar-fondo')`));
  ok('en Original, el lienzo conserva el tamaño de la foto', String(await js(`return Calco.tamano()`)) === '1500,2000');

  // Sin foto atrás es cuando importa el archivo: JPG la pinta de negro, PNG la deja transparente.
  await js(`document.querySelector('#cc-lista .py-list__row[data-id="fondo"]').click()`);
  await dormir(450);
  ok('sin foto, el panel del fondo ofrece JPG y PNG', await js(`return !!document.querySelector('#cc-salida [data-v="png"]') && document.querySelector('#cc-salida [data-v="jpg"]').getAttribute('aria-pressed') === 'true'`));
  const gs = await fueraDeGrilla(CAPTURAS && 'fondo-vacio-panel');
  ok('con el selector de archivo, sigue en la grilla', gs.malos === 0, `${gs.malos} bloques, el primero en ${gs.primero}`);
  await js(`document.querySelector('#cc-salida [data-v="png"]').click()`);
  await dormir(400);
  ok('PNG se elige y queda guardado', await js(`return document.querySelector('#cc-salida [data-v="png"]').getAttribute('aria-pressed') === 'true' && (await window.pyrite.settings.get()).archivo === 'png'`));
  ok('el botón Exportar dice PNG', /PNG/.test(await js(`return document.getElementById('cc-exportar').dataset.pista`)));
  if (CAPTURAS) await fueraDeGrilla('fondo-vacio-png');
  await js(`document.getElementById('cc-exportar').click()`);
  let png = null;
  for (let i = 0; i < 40 && !png; i++) { await dormir(100); png = fs.readdirSync(SALIDA).find((f) => f.endsWith('.png')); }
  ok('Exportar escribe un PNG', !!png);
  if (png) ok('del tamaño del documento', JSON.stringify(nativeImage.createFromPath(path.join(SALIDA, png)).getSize()) === '{"width":1500,"height":2000}');
  // Lo que no tapa ninguna capa: transparente en PNG, negro en JPG.
  const alfa = await js(`const capas = Calco.escena.capas; Calco.escena.capas = [];
    const leer = async (tipo) => { const b = await createImageBitmap(new Blob([await Calco.renderFinal(tipo, 0.92)]));
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true }); c.drawImage(b, 0, 0);
      return [...c.getImageData(2, 2, 1, 1).data]; };
    const r = { png: await leer('image/png'), jpg: await leer('image/jpeg') };
    Calco.escena.capas = capas; return r;`);
  ok('lo de atrás sale transparente en PNG y negro en JPG', alfa.png[3] === 0 && alfa.jpg[3] === 255 && alfa.jpg[0] < 10, JSON.stringify(alfa));
  await tecla('Z', ['control']);
  await dormir(450);
  ok('Ctrl+Z la devuelve al fondo', await js(`return !!Calco.escena.fondo && Calco.escena.capas.length === ${capasAntesFondo}`));
  // Con foto atrás no hay nada transparente: aunque PNG quede elegido, sale JPG.
  ok('con la foto de vuelta, Exportar vuelve a decir JPG', /JPG/.test(await js(`return document.getElementById('cc-exportar').dataset.pista`)));
  await formato('Story');

  console.log('\n6. Ajustes y vuelta');
  await ir('ajustes');
  await js(`document.querySelector('#aj-estilo [data-v="pegado"]').click()`);
  await dormir(300);
  ok('el estilo de entrada se guarda', JSON.parse(fs.readFileSync(path.join(DIR, 'settings.json'), 'utf8')).estilo === 'pegado');
  const ga = await fueraDeGrilla(CAPTURAS && 'ajustes');
  ok('Ajustes en la grilla', ga.malos === 0, `${ga.malos} bloques, el primero en ${ga.primero}`);
  await ir('editor');
  ok('al volver, la escena sigue entera y dibujada', await js(`const c = document.getElementById('cc-lienzo'); const d = c.getContext('2d').getImageData(10, c.height - 10, 1, 1).data;
    return Calco.escena.capas.length === 2 && !!Calco.escena.fondo && d[0] + d[1] + d[2] > 60;`));
  await js(`${FABRICA} await Calco.recibir(await hacer(500, 500, '#204060', '#40a0c0', 'OTRO'));`);
  await dormir(450);
  ok('un meme nuevo entra con el estilo de entrada', await js(`return Calco.escena.capas.at(-1).estilo`) === 'pegado');
  await tecla('Delete');
  ok('Supr lo borra', await js(`return Calco.escena.capas.length`) === 2);

  if (PORTAPAPELES) await portapapeles();

  console.log('\n6c. La bandeja');
  ok('hay ícono en la bandeja', require('../src/bandeja.cjs').existe());
  await ir('ajustes');
  ok('el interruptor de la bandeja arranca prendido', await js(`return document.getElementById('aj-tray')?.checked === true`));
  ok('y la fila de actualizaciones dice que acá no hay nada que actualizar', await js(`return /código fuente/.test(document.getElementById('aj-update-fila')?.textContent || '')`));
  await ir('editor');
  const capasAntes = await js(`return Calco.escena.capas.length`);
  await js(`document.getElementById('win-close').click()`);
  await dormir(400);
  ok('la X esconde la ventana en vez de cerrarla', !win.isDestroyed() && !win.isVisible());
  ok('y no vuelve a avisar lo de la bandeja', JSON.parse(fs.readFileSync(path.join(DIR, 'settings.json'), 'utf8')).avisoBandeja === true);
  win.show();
  await dormir(400);
  ok('al volver, la story sigue armada', await js(`return Calco.escena.capas.length`) === capasAntes && capasAntes > 0);

  console.log('\n7. La consola');
  ok('sin errores ni advertencias del renderer', consola.length === 0, consola.slice(0, 3).join(' · '));
}

/** Solo con --portapapeles: pisa el portapapeles real, así que quien lo corra lo respalda antes. */
async function portapapeles() {
  console.log('\n6b. El portapapeles (pisa el tuyo)');
  const { clipboard, ClipboardItem } = require('electron');
  const { execFileSync } = require('child_process');
  const capas = () => js(`return Calco.escena.capas.length`);
  const ultima = () => js(`const c = Calco.escena.capas.at(-1); return c.iw + 'x' + c.ih`);
  // Una captura de 320×180, como la que deja ShareX.
  const px = Buffer.alloc(320 * 180 * 4, 0);
  for (let i = 0; i < px.length; i += 4) { px[i] = 60; px[i + 1] = 160; px[i + 2] = 220; px[i + 3] = 255; }
  const png = nativeImage.createFromBitmap(px, { width: 320, height: 180 }).toPNG();
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  const antes = await capas();
  await tecla('V', ['control']);
  await dormir(700);
  ok('Ctrl+V con una imagen copiada suma una capa', await capas() === antes + 1);
  ok('y es la imagen copiada, de 320×180', await ultima() === '320x180', await ultima());

  // Archivos copiados en el Explorador.
  const archivo = path.join(DIR, 'copiada.png');
  fs.writeFileSync(archivo, nativeImage.createFromBitmap(Buffer.alloc(240 * 400 * 4, 200), { width: 240, height: 400 }).toPNG());
  execFileSync('powershell', ['-NoProfile', '-Command', `Set-Clipboard -Path '${archivo}'`]);
  await tecla('V', ['control']);
  await dormir(700);
  ok('Ctrl+V con un archivo copiado en el Explorador lo suma', await capas() === antes + 2 && await ultima() === '240x400', await ultima());

  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  await js(`document.getElementById('cc-copiar').click()`);
  await dormir(1500);
  const items = await clipboard.read();
  const item = items.find((i) => i.types.includes('image/png'));
  const copiada = item ? nativeImage.createFromBuffer(Buffer.from(await (await item.getType('image/png')).arrayBuffer())).getSize() : null;
  ok('Copiar deja la story de 1080×1920 en el portapapeles', copiada?.width === 1080 && copiada?.height === 1920, JSON.stringify(copiada));
}

app.whenReady().then(async () => {
  try {
    await correr();
  } catch (err) {
    fail++;
    console.log(`  FALLA el humo se cortó: ${err.stack || err}`);
  }
  console.log(`\n═══ ${pass} ok · ${fail} fallas ═══`);
  process.exitCode = fail ? 1 : 0;
  fs.rmSync(DIR, { recursive: true, force: true });
  // app.exit() no pasa por will-quit: sin esto el ícono queda de fantasma en la bandeja.
  require('../src/bandeja.cjs').destruir();
  app.exit(process.exitCode);
});
