// La marca de Calco: una calcomanía con cara de meme y la esquina despegada.
// Es el único master. De acá salen el ícono de la titlebar (en vivo), y con
// `node tools/marca.mjs` el splash de index.html y build/icon.png + build/icon.ico.
// Al cambiarla, corré la herramienta: si el splash y la titlebar no coinciden, el arranque salta.
export default {
  tinta: { o: 'n0', w: 'n8', h: 'a3', M: 'a2', m: 'a1', P: 'n7', p: 'n6' },
  filas: [
    '................',
    '.oooooooooooooo.',
    '.owwwwwwwwwwwwo.',
    '.owhhhhhhhhhhwo.',
    '.owhMMoMMMoMMwo.',
    '.owhMMoMMMoMMwo.',
    '.owhMoMMMMMoMwo.',
    '.owhMMoooooMMwo.',
    '.owhMMMMMMMMMwo.',
    '.owhMMMMMoooooo.',
    '.owhMMMMMoPPpo..',
    '.owhMMMMMoPpo...',
    '.owmmmmmmopo....',
    '.owwwwwwwoo.....',
    '.ooooooooo......',
    '................',
  ],
  // Destello: un píxel del brillo que abre en cruz y se apaga. [x, y, cuadro]
  destello: [[11, 4, 'b1'], [11, 3, 'b2'], [11, 5, 'b2'], [10, 4, 'b2'], [12, 4, 'b2']],
};
