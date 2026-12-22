'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   CALCO — actualizaciones (el de Verba, que es el de Quartz)

   No hay servidor propio ni endpoint que mantener: `electron-builder` ya sube
   un `latest.yml` a cada release de GitHub, y `electron-updater` lo lee. La
   lista de versiones ES la lista de releases del repo.

   El criterio es el de Quartz: automático. 
   `autoDescargar` hace que una versión nueva se
   baje sola apenas aparece, y entra la próxima vez que se cierra la app
   (autoInstallOnAppQuit). Reiniciar antes queda en la statusbar y en Ajustes.

   ── Dónde NO funciona ──────────────────────────────────────────────────────
   Y hay que decirlo en pantalla, no fallar en silencio:

   · **Desde el código fuente** (`npm start`): no hay nada que reemplazar.
     electron-updater directamente tira una excepción si se lo pide.
   · **La versión portable**: es un solo .exe que el usuario dejó donde quiso;
     no hay instalación que actualizar. electron-builder marca ese caso con
     PORTABLE_EXECUTABLE_FILE en el entorno, y es la única forma de saberlo
     desde adentro.

   Nada se instala sin la firma de Fran (src/firma/barrera.cjs): cada release la
   trae en su latest.yml y acá se comprueba contra el instalador bajado.

   El módulo carga con Node pelado a propósito —los require de Electron van
   defensivos, igual que en store.cjs— para poder probar las decisiones sin
   levantar la app. Portado de Quire, donde está probado de punta a punta.
   ═══════════════════════════════════════════════════════════════════════════ */

let electronApp = null;
try { electronApp = require('electron').app; } catch { /* fuera de Electron */ }

/* electron-updater se carga tarde, adentro de iniciar(): requiere Electron y no
   tiene por qué existir cuando este archivo se abre desde un test. */
let autoUpdater = null;
let barrera = null;
const { ponerBarrera } = require('./firma/barrera.cjs');
const { APP_ID } = require('./firma/app.cjs');

const RELEASES = 'https://github.com/kiddshady/Calco/releases';

/* ── La decisión, aparte de todo lo demás ───────────────────────────────────
   Función pura: entra en qué condiciones corre la app, sale si se puede
   actualizar sola y, si no, qué contarle al usuario. */

/**
 * @param {{empaquetada:boolean, portable:boolean}} ctx
 * @returns {{ok:boolean, motivo:string}}
 */
function soporte({ empaquetada = false, portable = false } = {}) {
  if (!empaquetada) {
    return { ok: false, motivo: 'Estás corriendo Calco desde el código fuente. Acá no hay nada que actualizar: usá git.' };
  }
  if (portable) {
    return { ok: false, motivo: 'La versión portable no se actualiza sola: es un solo archivo que dejaste donde quisiste. Bajate el ejecutable nuevo y reemplazá el que tenés.' };
  }
  return { ok: true, motivo: '' };
}

/* ── Estado ─────────────────────────────────────────────────────────────────
   Uno solo, y el renderer lo recibe entero en cada cambio. Es chico y así no
   hay forma de que las dos mitades queden diciendo cosas distintas. */

const VACIO = {
  fase: 'inactivo',   // inactivo · sin-soporte · buscando · al-dia
  //                     disponible · descargando · listo · error
  actual: '',
  version: null,
  nombre: null,
  bytes: 0,
  progreso: { pct: 0, transferido: 0, total: 0, bps: 0 },
  motivo: '',
  error: '',
  sinFirma: null,     // la versión que se rechazó por la firma
  url: RELEASES,
  /* Si la última búsqueda la pidió el usuario. Sin esto, un "estás al día" o un
     error de red aparecerían como cartel en cada arranque, que es exactamente
     lo que hace que la gente odie a los actualizadores. */
  manual: false,
};

let estado = { ...VACIO };
let dameVentana = null;

function fijar(parche) {
  estado = { ...estado, ...parche };
  const win = dameVentana?.();
  if (win && !win.isDestroyed()) win.webContents.send('update:cambio', estado);
  return estado;
}

/** El error de electron-updater viene con stack y URL adentro. Alcanza la primera línea. */
function mensaje(err) {
  const texto = String(err?.message || err || 'Error desconocido').split('\n')[0].trim();
  if (/ENOTFOUND|ENETUNREACH|EAI_AGAIN|getaddrinfo/i.test(texto)) return 'No se pudo llegar a GitHub. ¿Hay internet?';
  if (/ETIMEDOUT|ESOCKETTIMEDOUT/i.test(texto)) return 'GitHub no contestó a tiempo.';
  if (/404/.test(texto)) return 'La versión nueva no tiene el archivo que hace falta para actualizar.';
  return texto;
}

/** El peso del instalador, para poder decirlo ANTES de empezar a bajarlo. */
const tamanoDe = (info) => Number(info?.files?.[0]?.size) || 0;

/* ── Arranque ───────────────────────────────────────────────────────────────
   El segundo argumento es para los tests: un actualizador falso y en qué
   condiciones fingir que corre la app. Sin él, todo sale del entorno. */

function iniciar(getWin, {
  empaquetada = !!electronApp?.isPackaged,
  portable = !!process.env.PORTABLE_EXECUTABLE_FILE,
  updater = null,
  autoDescargar = false,
  firma = {},          // solo los tests: su clave y la versión instalada
} = {}) {
  dameVentana = getWin;
  estado = { ...VACIO, actual: electronApp?.getVersion() || '' };

  const s = soporte({ empaquetada, portable });
  if (!s.ok) { fijar({ fase: 'sin-soporte', motivo: s.motivo }); return; }

  autoUpdater = updater || require('electron-updater').autoUpdater;
  autoUpdater.autoDownload = false;
  /* Si nunca hacés click en "reiniciar", la actualización entra igual la próxima
     vez que cerrás Calco. Es la parte que hace que esto sirva de verdad. */
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;

  barrera = ponerBarrera(autoUpdater, {
    appId: APP_ID,
    actual: () => estado.actual,
    alRechazar: (version) => fijar({ fase: 'error', sinFirma: version, error: `Calco ${version} no viene con una firma válida, así que no se instala` }),
    ...firma,
  });

  autoUpdater.on('checking-for-update', () => fijar({ fase: 'buscando', error: '', sinFirma: null }));

  autoUpdater.on('update-available', (info) => {
    if (!barrera.ofrecible(info)) return;
    fijar({
      fase: 'disponible',
      version: info?.version || null,
      nombre: String(info?.releaseName || '').trim() || `Calco ${info?.version || ''}`.trim(),
      bytes: tamanoDe(info),
      url: info?.version ? `${RELEASES}/tag/v${info.version}` : RELEASES,
    });
    // la descarga va después de que buscar() termine: no se encima con su promesa
    if (autoDescargar) setImmediate(() => { descargar(); });
  });

  autoUpdater.on('update-not-available', () => fijar({ fase: 'al-dia', version: null }));

  autoUpdater.on('download-progress', (p) => fijar({
    fase: 'descargando',
    progreso: {
      pct: Math.max(0, Math.min(1, Number(p?.percent || 0) / 100)),
      transferido: Number(p?.transferred) || 0,
      total: Number(p?.total) || 0,
      bps: Number(p?.bytesPerSecond) || 0,
    },
  }));

  autoUpdater.on('update-downloaded', async (info) => {
    if (!await barrera.bajada(info)) return;
    fijar({
      fase: 'listo',
      version: info?.version || estado.version,
      progreso: { ...estado.progreso, pct: 1 },
    });
  });

  autoUpdater.on('error', (err) => fijar({ fase: 'error', error: mensaje(err) }));
}

/* ── Lo que puede pedir el renderer ─────────────────────────────────────── */

const leer = () => estado;

/** electron-updater emite 'error' Y rechaza la promesa con el mismo error. Si
    ya llegó por el evento, avisarlo de nuevo sería un segundo cartel. */
function fallo(err) {
  const error = mensaje(err);
  if (estado.fase !== 'error' || estado.error !== error) fijar({ fase: 'error', error });
}

async function buscar({ manual = false } = {}) {
  if (!autoUpdater || estado.fase === 'sin-soporte') return estado;
  // Una búsqueda en curso, una descarga andando o una ya bajada no se pisan: con
  // la de cada cuatro horas, el botón «Reiniciar» se iba y volvía.
  if (['buscando', 'descargando', 'listo'].includes(estado.fase)) return estado;

  /* `manual` se anota sin avisar. Avisarlo acá mandaba el desenlace de la
     búsqueda ANTERIOR con el `manual` nuevo puesto —un "al día" viejo, un error
     viejo— y el renderer le ponía cartel como si acabara de pasar: un clic en
     "Buscar actualizaciones" mostraba "Estás al día" dos veces. Lo primero que
     se avisa de esta búsqueda es 'buscando', y lo emite electron-updater. */
  estado = { ...estado, manual };
  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    fallo(err);
  }
  return estado;
}

async function descargar() {
  if (!autoUpdater || estado.fase !== 'disponible') return estado;
  fijar({ fase: 'descargando', progreso: { ...VACIO.progreso, total: estado.bytes } });
  try {
    await autoUpdater.downloadUpdate();
  } catch (err) {
    fallo(err);
  }
  return estado;
}

async function instalar() {
  if (!autoUpdater || estado.fase !== 'listo') return false;
  if (!await barrera.lista()) return false;
  /* quitAndInstall cierra la app. Llamarlo adentro del handler de IPC deja al
     renderer esperando una respuesta que ya no va a llegar nunca: primero se
     contesta, después se cierra. */
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return true;
}

module.exports = { soporte, iniciar, leer, buscar, descargar, instalar, mensaje, RELEASES };
