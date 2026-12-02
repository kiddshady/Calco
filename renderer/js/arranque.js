// Corre antes del primer pintado (script clásico en el <head>, no módulo). main.cjs manda
// en la URL la paleta y el movimiento que el usuario tiene guardados: aplicarlos acá hace
// que el splash ya nazca con sus colores, sin un cuadro con la paleta por defecto.
(() => {
  const q = new URLSearchParams(location.search);
  const raiz = document.documentElement;
  if (q.get('pal')) raiz.dataset.pal = q.get('pal');
  raiz.dataset.mov = q.get('mov') === 'suave' ? 'suave' : 'cuadros';
})();
