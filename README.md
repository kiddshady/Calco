# Calco

Editor de stories con memes encima: una foto de fondo, memes y textos, y un JPG listo para
subir (una story de 1080×1920 de entrada, u otro formato). Hecha sobre Pyrite, una plantilla
de Electron en pixel art de 16 bits: la interfaz es pixel art, la imagen es una foto normal.

## Instalar

El instalador de Windows está en [Releases](https://github.com/kiddshady/Calco/releases)
(`Calco-Setup-<versión>.exe`). Se actualiza solo: busca versiones nuevas al abrir y cada
cuatro horas, las baja y entran al salir de Calco o al tocar «Reiniciar» en la barra de abajo.

## Cómo se usa

- **La foto:** «Abrir foto», soltarla sobre el lienzo o Ctrl+V. Con el lienzo vacío, la primera
  imagen que entra es el fondo; las siguientes son memes. Arrastrar la foto la encuadra, la rueda
  le hace zoom.
- **El formato** (en el panel del fondo): Story 1080×1920, Post 1080×1350, Cuadrado 1080×1080,
  Horizontal 1920×1080 u Original (el tamaño de la foto, hasta 4096 de lado). Al cambiarlo, los
  memes y textos se quedan donde estaban, en proporción. El documento nuevo arranca con el último
  que se eligió.
- **Llenar o Entera:** Llenar cubre todo y recorta lo que sobra; Entera muestra la foto completa y
  rellena el resto con la misma foto desenfocada, como Instagram con una foto cuadrada.
- **Quitar fondo:** en el panel del meme. Una IA que corre en la PC ([BiRefNet lite](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX),
  MIT) deja solo lo importante; usa la placa con DirectML si puede y si no el procesador. El
  modelo (115 MB) se baja la primera vez y se verifica con su sha256. La **Varita** borra con un
  clic la zona de un color (Shift: ese color en toda la imagen), con su tolerancia. Un meme
  recortado lleva la sombra y el borde de «Pegado» con su silueta, y «Volver al original» deshace
  todos los recortes.
- **La goma** (tecla E, en el panel del meme): borra a mano alzada. Se regulan el tamaño (también
  con la rueda) y la suavidad del borde. En «Recuperar» hace lo contrario: devuelve lo borrado,
  también lo que sacaron la IA o la varita. Cada trazo es un paso de Ctrl+Z; Esc la suelta. Desde
  el panel del fondo, «Goma» pasa la foto a meme y empieza a borrar.
- **Los memes:** soltarlos, pegarlos o «Meme». Ctrl+V toma lo que haya copiado: una captura de
  ShareX o de Win+Shift+S, una imagen del navegador, o archivos de imagen copiados en el Explorador.
  Entran arriba a la derecha, pegados a los márgenes. Se arrastran, la manija de la esquina los
  agranda y la de arriba los gira (Shift: de a 15°). La rueda cambia el tamaño y Alt+rueda, el giro.
- **El imán:** al arrastrar, los bordes y el centro se pegan a los márgenes del 6 % y al medio.
  Alt lo suelta mientras arrastrás; en Ajustes se apaga.
- **Estilos:** Flotante (tarjeta con sombra suave), Pegado (calcomanía con borde blanco),
  Polaroid y Pixel (pixelado, sombra dura, esquinas en escalera). Esquinas y sombra se ajustan
  por capa.
- **Texto:** estilos Meme, Subtítulo, Comic y Etiqueta; por capa, fuente, color, contorno,
  negrita, caja y sombra. Varios renglones: Enter baja de renglón, y la manija del costado (la
  celeste) fija el ancho de la caja para que las palabras se reacomoden. Sin tocarla, un texto
  largo baja solo antes de salirse de la imagen. Hay dos fuentes pixel art,
  [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) (sin negrita) y
  [Silkscreen](https://fonts.google.com/specimen/Silkscreen), ambas con licencia SIL OFL 1.1
  (`renderer/fonts/OFL-*.txt`), que contornean con esquinas cuadradas.
- **Salida:** Exportar (Ctrl+S) guarda `calco_<fecha>.jpg` en Imágenes\Calco. «Al celu» lo
  guarda y se lo pasa a Umbral; Copiar (Ctrl+Shift+C) lo deja en el portapapeles como imagen.
  Sin foto de fondo (por ejemplo, después de quitarle el fondo y pasarla a meme), el panel
  del fondo deja elegir el archivo: JPG pinta de negro lo de atrás y PNG (`calco_<fecha>.png`)
  lo deja transparente, con un damero en la vista previa. Con foto sale siempre JPG.
- **Se guarda sola:** la story a medio armar queda en el disco un segundo después de cada cambio
  y vuelve al abrir Calco, también si se cortó la luz. «Nueva» (Ctrl+N) vacía el lienzo para
  empezar otra; Ctrl+Z trae la anterior.
- **La bandeja:** la X esconde la ventana y Calco queda al lado del reloj, con la story como
  estaba. Para salir del todo: clic derecho en el ícono, «Salir». Se apaga en Ajustes → Programa.
- Ctrl+Z / Ctrl+Y deshacen y rehacen, Supr borra, Ctrl+D duplica, las flechas empujan (Shift: más).

## Desarrollo

```
npm start
npm run dev     # con la consola del renderer en la terminal y F12 para las devtools
npm test        # las reglas del medio, el almacenamiento y el actualizador
npm run humo    # arranca la app, carga una foto y un meme, los arrastra, exporta y mide la grilla
npm run humo -- --capturas       # además deja PNGs en .capturas/ (cada estilo tal como sale en el JPG)
npm run humo -- --portapapeles   # además prueba Pegar y Copiar: PISA tu portapapeles, respaldalo antes
npm run humo:salida   # sale de Calco recién hecho un cambio y comprueba que quedó guardado
npm run build   # el instalador en dist/
```

Las actualizaciones van firmadas (`src/firma/`): Calco no instala un release que no traiga la
firma de la clave de publicación. Los archivos de esa carpeta, salvo `app.cjs`, son copias de
[Rad](https://github.com/kiddshady/Rad) (`tools/firma-suelta`).

Para publicar: `npm version x.y.z`, `git push --follow-tags`, y
`npm run release -- --title "qué trae" --notes notas.md` con `GH_TOKEN` y la clave (pide su
contraseña en la terminal). El título del release es lo que muestra el aviso
de actualización: «Calco X.Y.Z — qué trae».

## El mapa

| Dónde | Qué |
|---|---|
| `renderer/js/lienzo.js` | La escena de 1080×1920: estilos, medidas, imán y `pintar()`, que sirve igual para la vista previa y para el JPG |
| `renderer/js/app.js` | El editor (gestos, panel, historial, teclado) y Ajustes |
| `src/ipc.cjs` | Guardar el JPG o el PNG, copiarlo, mandarlo a Umbral y leer el portapapeles. Solo toca archivos `calco_*.jpg` o `.png` de su carpeta |
| `src/recorte.cjs`, `renderer/js/recorte.js` | Quitar fondo: bajar y correr el modelo (main), y la máscara, la varita, la goma y el recuadre de la capa (renderer) |
| `src/borrador.cjs`, `renderer/js/borrador.js` | La story a medio armar: la escena en un JSON y las imágenes aparte, cada una escrita una sola vez |
| `src/bandeja.cjs` | El ícono de la bandeja y su menú |
| `src/actualizador.cjs`, `renderer/js/actualizar.js` | Las actualizaciones con electron-updater, sobre los releases de este repo |
| `renderer/js/marca.js` | La marca: la calcomanía con la esquina despegada |
| `src/paletas.json` | Rodocrosita (la de Calco) y las tres de Pyrite |

Lo de Pyrite (la piel, el shell, los relevos, la escala entera) vive en `renderer/js/pyrite.js`,
`renderer/css/` y `main.cjs`.

## Lo que todavía no tiene

- GIFs animados: entra el primer cuadro.
