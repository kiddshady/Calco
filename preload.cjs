'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   PYRITE — preload (heredado de Onyx)
   La única puerta entre el renderer y el sistema. Todo lo que NO esté acá, el
   renderer no lo puede hacer: no tiene require, ni fs, ni acceso al proceso
   principal. Esa es la idea.

   Regla: exponé funciones, nunca objetos de Electron. `ipcRenderer` en el
   window anula por completo el aislamiento de contexto.
   ═══════════════════════════════════════════════════════════════════════════ */

const { contextBridge, ipcRenderer } = require('electron');

/** Desenvuelve {ok,data|error} y convierte el error en una excepción real. */
const call = async (channel, ...args) => {
  const res = await ipcRenderer.invoke(channel, ...args);
  if (!res?.ok) throw new Error(res?.error || `Falló ${channel}`);
  return res.data;
};

const escuchar = (canal, cb) => {
  const handler = (_e, value) => cb(value);
  ipcRenderer.on(canal, handler);
  return () => ipcRenderer.off(canal, handler);
};

contextBridge.exposeInMainWorld('pyrite', {
  info: () => call('app:info'),

  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
    close: () => ipcRenderer.send('win:close'),
    isMaximized: () => ipcRenderer.invoke('win:is-maximized'),
    onMaximized: (cb) => escuchar('win:maximized', cb),
    /** El renderer le pasa a la ventana el fondo de la paleta activa. */
    setBackground: (hex) => ipcRenderer.send('win:set-bg', hex),
    /** Escala entera: { z: píxeles reales por lógico, s: escala de Windows, posibles: [2,3…] }. */
    escalas: () => ipcRenderer.invoke('win:scales'),
    escalar: (z) => ipcRenderer.invoke('win:set-scale', z),
    onEscala: (cb) => escuchar('win:scale', cb),
  },

  settings: {
    get: () => call('settings:get'),
    save: (patch) => call('settings:save', patch),
  },

  /** Documento suelto: un borrador, un caché, el último estado de la UI. */
  doc: {
    read: (name, fallback = null) => call('doc:read', name, fallback),
    write: (name, data) => call('doc:write', name, data),
  },

  /** Calco: guardar el JPG o el PNG, copiarlo, mandarlo al celu y leer el portapapeles. */
  calco: {
    guardar: (bytes) => call('calco:guardar', bytes),
    mostrar: (file) => call('calco:mostrar', file),
    carpeta: () => call('calco:carpeta'),
    umbral: (file) => call('calco:umbral', file),
    copiar: (bytes) => call('calco:copiar', bytes),
    portapapeles: () => call('calco:portapapeles'),
  },

  /** Quitar el fondo con IA: el modelo se baja una vez; recortar recibe RGBA de 1024×1024. */
  recorte: {
    estado: () => call('recorte:estado'),
    bajar: () => call('recorte:bajar'),
    correr: (rgba) => call('recorte:correr', rgba),
    onAvance: (cb) => escuchar('recorte:avance', cb),
  },

  /** La story a medio armar. `onVaciar` llega al salir: hay que escribirla y contestar con `vaciado`. */
  borrador: {
    leer: () => call('borrador:leer'),
    imagen: (id, bytes) => call('borrador:imagen', id, bytes),
    guardar: (escena) => call('borrador:guardar', escena),
    firme: () => call('borrador:firme'),
    borrar: () => call('borrador:borrar'),
    apartar: () => call('borrador:apartar'),
    onVaciar: (cb) => escuchar('borrador:vaciar', cb),
    vaciado: () => ipcRenderer.send('borrador:vaciado'),
  },

  /** Actualizaciones: el estado entero llega en cada cambio (src/actualizador.cjs). */
  update: {
    estado: () => call('update:estado'),
    buscar: (opts) => call('update:buscar', opts),
    descargar: () => call('update:descargar'),
    instalar: () => call('update:instalar'),
    onCambio: (cb) => escuchar('update:cambio', cb),
  },

  /** Colección: una carpeta con un archivo por ítem. */
  col: (name) => ({
    list: () => call('col:list', name),
    get: (id) => call('col:get', name, id),
    save: (item) => call('col:save', name, item),
    remove: (id) => call('col:remove', name, id),
    nextId: (prefix) => call('col:next-id', name, prefix),
  }),
});
