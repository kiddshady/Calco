'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   Calco — bandeja del sistema (el molde es el de Verba, que es el de Apex)

   El ícono al lado del reloj. Es lo que hace que cerrar la ventana no sea
   cerrar Calco: con `cerrarAlTray` la X la esconde, la story queda armada tal
   cual y desde acá se vuelve.

   El menú es NATIVO, lo pinta Windows: es el único lugar de la app donde no
   mandan los estilos de Pyrite. Por eso lleva lo mínimo, abrir y salir.
   ═══════════════════════════════════════════════════════════════════════════ */

const { Tray, Menu, nativeImage } = require('electron');
const path = require('path');

/* El .ico y no el .png: trae el dibujo hecho a mano para cada tamaño (16, 20,
   24, 32…, tools/marca.mjs) y Windows elige el que corresponde a la escala del
   monitor. Achicar el PNG grande ensuciaría el pixel art. */
const ICONO = path.join(__dirname, '..', 'build', 'icon.ico');

let tray = null;

/**
 * Crea el ícono. `mostrar` trae la ventana al frente; `salir` termina Calco de
 * verdad (con la X escondiendo, este menú es el único lugar desde donde se
 * puede). Llamarla dos veces no crea dos íconos.
 */
function crear({ mostrar, salir }) {
  if (tray) return tray;
  // Si el ícono no viajó, la imagen viene vacía en vez de tirar: Windows pinta
  // un hueco, que es mejor que quedarse sin bandeja y sin forma de volver.
  tray = new Tray(nativeImage.createFromPath(ICONO));
  tray.setToolTip('Calco');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir Calco', click: mostrar },
    { type: 'separator' },
    { label: 'Salir', click: salir },
  ]));
  // Click izquierdo: mostrar, nunca alternar. Un toggle acá esconde la ventana
  // justo cuando alguien la fue a buscar.
  tray.on('click', mostrar);
  return tray;
}

/** Sin esto, el ícono queda de fantasma en la bandeja hasta que pasás el mouse. */
function destruir() {
  if (!tray) return;
  tray.destroy();
  tray = null;
}

module.exports = { crear, destruir, existe: () => !!tray && !tray.isDestroyed() };
