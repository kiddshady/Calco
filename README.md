# Calco

Editor de stories con memes encima: una foto de fondo, memes y textos, y un JPG de
1080×1920 listo para Instagram. Hecha sobre [Pyrite](S:\tools\Pyrite), la plantilla de
pixel art de 16 bits: la interfaz es pixel art, la story es una foto normal.

```
npm start
npm run dev     # con la consola del renderer en la terminal y F12 para las devtools
npm test        # las reglas del medio y el almacenamiento
npm run humo    # arranca la app, carga una foto y un meme, los arrastra, exporta y mide la grilla
npm run humo -- --capturas   # además deja PNGs en .capturas/ (cada estilo tal como sale en el JPG)
```

## Cómo se usa

- **La foto:** «Abrir foto», soltarla sobre el lienzo o Ctrl+V. Con el lienzo vacío, la primera
  imagen que entra es el fondo; las siguientes son memes. Arrastrar la foto la encuadra, la rueda
  le hace zoom.
- **Los memes:** soltarlos, pegarlos (Ctrl+V lee el portapapeles de Windows) o «Meme». Entran
  arriba a la derecha, pegados a los márgenes. Se arrastran, la manija de la esquina los agranda
  y la de arriba los gira (Shift: de a 15°). La rueda cambia el tamaño y Alt+rueda, el giro.
- **El imán:** al arrastrar, los bordes y el centro se pegan a los márgenes del 6 % y al medio.
  Alt lo suelta mientras arrastrás; en Ajustes se apaga.
- **Estilos:** Flotante (tarjeta con sombra suave), Pegado (calcomanía con borde blanco),
  Polaroid y Pixel (pixelado, sombra dura, esquinas en escalera). Esquinas y sombra se ajustan
  por capa.
- **Salida:** Exportar (Ctrl+S) guarda `calco_<fecha>.jpg` en Imágenes\Calco. «Al celu» lo
  guarda y se lo pasa a Umbral; Copiar (Ctrl+Shift+C) lo deja en el portapapeles como imagen.
- Ctrl+Z / Ctrl+Y deshacen y rehacen, Supr borra, Ctrl+D duplica, las flechas empujan (Shift: más).

## El mapa

| Dónde | Qué |
|---|---|
| `renderer/js/lienzo.js` | La escena de 1080×1920: estilos, medidas, imán y `pintar()`, que sirve igual para la vista previa y para el JPG |
| `renderer/js/app.js` | El editor (gestos, panel, historial, teclado) y Ajustes |
| `src/ipc.cjs` | Guardar el JPG, copiarlo, mandarlo a Umbral y leer el portapapeles. Solo toca archivos `calco_*.jpg` de su carpeta |
| `renderer/js/marca.js` | La marca: la calcomanía con la esquina despegada |
| `src/paletas.json` | Rodocrosita (la de Calco) y las tres de Pyrite |

Lo de Pyrite (la piel, el shell, los relevos, la escala entera) está documentado en su README.

## Lo que todavía no tiene

- Empaquetado e instalador (Pyrite no trae electron-builder): por ahora se abre con `npm start`.
- GIFs animados: entra el primer cuadro.
- Recortar el fondo de un meme para hacerlo sticker.
