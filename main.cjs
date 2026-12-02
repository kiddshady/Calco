'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   PYRITE — proceso principal
   Dos trabajos que no se pueden resolver con CSS.

   ── 1. Que la ventana aparezca sin un solo frame blanco (heredado de Onyx) ──
   Hay dos destellos distintos. El de contenido se mata con `show:false` +
   `backgroundColor` oscuro + el splash inline. El del compositor de Windows no
   se puede evitar: se provoca donde nadie lo ve. Por eso la ventana nace en
   x:-20000, hace su primer show() ahí y recién 200 ms después se mueve a su
   lugar. No bajes los 200 ms: con 120 el destello vuelve de forma intermitente.
   Y Electron ≥ 40: desde esa versión el frame fantasma de minimizar→restaurar
   se pinta con el `backgroundColor` de la ventana; antes era blanco fijo.

   ── 2. La escala entera ────────────────────────────────────────────────────
   El renderer mide todo en píxeles LÓGICOS: un píxel gordo de pixel art. Acá se
   decide cuántos píxeles reales ocupa cada uno, y tiene que ser un entero o
   todo sale borroso. La cuenta es

       zoomFactor = escala / factorDePantalla

   donde `escala` es el ajuste del usuario (2, 3 o 4) y `factorDePantalla` es
   la escala de Windows del monitor (1, 1.25, 1.5…). Así un monitor al 125 % no
   rompe nada: el zoom lo compensa y cada píxel lógico sigue siendo 2×2 reales.
   Por lo mismo el menú de la app no existe: sus atajos de zoom (Ctrl + / −)
   dejarían la escala en un valor cualquiera.
   ═══════════════════════════════════════════════════════════════════════════ */

const { app, BrowserWindow, ipcMain, screen, shell, Menu } = require('electron');
const path = require('path');
const ipc = require('./src/ipc.cjs');
const store = require('./src/store.cjs');
const PALETAS = require('./src/paletas.json');

/* Tamaños en píxeles lógicos. 680×440 es con lo que nace: el editor quiere alto para la story. */
const LOGICO_W = 680;
const LOGICO_H = 440;
const MIN_LW = 480;
const MIN_LH = 300;
const ESCALAS = [2, 3, 4];

/** @type {BrowserWindow | null} */
let win = null;
let escala = 2;   // píxeles reales por píxel lógico
let factor = 1;   // escala de Windows del monitor donde está la ventana

/** De píxeles lógicos a los DIP en que Electron mide las ventanas. */
const dip = (logico) => Math.ceil((logico * escala) / factor);

/** Las escalas en las que la ventana mínima entra en el monitor actual. */
function escalasPosibles(area) {
  const ok = ESCALAS.filter((z) => (MIN_LW * z) / factor <= area.width && (MIN_LH * z) / factor <= area.height);
  return ok.length ? ok : [ESCALAS[0]];
}

/* ── Estado de la ventana ────────────────────────────────────────────────────
   Recordar tamaño y posición entre sesiones, validando contra las pantallas
   actuales: si el monitor donde estaba ya no existe, la posición guardada
   dejaría la ventana en la nada. */
const winState = store.doc('window', null);

function visibleOn(x, y, w, h) {
  return screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return x + w > a.x + 40 && x < a.x + a.width - 40 && y + h > a.y && y < a.y + a.height - 40;
  });
}

async function loadWindowState(cfg) {
  const s = await winState.read().catch(() => null);
  const hasPos = Number.isFinite(s?.x) && Number.isFinite(s?.y)
    && visibleOn(s.x, s.y, Number(s.width) || 200, Number(s.height) || 200);
  const display = hasPos
    ? screen.getDisplayMatching({ x: s.x, y: s.y, width: s.width, height: s.height })
    : screen.getPrimaryDisplay();
  const a = display.workArea;

  factor = display.scaleFactor || 1;
  const posibles = escalasPosibles(a);
  escala = posibles.includes(cfg.escala) ? cfg.escala : posibles[0];

  const width = Math.min(a.width, Math.max(dip(MIN_LW), Number(s?.width) || dip(LOGICO_W)));
  const height = Math.min(a.height, Math.max(dip(MIN_LH), Number(s?.height) || dip(LOGICO_H)));
  const pos = hasPos ? { x: s.x, y: s.y }
    : { x: Math.round(a.x + (a.width - width) / 2), y: Math.round(a.y + (a.height - height) / 2) };
  return { width, height, maximized: !!s?.maximized, ...pos };
}

let saveTimer = null;
function saveWindowState() {
  if (!win || win.isDestroyed()) return;
  clearTimeout(saveTimer);
  // Debounce: arrastrar una ventana emite decenas de eventos por segundo.
  saveTimer = setTimeout(() => {
    if (!win || win.isDestroyed()) return;
    // Si la ventana cambió de monitor, puede haber cambiado la escala de Windows.
    const f = screen.getDisplayMatching(win.getBounds()).scaleFactor || 1;
    if (f !== factor) { factor = f; aplicarEscala(); }
    // Se guarda el bounds NORMAL: con el maximizado, al desmaximizar la próxima
    // vez la ventana queda del tamaño de la pantalla y sin poder volver.
    const b = win.getNormalBounds();
    winState.write({ x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() })
      .catch((err) => console.error('[window] no se pudo guardar el estado:', err.message));
  }, 400);
}

function aplicarEscala() {
  if (!win || win.isDestroyed()) return;
  win.webContents.setZoomFactor(escala / factor);
  const mw = dip(MIN_LW), mh = dip(MIN_LH);
  win.setMinimumSize(mw, mh);
  if (!win.isMaximized()) {
    const [w, h] = win.getSize();
    if (w < mw || h < mh) win.setSize(Math.max(w, mw), Math.max(h, mh));
  }
  win.webContents.send('win:scale', { z: escala, s: factor });
}

function createWindow(state, cfg) {
  const paleta = PALETAS.paletas[cfg.paleta] ? cfg.paleta : PALETAS.porDefecto;

  win = new BrowserWindow({
    // Nace fuera de pantalla: el flash del compositor ocurre donde nadie lo ve.
    x: -20000,
    y: -20000,
    width: state.width,
    height: state.height,
    minWidth: dip(MIN_LW),
    minHeight: dip(MIN_LH),
    frame: false,
    show: false,
    paintWhenInitiallyHidden: true,
    // El fondo de la paleta, leído del mismo JSON que genera el CSS: no hay copia que sincronizar.
    backgroundColor: PALETAS.paletas[paleta].n1,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      zoomFactor: escala / factor,
    },
  });

  // La paleta, el movimiento y la escala viajan en la URL: renderer/js/arranque.js
  // los aplica antes del primer pintado, así el splash ya nace con los colores del usuario.
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), {
    query: { pal: paleta, mov: cfg.movimiento === 'suave' ? 'suave' : 'cuadros', z: String(escala), s: String(factor) },
  });

  win.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});

  win.once('ready-to-show', () => {
    win.show();
    setTimeout(() => {
      if (!win || win.isDestroyed()) return;
      win.setPosition(state.x, state.y);
      if (state.maximized) win.maximize();
      // Chromium recuerda el zoom por origen y puede pisar el de webPreferences: se reafirma
      // acá, ya con la ventana visible. NO en did-finish-load con la ventana todavía oculta:
      // tocar el zoom o el tamaño antes del primer pintado hace que `ready-to-show` no llegue
      // nunca y la ventana quede invisible para siempre.
      aplicarEscala();
    }, 200);
  });
  // Una recarga con la ventana ya visible (en dev) sí puede reafirmarlo al cargar.
  win.webContents.on('did-finish-load', () => { if (win && win.isVisible()) aplicarEscala(); });

  // En dev, la consola del renderer sale por la terminal y F12 abre las devtools
  // (sin menú de la app no hay otro camino).
  if (process.argv.includes('--dev')) {
    win.webContents.on('console-message', (e) => {
      const level = ['debug', 'info', 'warn', 'error'][e.level] ?? e.level;
      console.log(`[renderer:${level}] ${e.message}`);
    });
    win.webContents.on('did-fail-load', (_e, code, desc, url) => {
      console.error(`[renderer] no cargó (${code} ${desc}) → ${url}`);
    });
    win.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
    });
  }

  const pushMaximized = () => {
    if (win && !win.isDestroyed()) win.webContents.send('win:maximized', win.isMaximized());
  };
  win.on('maximize', () => { pushMaximized(); saveWindowState(); });
  win.on('unmaximize', () => { pushMaximized(); saveWindowState(); });
  win.on('resize', saveWindowState);
  win.on('move', saveWindowState);

  // Nada de navegación fuera de la app; los links externos van al navegador.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.on('closed', () => { win = null; });
}

/* ── Controles de ventana ────────────────────────────────────────────────────
   La titlebar es nuestra (frame:false), así que minimizar/maximizar/cerrar
   los tiene que cablear la app. */
ipcMain.on('win:minimize', () => win && win.minimize());
ipcMain.on('win:toggle-maximize', () => {
  if (!win) return;
  win.isMaximized() ? win.unmaximize() : win.maximize();
});
ipcMain.on('win:close', () => win && win.close());
ipcMain.handle('win:is-maximized', () => (win ? win.isMaximized() : false));

// El renderer manda el fondo de la paleta que tiene puesta: es lo que mantiene
// camuflado el frame fantasma del restore cuando el usuario cambia de paleta.
ipcMain.on('win:set-bg', (_e, hex) => {
  if (win && !win.isDestroyed() && /^#[0-9a-f]{6}$/i.test(String(hex))) win.setBackgroundColor(hex);
});

ipcMain.handle('win:scales', () => {
  const area = win ? screen.getDisplayMatching(win.getBounds()).workArea : screen.getPrimaryDisplay().workArea;
  return { z: escala, s: factor, posibles: escalasPosibles(area) };
});
ipcMain.handle('win:set-scale', async (_e, z) => {
  if (!win || !ESCALAS.includes(z)) return { z: escala, s: factor };
  const area = screen.getDisplayMatching(win.getBounds()).workArea;
  if (!escalasPosibles(area).includes(z)) return { z: escala, s: factor };
  escala = z;
  aplicarEscala();
  await store.saveSettings({ escala }).catch((err) => console.error('[escala] no se pudo guardar:', err.message));
  return { z: escala, s: factor };
});

async function abrir() {
  const cfg = await store.loadSettings();
  createWindow(await loadWindowState(cfg), cfg);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  ipc.register();
  return abrir();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) abrir();
});
