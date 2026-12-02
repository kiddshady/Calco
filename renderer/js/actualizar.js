/* ═══════════════════════════════════════════════════════════════════════════
   CALCO — las actualizaciones, en la cara (el criterio es el de Verba)
   El proceso principal busca al rato de abrir y cada cuatro horas, y una
   versión nueva se baja sola (src/actualizador.cjs). Acá no se interrumpe
   nada: mientras baja y cuando está lista aparece un botón en la barra de
   abajo, un solo aviso cuando ya se bajó, y en Ajustes el estado con su botón.

   Calco no guarda la story en ningún lado: reiniciar con algo armado lo
   pierde, así que antes de hacerlo se pregunta.
   ═══════════════════════════════════════════════════════════════════════════ */

import { avisar, confirmar } from './pyrite.js';

const api = window.pyrite?.update;
let estado = null;
let avisada = null;            // la versión de la que ya se avisó (un aviso por versión)
let ocupada = () => false;     // la app dice si hay una story a medio armar
const oyentes = new Set();

const pct = (s) => Math.round((s.progreso?.pct || 0) * 100);
const megas = (b) => `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace('.', ',')} MB`;

/** La barra de abajo: nada, salvo que haya una versión en camino. */
function pintarBarra() {
  const b = document.getElementById('st-update');
  if (!b) return;
  const s = estado;
  let texto = '';
  if (s?.fase === 'disponible') texto = `Bajar Calco ${s.version}`;
  if (s?.fase === 'descargando') texto = `Bajando Calco ${s.version} · ${pct(s)} %`;
  if (s?.fase === 'listo') texto = `Reiniciar con Calco ${s.version}`;
  b.hidden = !texto;
  b.disabled = s?.fase === 'descargando';
  if (b.textContent !== texto) b.textContent = texto;
  b.dataset.pista = s?.fase === 'listo' ? 'Ya está bajada. Si no reiniciás, entra sola cuando salgas de Calco' : '';
}

function alCambiar(s) {
  const antes = estado;
  estado = s;
  if (!s) return;
  if (s.fase === 'listo' && avisada !== s.version) {
    avisada = s.version;
    avisar(`Calco ${s.version} está lista: reiniciá desde la barra de abajo`);
  } else if (s.manual && s.fase === 'al-dia' && antes?.fase === 'buscando') {
    avisar(`Estás al día: Calco ${s.actual} es la última`);
  } else if (s.fase === 'error' && (s.manual || antes?.fase === 'descargando') && antes?.error !== s.error) {
    avisar(`No se pudo actualizar: ${s.error}`, 'error');
  }
  pintarBarra();
  oyentes.forEach((fn) => fn(s));
}

async function reiniciar() {
  if (ocupada()) {
    const ok = await confirmar({
      titulo: 'Reiniciar Calco',
      texto: 'La story que estás armando no se guarda: si reiniciás ahora, se pierde. Exportala o copiala antes si la querés.',
      si: 'Reiniciar igual',
      peligro: true,
    });
    if (!ok) return;
  }
  api.instalar();
}

/** Lo que corresponde hacer ahora: bajar, reiniciar o buscar. */
export function accionUpdate() {
  if (!api || !estado) return;
  if (estado.fase === 'disponible') api.descargar();
  else if (estado.fase === 'listo') reiniciar();
  else if (estado.fase !== 'buscando' && estado.fase !== 'descargando' && estado.fase !== 'sin-soporte') api.buscar({ manual: true });
}

/** El estado, dicho para Ajustes: { texto, boton, apagado }. */
export function vistaUpdate() {
  const s = estado;
  if (!api || !s) return { texto: '', boton: 'Buscar', apagado: true };
  switch (s.fase) {
    case 'sin-soporte': return { texto: s.motivo, boton: 'Buscar', apagado: true };
    case 'buscando': return { texto: 'Buscando una versión nueva', boton: 'Buscar', apagado: true };
    case 'al-dia': return { texto: `Calco ${s.actual} es la última`, boton: 'Buscar', apagado: false };
    case 'disponible': return { texto: `Hay una versión nueva: ${s.version}${s.bytes ? `, ${megas(s.bytes)}` : ''}`, boton: 'Bajar', apagado: false };
    case 'descargando': return { texto: `Bajando Calco ${s.version}: ${pct(s)} %`, boton: 'Buscar', apagado: true };
    case 'listo': return { texto: `Calco ${s.version} ya está bajada. Entra sola cuando salgas de la app`, boton: 'Reiniciar', apagado: false };
    case 'error': return { texto: s.error, boton: 'Buscar', apagado: false };
    default: return { texto: 'Se buscan solas al abrir y cada cuatro horas', boton: 'Buscar', apagado: false };
  }
}

/** Avisa cada vez que cambia el estado. Devuelve cómo dejar de escuchar. */
export function onUpdate(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

export function iniciarActualizaciones({ hayTrabajo } = {}) {
  if (!api) return;
  if (hayTrabajo) ocupada = hayTrabajo;
  document.getElementById('st-update')?.addEventListener('click', accionUpdate);
  api.onCambio(alCambiar);
  api.estado().then(alCambiar).catch(() => {});
}
