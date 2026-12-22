'use strict';

/* Salir de Calco recién hecho un cambio, sin darle tiempo al guardado del
   segundo siguiente. Dos pasadas en procesos aparte: la primera arma una story y
   sale; la segunda abre y tiene que encontrarla. Con --x, sale con la X y la
   bandeja apagada en vez de por el menú. */

const { app, BrowserWindow } = require('electron');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const pasada = process.env.SALIDA_PASADA;
if (!pasada) {
  let fallas = 0;
  for (const modo of ['menu', 'x']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'calco-salida-'));
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ avisoBandeja: true, cerrarAlTray: modo !== 'x' }));
    for (const n of ['1', '2']) {
      const r = spawnSync(process.execPath, [__filename], { encoding: 'utf8', timeout: 40000,
        env: { ...process.env, CALCO_DATA: dir, SALIDA_PASADA: n, SALIDA_MODO: modo } });
      const dicho = (r.stdout || '').split('\n').filter((l) => /^ {2}(ok|FALLA)/.test(l));
      console.log(`${modo} · pasada ${n}\n${dicho.join('\n') || `  FALLA no dijo nada (${r.status}) ${r.stderr?.slice(-400)}`}`);
      if (!dicho.length || dicho.some((l) => l.includes('FALLA'))) fallas++;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(fallas ? 'CON FALLAS' : 'todo ok');
  process.exit(fallas ? 1 : 0);
}

const ok = (n, c, x = '') => console.log(`  ${c ? 'ok  ' : 'FALLA'} ${n} ${c ? '' : x}`);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
require('../main.cjs');

app.whenReady().then(async () => {
  let win;
  const js = (c) => win.webContents.executeJavaScript(`(async () => { ${c} })()`, true);
  for (let i = 0; i < 150; i++) {
    win = BrowserWindow.getAllWindows()[0];
    if (win && await js(`return !!window.Calco && !document.getElementById('boot-splash') && !!document.getElementById('cc-lienzo')`).catch(() => false)) break;
    await dormir(100);
  }
  if (pasada === '1') {
    await js(`const o = new OffscreenCanvas(900, 1600), g = o.getContext('2d'); g.fillStyle = '#336699'; g.fillRect(0, 0, 900, 1600);
      await Calco.recibir(await o.convertToBlob()); await Calco.recibir(await o.convertToBlob()); Calco.sel.rot = 77;
      document.getElementById('cc-dup').click();`);
    ok('la story está armada y todavía no se guardó', !fs.existsSync(path.join(process.env.CALCO_DATA, 'borrador', 'escena.json')));
    if (process.env.SALIDA_MODO === 'x') win.close(); else app.quit();
  } else {
    const r = await js(`const e = Calco.escena; return { fondo: e.fondo?.iw, capas: e.capas.length, rot: e.capas[1]?.rot }`);
    ok('al abrir de nuevo está entera', r.fondo === 900 && r.capas === 2 && r.rot === 77, JSON.stringify(r));
    app.exit(0);
  }
});
