# Percepta Explorations

Exploraciones visuales de la marca Percepta: herramientas web estáticas (HTML + JS, sin build) que convierten modelos
3D, fotos, videos y GIFs en "píxeles" (puntos) con la paleta de la marca. Este archivo junta las decisiones de diseño
tomadas hasta ahora: respetalas salvo que la persona pida otra cosa explícitamente.

## Cómo se trabaja

- **Rama:** todo el trabajo vive en `claude/vigilant-turing-t6sljd` (no en `main`). Partí de ahí; para juntar trabajo,
  pull requests hacia esa rama. Antes de empezar, `git fetch` y traé lo nuevo: varias personas trabajan en paralelo.
- **Idioma:** hablá con la persona en el idioma en que escribe (en general, español rioplatense). La **interfaz** de las
  herramientas va **en español**. Los **comentarios del código**, en inglés, en prosa (explican el porqué).
- **Commits:** mensajes en español, que describan el cambio para quien usa la herramienta. Commit y push al terminar.
- **Probar:** servir el repo y abrirlo en el navegador. `npm run dev` (scripts/dev.mjs, http://localhost:5173) o
  `python3 -m http.server`. Probá con Playwright (ya instalado en las sesiones en la nube) mirando capturas: los cambios
  son visuales y hay que verlos. Hay pruebas de regresión en `tests/*.html` (cada una expone `window.testResults`).
- **Antes de cambiar algo que la persona preguntó "¿por qué pasa X?"**, explicá primero; cambiá cuando lo pida.

## Estructura

- `index.html` — **Pixel**: un contenedor con dos iframes, `pixel-model/` (lo que se ve) y `pixel-image/` (oculto).
  `window.PixelShell` los conecta.
- `pixel-model/index.html` — la herramienta en sí (casi todo está acá): cada fuente es un **modelo 3D** que gira
  (Imagen, Rascacielos, Building, **Bridge** (con un desplegable **Modelo**: **Bridge A**,
  `models/bridge.fbx`, el Manhattan Bridge low-poly; **B**, `bridge-b.glb`, el High Bridge de NYC; **C**, `bridge-c.glb`;
  **D**, `bridge-d.fbx`; cada uno de costado a 0° (A y C, girados un cuarto); los glTF van empaquetados en .glb, solo la
  geometría; `BRIDGES`, `S.bridge`, créditos y licencias en `models/CREDITS.md`: la C es CC-BY-NC-ND, sin uso comercial; **Array** (toggle, como el de Blender) y **Repeticiones** (1 a 4): copias del puente pegadas una tras otra a lo
  largo, desplazadas por su largo, para un puente más largo; otro modelo, así que se reencuadra; `bridgeTris`), Procedural Building, Manzanas, Formas, o un archivo .obj/.fbx/.glb/.gltf). Una
  **imagen** también es un modelo: un relieve levantado por su mapa de profundidad ("Imagen"). Videos y GIFs también.
- `pixel-image/index.html` — oculto: lee las fotos y calcula su profundidad (Depth Anything V2 en el navegador, WebGPU
  si hay; la profundidad se guarda en IndexedDB; la de la imagen por defecto viene en `default-depth.png`).
- `prism/` — solo redirige a Pixel: **Prism ya no es una herramienta aparte**, es la **Partícula** de Pixel (ver Prism).
- `transiciones/` — **Transiciones**: subís una imagen y pasa de "puntos de color" a su imagen de bits y a la imagen
  original, o al revés (Dirección), para hacer transiciones. Primera: **Mapa de bits**. **Los puntos del comienzo son los
  de Pixel, exactamente**: `pixel-model/` corre en un iframe oculto con la misma imagen (su profundidad incluida) y el
  mismo fondo, y entrega sus píxeles (posición, tamaño, color; `pixelDots`). Tramos de la timeline: **Orden** (cada punto
  va a una celda de la grilla: bandas por altura, de izquierda a derecha; nada se cruza), **Cuadrado**, **Color** (desde
  donde pasaste el mouse, los cuadrados crecen a píxel y toman el color de la imagen; Frente suave) e **Imagen** (las
  celdas se van por opacidad mientras entra la imagen original, una al revés de la otra: nunca las dos enteras a la vez;
  fundido cruzado de dos cuadros enteros, cada uno con su fondo, `pictureOver`: si cada capa se desvanece sola, el fondo
  asoma a mitad de camino y la imagen se apaga y se enciende).
  **PNG sin fondo**: el color de cada celda es la imagen sobre el fondo (el borde va a #FAFAFA en claro, #111111 en
  oscuro: nunca blanco en oscuro), las celdas transparentes quedan de fondo, los puntos van solo a la forma, y **Comer
  bordes** (umbral sobre la transparencia, suavizada en dos celdas; 50 % la deja como viene) achica la silueta; la imagen
  original se recorta igual. Cada tramo es una barra para mover o estirar, con su curva (como en Pixel: un
  botón con el ícono en la barra abre el menú Suave, Lineal, Entrada suave, Salida suave, Constante). Por defecto: **3 s** y **resolución 30**. **Clic en un tramo
  lo elige** (clic en un espacio vacío de la timeline: ninguno; **Shift + clic** elige varios: se mueven juntos, y desde un borde todos se estiran o achican lo mismo; la
  curva y el aspecto van a todos los elegidos): en el panel, su aspecto (Brillo, Contraste, Saturación, Umbral) — cómo se ve la imagen al terminar ese tramo;
  el aspecto pasa de un tramo al siguiente con la curva de cada uno (`lookAt`); **Concéntrico** (segunda transición, 3 tramos):
  **Reunir** (todos los puntos de Pixel van al lugar del mouse, escalonados, achicándose hasta desaparecer al llegar), **Celdas** (un reveal: desde ese punto hacia
  afuera, las celdas aparecen en su lugar por opacidad, ya con el color de la imagen, en un anillo que crece; nada se
  mueve; Frente suave; los puntos reunidos se desvanecen) e **Imagen**. **Giro** (tercera transición, 3 tramos, `paintFlip`): la imagen gira como
  una carta **hacia el costado** (sobre su eje vertical), con perspectiva; de un lado los puntos de Pixel, del otro la
  grilla de celdas. **Giro** la lleva de plana a de canto (90°: los puntos, cada vez más angostos, quedan en una línea
  vertical), **Celdas** sigue el giro hasta 180° y desde esa línea se abre la otra cara, las celdas con el color de la
  imagen (al derecho al terminar); **Caos** (25 % por defecto, solo en Giro): cada punto y cada celda gira un poco
  adelantado o atrasado y se despega del plano (más a mitad del giro, nada al principio ni al final): la línea no es
  perfecta, quedan puntos sueltos y todo llega exacto a su lugar; los dos tramos suman un solo ángulo (si se superponen, el giro sigue parejo; por defecto, Entrada
  suave y Salida suave: un solo giro, más rápido de canto); después **Imagen**. Cada transición guarda sus tramos (`SETS`, `S.phAll`); **Ctrl / ⌘ Z** deshace y Ctrl Shift Z / Ctrl Y rehace. Exporta MP4 2K / Full HD. (No es la
  "Transition" descartada: esta la pidieron así.)
- `halftone/` — **Halftone**: una **imagen** (SVG, PNG o JPG: subir, arrastrar o pegar; **nunca texto**, se sacó a pedido)
  en trama de semitono, **vectorial** (cada punto es una figura). Arranca con la lupa (`halftone/default.png`).
  Una imagen **con transparencia** (SVG, PNG recortado) se ve por su forma: si lo que se ve es **claro** (un logo
  blanco), va sobre papel negro, con Invertir y en oscuro (#FAFAFA sobre #111111); si es **oscuro**, sobre papel blanco,
  sin Invertir y en claro: nunca queda vacía (antes, un SVG blanco sobre el papel blanco no daba ningún punto). Después
  se puede cambiar a mano (`lookOf`, `image.paper`).
  **La rueda subdivide**: hacia arriba (acercarse, como en Pixel), cada punto se parte en cuatro (sus cuartos de celda: la celda a la mitad), que
  salen de su lugar al de cada uno y toman su propio tamaño; hacia abajo, cada cuatro se juntan en uno. Sigue a la
  rueda (suavizado, lineal) y al soltarla se asienta en la mitad o el doble entero: Tamaño de la celda queda en ese valor (2 a
  120 px; el panel se actualiza). **Un nivel más allá de la celda más fina es la imagen original**, sin trama, **sin fundido**:
  cada punto crece hasta cubrir su celda y adentro muestra la imagen (los puntos son ventanas; su tinta pasa a los colores
  de la imagen en la primera mitad, el Desorden se va), así el papel entre ellos se cierra y queda la original exacta, sin
  salto al final (`origMix`, `subHT`, `subFine`, `picOnBg`; antes, un fundido de la imagen sobre los puntos: se sentía
  el salto); los datos dicen "original", la rueda hacia abajo vuelve a la trama. La pista Celda no lo guarda. **Cada giro avanza al menos un nivel** hacia su lado (redondear al más cercano hacía un "amague": un giro corto
  partía los puntos a medias y los volvía), y **al asentarse no se redibuja nada**: el grano y el desorden dependen solo
  del índice en la grilla (un cuarto de (i, j) es (2i + a, 2j + b)) y cada nivel lee su propio campo suavizado
  (`readField(cell)`), así los puntos del final son exactamente los de la celda nueva. Las celdas van centradas en (i + ½) de celda desde el medio, así los cuartos de una son las celdas de la
  grilla de la mitad; grano y desorden por índice de la grilla, siempre los mismos (`sub`, `screen`).
  **Un color**: #FAFAFA sobre #111111 o al revés (el toggle claro / oscuro); **CMYK**: cuatro tramas (cian, magenta,
  amarillo, negro, multiplicadas sobre #FAFAFA), cada una a su ángulo, con **Negro** (cuánto del gris va a la tinta
  negra). Parámetros: Tamaño de la celda, Ángulo, Forma (Círculo, Cuadrado, Rombo, Línea), Punto mínimo / máximo (el
  punto crece por área con el tono; **el papel queda limpio**: donde la imagen no tiene tono, blanco o transparente, no
  va ningún punto, ni el mínimo), Contraste, Brillo, Suavizado (el promedio de cada celda), Grano (cada punto un poco
  más grande o más chico), Desorden (un poco fuera de lugar), Semilla, Ancho del diseño, Invertir. **Exportar como en
  Pixel**: ×1 / ×2 / ×4, **PNG** (sin fondo), **JPG** (con fondo), **SVG** (vectorial, sin fondo); como toda descarga del
  repo, recortada a su contenido (`toolbar.js`).
  **Lupa** (barra izquierda, la misma de Pixel: mismo botón, vidrio, clic para apoyarla, arrastrar, cruz, Aumento ×6):
  cada punto de la trama, agrandado, es la trama de Halftone de su disco (`PrismSprite.halftone`; carga
  `prism-sprite.js`); apoyada sale en PNG, JPG y video, y en el SVG como una imagen adentro (`loupeExport`, `loupeOnto`).
  **Con el puntero sobre la lupa, la rueda hace zoom solo adentro de ella** (apoyada, afuera subdivide como siempre; tiene los mismos manejadores de tamaño que la de Pixel) (no subdivide el cuadro entero). Abajo de Aumento, **Tamaño** y **Espacio entre líneas**, como en Pixel (`LP.ps`,
  `LP.ls`: cada punto con su trama, más grande desde su centro; las líneas más juntas o separadas). Abajo, el toggle **Lupa**
  (`LP.only`): prendido, afuera de la lupa se ve la imagen original (sus colores, sin trama) y solo lo de adentro va en
  halftone; las exportaciones también (en el SVG, la imagen original adentro). El Aumento de Halftone baja hasta **×1,25**:
  el slider se detiene en ×1,25, ×1,5 y ×2 y de ahí sigue continuo hasta ×48 (`magOfSlider`); la rueda baja continua hasta ×1,25. Aumento sigue a la
  rueda (suavizado, por factores; hacia arriba acerca, como en Pixel, ×2 a **×48**, más que el ×16 de Pixel) y los puntos de adentro se
  subdividen a medida que crecen, de a poco (la trama de cada punto con niveles a medias, en 32 avos, sin saltos).
  **Timeline** (la de Pixel, para videos): pistas **Celda** (entre dos keys los puntos se subdividen o se juntan como
  con la rueda: tantas mitades enteras como la razón más cercana a una potencia de 2, y el resto de la razón lo hace la
  celda misma, así llega a la key siguiente sin nada a medias), **Ángulo** (y los cuatro de CMYK), **Puntos** (mínimo y
  máximo), **Tono** (Contraste, Brillo, Suavizado), **Textura** (Grano, Desorden) y **Color** (Un color / CMYK, claro /
  oscuro, Invertir: un aspecto se funde en el otro; entre claro y oscuro, los mismos puntos con la otra tinta) y **Lupa**
  (como en Pixel: I con la lupa seleccionada; snap al medio y Shift también). Curvas
  por tramo, I inserta, con el cabezal sobre una key cambiar un valor la reescribe, arrastrar / caja / Shift / Supr como
  en Pixel. Exporta **MP4** 2K / Full HD (`kfApplyT`, `paintFrame`). El campo suavizado se guarda por desenfoque, en
  octavos de octava (`readField`; antes, uno nuevo por cuadro: medio segundo cada uno). No es la "Separaciones" descartada (esa usaba las tintas de la marca):
  este CMYK lo pidieron así.
- `bonsai/` — **Bonsai**: Pixel Model **tal como estaba el 11 de noviembre** (commit 1ba74aa), con el bonsái sin maceta
  en tres colores (tronco marrón con ruido, hojas verdes, flores violetas en racimos; slider **Flores**; la semilla lo
  deforma y cambia dónde florece) y Color → **Original** por defecto. Es una **copia congelada**: su propia `toolbar.js`,
  `stipple3d.js` y `models/bonsai.pxm` de esa fecha (no las de la raíz, que cambiaron), solo con el preset Bonsai, sin los
  botones a Waves / Depth (ya no existen) y con la barra de arriba de hoy (`EXPLORATIONS` en `bonsai/toolbar.js`, a mano:
  si se suma una herramienta, también ahí). Cómo se llegó: el escaneo que subió la persona (`bonsai.glb`, 28 MB)
  simplificado a 166 k triángulos (6/11, con su bandeja; variaciones por semilla), una maceta redonda y después sin maceta,
  solo el árbol (10/11), los colores del archivo (pálidos) y los tres colores por triángulo (11/11). Se había borrado el
  23/11 (Model solo con edificios); volvió a pedido como pestaña aparte.
- `toolbar.js` — compartido: **barra de arriba** (Percepta · Pixel · Halftone · Bonsai; sumar una herramienta: `EXPLORATIONS`;
  sin Home), paletas, toggle claro / oscuro, panel DialKit, presets compartidos entre mitades, etc. `photo-preset/`
  sigue, sin enlaces: se abre por su dirección.
- `stipple3d.js` (render 3D a puntos), `prism-sprite.js`, `video-source.js`, `gif-media.js`, `vendor/` (DialKit,
  mp4-muxer, omggif), `presets.json` + `scripts/dev.mjs` (presets compartidos).

## Color (reglas firmes)

- **Blanco `#FAFAFA`, negro `#111111`** en todas las herramientas. Son solo para **fondo** (y la tinta de "Un color").
- **Paleta** (al azar, nunca negro ni blanco): violeta `#7B52D4`, lila `#B386FF`, celeste `#84BFFF`, amarillo
  `#F5B921`, verde `#6BCDAE`, lavanda `#E3DCFD`.
- **El amarillo no aparece en modo claro** (Paleta, Un color, las partículas). **Excepciones:**
  **Monocromática** y **Gradientes**, cuyos amarillos se ven también en claro.
- **Modos de color:** Un color (tinta solo Oscuro o Claro), Monocromática (paletas de 3 tonos por luz: Violeta, Azul,
  Amarillo, Verde; aparte, bajo el subtítulo "Complementarios": Turquesa, Lima, Rojo, Cobalto), Paleta, Original (colores del archivo). El comportamiento es siempre "al azar".
- **Gradientes** (modo de color): dos colores de la paleta, dominante y acento (~70 / 30), con nombre de sector:
  Healthcare (celeste + lavanda), Finance (verde + celeste), Supply Chain (amarillo + verde), Government (violeta +
  celeste), Energy (verde + amarillo), Manufacturing (celeste + violeta), Alternative (violeta + amarillo). Modo
  **Lineal** (dos manejadores: inicio y fin) o **Por luz** (tres tonos de cada color según la luz, mezclados al azar).
  Las opciones con amarillo (Supply Chain, Energy, Alternative) se usan igual en claro y en oscuro. En Por luz, el lavanda usa los tonos del archivo de marca: `#9B7FEE`, `#8F87D8`,
  `#DCDFFD`; el resto, los shades OKLCH.
- Los **shades** de la marca siguen un criterio OKLCH común: mismo tono; 3 más oscuros hacia L 0,30 y 3 más claros
  hacia L 0,95 (`PrismSprite.shade` lo implementa).
- Todo desplegable de color muestra la **miniatura** del color (lo hace `toolbar.js` sola, si las opciones tienen colores).
- **Modo claro / oscuro:** toggle abajo a la derecha del viewport, con transición animada (el amarillo "se enciende").

## Panel e interfaz

- El panel derecho es **DialKit** (`vendor/dialkit`): `toolbar.js` refleja los controles nativos del `<aside>` como
  diales. Para sumar un parámetro: agregá el control nativo (slider en `SLIDERS`, `.seg`, `<select>`, botón) y aparece.
  Rótulos largos: acortalos en el mapa `SHORT` de `toolbar.js`. Solo el dial que se mueve llega a la herramienta.
- Lo que se saca de la interfaz pero el código sigue leyendo va envuelto en `.gone` (queda en su valor fijo).
- **Escala** (slider) hasta ×12.
- **Mover el modelo en el cuadro** (Shift + arrastrar, o la pista Posición) **no lo corta**: lo que se dibuja es el cuadro
  donde está el modelo (`viewBoxNow` incluye `panX` / `panY`; Estable captura sus vistas ahí, `stb.pan`). Mientras se
  arrastra, son los mismos puntos corridos; al soltar se dibuja de nuevo (`panSet` en la clave). Antes se dibujaba el
  cuadro alrededor del centro del modelo y el desplazamiento solo corría los puntos: lo que quedaba afuera no aparecía
  (un corte recto).
- **La cámara es independiente:** cambiar un parámetro nunca reencuadra ni hace zoom out; solo otro modelo se reencuadra.
- **Zoom con la rueda sin flicker:** mientras gira, los puntos que hay se escalan como una imagen (no se vuelven a
  sortear en cada paso); al detenerse (200 ms) entra el set nuevo con un fundido punto por punto (`zoomFrom`, `dissolving`).
- **Imagen:** se carga de frente (0°), no rota salvo con la herramienta **Rotación** (barra izquierda); Relieve y Cortar
  saltos en 0 por defecto; las líneas siguen la profundidad de la foto aunque Relieve sea 0.
- Barra izquierda (tipo Adobe): **Profundidad** (Lejos / Cerca achica o agranda los puntos), Rotación (solo Imagen) y
  **Lupa**: la de Figma (6235:9559): 170 px de vidrio, Glass (refracción 1, profundidad 18, dispersión 1, luz 10 % a
  0°), sombra de 10 px al 10 % negro (X 0, Y 0, sin spread; en las exportaciones la tira un disco aparte, `PrismSprite.loupeShadow`: la del vidrio, dibujado desde el lienzo WebGL, no salía en el video) y, **solo en oscuro**, una sombra interior blanca sutil (25 %, X 0,
  Y 1, desenfoque 2,8, spread 1; `PrismSprite.loupeInner`, también en las exportaciones y en la lupa de Halftone). **La refracción se midió sobre el render de Figma** (la lupa sobre un degradé y
  sobre una grilla, a 4×): el centro no se mueve; en la franja de 18 px del borde muestra lo de más adentro, hasta 18 px
  a dos tercios de la franja, y casi nada en el borde (las líneas hacen rulos ahí); `FS_LOUPE` en `prism-sprite.js`, no
  el vidrio de los Orbs. Prendida, sigue al mouse; **un clic la apoya** (sin girar ni nada más) y apoyada se **arrastra**
  para moverla. Apoyada muestra una **cruz** (arriba a la derecha: sale de la lupa) y abajo el slider **Aumento** (×2 a
  ×16, ×6 por defecto). **Manejadores** en el borde (derecha, abajo, izquierda, arriba): arrastrados, el borde va al puntero (40 a 400 px
  en pantalla; `LP.r`, así sale en las exportaciones). **La rueda con el puntero sobre la lupa** cambia Aumento (suavizado,
  por factores; hacia arriba acerca, como el zoom de Pixel); afuera, la rueda hace zoom en la imagen como siempre. Abajo de Aumento, **Tamaño** (×1 a ×4, `LP.ps`): cada partícula de adentro
  se agranda en su propia escala, desde su centro (no es zoom: quedan más juntas); solo en la lupa y sus exportaciones. Y **Espacio entre
  líneas** (25 % a 200 %, `LP.ls`): las líneas de partículas se juntan o se separan desde el medio de la lupa (las
  partículas no cambian de tamaño ni de lugar a lo largo de su línea). Los tres sliders, en una grilla alineada.
  **Seleccionada** (al apoyarla o al apretarla; un clic en otro lugar del cuadro la deselecciona; la timeline y el panel
  no) muestra sus manejadores. **Al arrastrarla, su centro se pega a las líneas del medio del cuadro** (horizontal y
  vertical, a menos de 8 px, con una guía violeta), y **con Shift se mueve en un solo eje** (el que más se movió desde
  que la apretaste). **I con la lupa seleccionada** abre el menú **Keyframes de la lupa**: cada propiedad en su pista,
  por separado (**Lupa posición**, **aumento**, **tamaño**, **espacio**, **escala** —el tamaño de la lupa—; `LOUPE_TR`)
  o **Todas las de la lupa** (T); en el menú general de I, "Lupa (todas sus propiedades)" con la U. Aumento y escala van
  parejos en escala, el resto en línea recta; con el cabezal sobre una key, mover o cambiar la lupa la reescribe, y el
  video la sigue. Todo igual en la lupa de Halftone. **La lupa está atada a la Partícula**: adentro, cada píxel es la
  partícula elegida en su unidad más chica, subdividida del todo (`g = 0`, sea cual sea el zoom; `loupeIn` en `draw`): con
  Option A, su trama de semitono; con Option B, el racimo abierto; con Plano, el punto. (Antes era siempre la trama de
  Halftone, `PrismSprite.halftone`, con celdas de ~3 px: la que sigue usando la lupa de Halftone.) Apoyada, es parte de la
  imagen: vive en unidades del cuadro (`LP.at`, `LP.r`) y **sale en las exportaciones** (PNG, video; `drawX`, el recorte
  la incluye, `loupeBox`), sin la cruz ni el slider. No entra en presets. `loupePaint` en `pixel-model`.
- Barra de animación centrada sobre el viewport, abajo (sin "Quieta": es el estado por defecto). Formato por defecto 16:9.
- Se sacaron a pedido: Caos, Pasaje, Convertir en imagen, Fondo de paleta, Comportamiento del color, "Solo la paleta".

## Timeline

- Pistas: Rotación, Posición, Zoom, Forma (morph entre modelos), Profundidad, Tamaño del píxel y Color (una pista
  Reveal para el morph de las partículas se probó y se sacó a pedido: "está bien raro"). Curvas por tramo: Suave, Lineal, Entrada, Salida, Constante. Y **Lupa** (la lupa apoyada; ver Lupa).
- **Morph** (Forma): los píxeles se reutilizan (pares por transporte óptimo); Giro (180° por defecto, sigue la curva
  del tramo y nada más), Dispersión y Ruido. Para mantener una forma quieta: dos keyframes iguales con curva Constante.
- Se pega a los keyframes puestos; con Shift, a las marcas de la regla. Selección por caja para mover o borrar varios.
  **Ctrl / ⌘ C** copia los keyframes elegidos y **Ctrl / ⌘ V** los pega en el cabezal (cada uno en su pista, a las mismas
  distancias; reemplaza uno que ya esté en ese tiempo; quedan elegidos los pegados), en Pixel y en Halftone (`kfClip`).
  Columna de nombres de 112 px, sin cortar en dos líneas; la barra de animación nunca baja de la timeline (`placeBar`).
- Videos 2K / Full HD (**sin 4K**, se sacó a pedido), MP4 / GIF / PNG; la exportación sigue la timeline. Cada cuadro
  se calcula una sola vez (el recorte de las animaciones en loop sale de los píxeles en reposo más su margen, no de un
  recorrido previo de todos los cuadros); las animaciones en loop salen en 2K.
- **Velocidad de exportación** (sin cambiar lo que se ve: los puntos salen idénticos): el render del modelo
  (`stipple3d.js`: raster sin arrays por píxel, pesos baricéntricos paso a paso, `edges` con las normales medidas una
  vez) y `linePick` en arrays planos; el morph ordena con `argsortF64` (radix, mismo orden que el comparador) en vez de
  `sort` con comparador. Con la timeline en Estable, si la escala cambia al cuadro siguiente (Zoom, Tamaño del píxel,
  Relieve), la captura vive un solo cuadro (`stbBrief`): sin las vistas laterales (4 renders con sombra por cuadro, que
  aportan 0–2 % de la tinta en las siluetas). Un video de 2 s con zoom: de 47 s a 13 s; con morph y zoom, de 45 s a 22 s.
- **Previsualización** (al lado de Duración, como en After Effects): Alta, Mitad, Un tercio, Un cuarto. Baja la
  resolución del viewport mientras la timeline está abierta (píxeles cuadrados) y también la del mapa de profundidad
  interno del modelo (`zRes`, lo que más pesa por cuadro); en baja, los puntos se dibujan cuadrados. No cambia la
  exportación ni dónde aparecen los prismas. El navegador la recuerda.

## Prism (la Partícula de Pixel)

- Pixel y Prism son **una sola herramienta**. Sección **Partícula**: **Plano** (siempre un punto de color) y
  **Option A** (por defecto), **Option B**, **Option C**, **Option D** y **Option E**. **Por ahora solo se ofrecen estas cinco** (a pedido): la **A** es la que era D
  (`'oh'`, la de Halftone, **2 Subdivisiones** por defecto) y la **B** la que era E (`'oi'`, la de Figma 6434:3378) y la **C** (`'oj'`, la trama radial) y la **D** (`'ok'`, tintas) y la **E** (`'ol'`, el punto de Halftone); las demás
  (`'oe'`, `'of'`, `'og'` y las viejas A–D) siguen en el código y en la barra, con `hidden` ("(vieja)"), y `PTYPES` es
  `['oh', 'oi', 'oj', 'ok', 'ol']`; un preset con otra abre la A. Abajo, por su letra de código (E–I). Cada píxel es un punto de color hasta **Morph desde**.
- **Morph** (de punto a partícula), en **Escala** (el zoom, lo que mueve la rueda): **Morph desde** (×17 por defecto:
  menos, son puntos) y **Morph hasta** (×285: enteras); entre los dos se reparte **toda** la animación de la partícula,
  pareja en escala (`prismGrow`). Antes iban en px en pantalla y el mismo valor caía en otro zoom con cada Tamaño del
  píxel o ventana ("un poco random"). En un video, el tiempo lo da la pista de Zoom. Cambio: todas a la vez, por tamaño
  (cada una por su parte del tamaño de la más grande) o escalonado. Se probaron y se sacaron: un morph por tiempo
  (Duración del morph) y una pista Reveal en la timeline.
- **Option A–D** (`OPTS`, `buildOpt` en `prism-sprite.js`): de cerca, varios círculos; al alejarte se juntan en una sola
  partícula, el punto plano. Son las animaciones "Zoom Out" de Figma (página "> Exploration R5": 6235:9619 A, 6235:9749 B,
  6247:10916 C, 6251:11410 D), hechas de nuevo con sus capas, posiciones, tamaños y comienzos, **sin sus curvas** (todo lineal adentro: el ritmo lo dan
  Morph desde / hasta y el zoom, a pedido);
  `g` es su tiempo (0 los círculos … 1 el disco). **A**: grilla de 20 esferas con brillo + una central; las de afuera se
  achican en su lugar (al 15 %), la central crece de 72 a 272 y el color plano entra por opacidad. **B**: la misma grilla;
  cada una viaja al centro achicándose, escalonadas (las de adentro primero), la central crece. **C**: la misma grilla,
  plana: **rehecha** con la animación nueva (Figma 6247:10916): un racimo apretado de 20 (4 de 54, 4 de 38, 4 de 35, 8 de
  23) que van todas a la vez derecho al centro sin cambiar de tamaño, mientras la central crece de 74 a 254 (`CLUSTER_C`). **D**: 8 esferas (4 de 64 y 4 de 40) entran al centro,
  la central crece de 96 a 236. **E** (no viene de Figma; ya no se ofrece): la partícula **subdividida, como en Halftone**: de cerca, una
  grilla de puntos chicos (cuatro mitades del cuadrado del disco: hasta 16 × 16), cada uno con el área del pedazo de
  disco que cae en su celda; al alejarte, cada cuatro se juntan en uno, nivel por nivel, hasta que un solo punto es el
  disco entero (`subdivided`); sin central. Parámetros (solo E, `optSub`): **Subdivisiones** (1 a 5: hasta 32 × 32; 4
  por defecto), **Giro de la grilla** (45° por defecto: en rombo), **Espacio entre puntos** (12 %) y **Tamaño de los
  puntos** (100 %: el área de su parte del disco); espacio y tamaño entran en la primera mitad, el disco entero no cambia.
  **F** (`gathered`, ya no se ofrece): la misma grilla (mismos cuatro parámetros) **se une hacia el
  centro como un líquido, sin pausas**: un núcleo crece desde el medio a ritmo parejo (radio (r + celda)·u) y se traga los
  puntos de adentro hacia afuera; los que tiene cerca (a 3 celdas) se inclinan hacia él y se hinchan un poco, y se dibujan
  con él como **goo** (desenfoque + umbral, `url(#pgoo)`, `gooOnly`: solo esos; los demás esperan nítidos en su lugar), así
  crece un cuello entre ellos y el núcleo. Cada punto un poco más grande o más chico (±12 %). Antes se probó que todos se
  hincharan y fueran al centro a la vez: se fundían en el primer 10 % y después nada cambiaba (una pausa).
  **G** (`metaballs`, ya no se ofrece): una **metaball** con la misma grilla (mismos parámetros). Un punto
  chico en el medio crece **sumando** a los demás, los de adentro primero y los de afuera al final: cada uno sale de su
  lugar en su turno y entra cada vez más rápido, como una gota a otra más grande; el núcleo crece por el área que se
  tragó (al final, el disco entero). **Simétrica**: su grilla va centrada en el medio (`metaBase`, la misma en cada cuarto de vuelta y espejo; el
  ±12 % de tamaño, por lugar a menos de la simetría) y el punto del medio es la semilla, **siempre el más grande** (sin
  los cuatro de al lado; al menos 1,25 veces el mayor). Es un campo de verdad: cada punto suma ½·e^(−(distancia − radio)/w) y se dibuja
  donde la suma pasa de ½ (`fieldSprite` sumados con 'lighter' y cortados por un filtro `url(#pmeta…)`, `metaCut`, de
  pendiente 2w: el borde mide ~1 px en todo tamaño, `drawMeta`); así crecen cuellos entre el núcleo y los que llegan, y
  entre los que viajan juntos. Los que esperan son solo su círculo (sin campo): quedan separados y nítidos.
  **H** (la que se ofrece como **Option A**, `halftoned`): **exactamente la trama y la animación de la rueda de Halftone**
  (su `screen()`, portado): puntos en grilla a un ángulo (Giro de la grilla), cada uno del tamaño de su tono por área
  (Punto mínimo 6 % … máximo 95 % de la celda, Contraste 1,15, nada donde el tono es < 2 %), el disco leído con
  Suavizado (gaussiana de 0,3 de la celda: su borde, ½·erfc), Grano 22 % y Desorden 8 %, todo con los valores por defecto
  de Halftone y el grano por índice de la grilla. Al alejarte, cada cuatro se juntan en uno saliendo de su lugar al de
  él, tamaños en línea recta, nivel por nivel (Subdivisiones · (1 − u)), hasta un solo punto, el disco entero (la celda
  de arriba centrada en el medio, del tamaño del disco a Punto máximo; sin grano: es el punto plano). Espacio y Tamaño de
  los puntos no se aplican (se ocultan).
  **I** (la que se ofrece como **Option B**, `clusterE`, Figma 6434:3378 "Zoom Out"): un racimo alrededor de un punto
  grande (`CLUSTER_E`: 4 de 52 al lado del centro, 4 de 42 en los ejes, 4 de 47 en las diagonales, 8 de 23 afuera),
  cada uno va derecho al centro achicándose al 14 %, **escalonados** como en Figma (los de 52 primero, los de 42 y 47 a
  un décimo, los de 23 a un quinto; todos llegan al final), mientras el del medio crece de 68 a 272 (el punto plano).
  **Redondear** (toggle, prendido por defecto, `S.oRound` → `optSub.round`): todo funciona como una **metaball
  gradual** (el campo de la C, `drawMeta`): el campo entra de a poco en el primer 30 % (al principio, los círculos como
  en Figma), los bordes se redondean en cuellos, cada gota se derrite al llegar al centro (se achica desde que su
  centro queda adentro: sin bultos parados en el borde) y todo se cierra en un solo punto, sin saltos.
  **J** (la que se ofrece como **Option C**, `radialHT`, de una referencia que mandó la persona: cuatro logos en trama
  radial): una grilla de 13 × 13 puntos en un parche redondo un cuarto más ancho que el disco, los más grandes en el
  medio y cada vez más chicos hacia afuera (tamaño = (1 − distancia / radio)^0,9). Al alejarte **los puntos se van uno a uno**
  hasta un solo círculo: ningún punto se mueve, cada uno escala de 100 % a 0 con curva suave (smoothstep, en un 8 % del
  tiempo) en su turno, los de afuera primero y cada anillo barrido por ángulo, cada turno un poco después del anterior
  (a 0,85 queda solo el del medio); al acercarte, al revés (de 0 a 100 %). El del medio crece hasta el disco entero (u³:
  poco al principio). Antes, el radio del parche se achicaba y todos los puntos a la vez se achicaban con él (la trama
  siempre entera): se cambió a pedido por el uno a uno. Usa Giro de la grilla (0°: en cuadrado, 45°: en rombo); las
  Subdivisiones, Espacio y Tamaño no se aplican. Se probó que el del medio creciera parejo y se comiera a los de al lado
  (cada uno achicándose al llegarle el borde): tapaba la trama, se veía un disco en un campo de puntos.
  **K** (la que se ofrece como **Option D**, `inks4`, `drawInks`): la partícula como **tintas**, una roseta de halftone
  CMYK pero con **tonos parecidos del color de la partícula** (poco contraste, a pedido: el color, medio shade más claro,
  medio y uno más oscuro; `shadeF`), **sin partirse más**. De cerca, **8 puntos iguales** (91 de 272): uno en el medio y 7
  alrededor a un séptimo de vuelta (Giro de la grilla + 15°), apenas encimados y **multiplicados** donde se pisan, como
  tinta. Al alejarte van al medio, crecen hasta el disco y sus tonos pasan al color; la multiplicación se va antes
  ((1 − u)³: pareja, los apilados se oscurecían mucho a mitad de camino): al final, el punto plano. Antes: 4 de distinto
  tamaño, con más contraste (un shade más claro y dos más oscuros); un anillo de 8 sin el del medio se pisaba tanto que
  se veía una flor oscura con un agujero.
  **L** (la que se ofrece como **Option E**, `deepHT`): **el punto de Halftone como lo dibuja su lupa**
  (`PrismSprite.halftone`): el disco en trama fina, hasta 5 mitades (32 celdas de lado), con los valores por defecto de
  Halftone (oscuro y denso, con sus agujeros), girada por Giro de la grilla. **Se anima como en Halftone**: la
  profundidad sale del tamaño de la partícula en pantalla, celdas de ~4 px (`deepG` en `draw`), así al acercarte los puntos
  se parten nivel por nivel y al alejarte se juntan; desde Morph desde esa profundidad entra con el morph (sin salto). En la
  caché, 32 pasos por nivel (160), como la lupa de Halftone.
**Todas planas** (a pedido): cada círculo de un solo color, el de la partícula, sin
  sombras ni relieve (el shading de la marca, Figma 6263:850, `GLOSS` / `glossBall`, sigue en el código sin usarse). Cada bola se dibuja una vez por tamaño y desenfoque
  y se estampa (`ballSprite`). **Desenfoque** (toggle): algunas bolas al azar, desenfocadas (**Cuántas**, **Cuánto**, en px
  del diseño; la central nunca), **mixto**: cada una con su cantidad, de casi nada a todo Cuánto (más con poco; el sello
  redondea a 0,1 px: con 0,5 px quedaban dos valores); cada partícula (8 variantes) a su manera. **Desplazamiento turbulento** (toggle): cada
  círculo se mueve por su cuenta siguiendo una turbulencia que fluye (ruido de valor en espacio y tiempo, más un lugar
  propio en el ruido, `wander`), y **sigue siendo círculo** (deformar la partícula entera se probó y se sacó a pedido);
  **Desplazamiento** (a 1, 24 px del diseño), **Escala** (más fina: vecinos menos parecidos), **Velocidad**; la central
  se mueve la mitad, y nada al llegar al punto plano. Se dibujan en cada cuadro mientras están a mitad de camino o con
  turbulencia, todas en una hoja 2D (`_prepareOpt`); el racimo y las bolas desenfocadas pasan del disco final: se dibujan con margen (`OPT_PAD`, 1,3).
- **Transición por zoom, continua** (sin tiempo): en Prisma desde, el **núcleo** de la partícula la llena con su color
  (se ve igual que el punto plano); acercándote hasta **Prisma completo** (260 px), el núcleo vuelve a su lugar y el
  resto aparece alrededor. Alejándote, al revés. **Cambio**: **todas a la vez** (por la más grande; por defecto), por tamaño (cada
  una) o escalonado. `prismGrow` en `pixel-model`; `g` (1 = punto plano … 0 = prisma entero) en `prism-sprite.js`.
- **Orbs** (`E_FIGMA`, `eDesign` en `prism-sprite.js`): los círculos de los diseños de Figma (sección 6011:1236, fila de
  abajo: 6001:763 verde, 6001:625 celeste, 6001:675 amarillo, 6001:650 lila; girados 180° en Figma), cada uno con su
  degradé, desenfoque, sombras interiores y orden de capas, **procedural** (ubicados de nuevo por variante y Semilla: chicos
  en anillo, medianos sueltos, grandes nítidos cerca del centro; 16 variantes por color). Su **núcleo** es el círculo
  nítido más grande: crece hasta cubrir el prisma mientras los demás y el vidrio se desvanecen (las capas no cambian de
  orden). Violeta, lavanda u otro color usan el diseño de tono más cercano con sus tonos; en claro, los toques amarillos
  pasan a verde. Vidrio como el Glass de Figma (Refracción, Profundidad, Dispersión, Luz, Desenfoque; `E_GLASS` ajustado
  píxel a píxel).
- **Caracteres** (`buildGlyphs`): una esfera 3D de caracteres (θ λ σ μ π Δ ε φ γ y 0 / 1) por sus paralelos
  (**Líneas de caracteres**, 15 por defecto; **Tamaño de los caracteres**: más chicos, más por línea), en **ABC Areal Mono** (`fonts/`; no tiene griegas: esas salen en
  JetBrains Mono). Cada carácter sigue a un punto de la esfera (no es una textura proyectada); la posición de cada uno se
  calcula una vez, cada carácter se dibuja una vez en una hoja y se estampa, y el lienzo se reutiliza al girar;
  del color de la partícula, que gira con Movimiento; todos igual de brillantes (sin fundido por profundidad), los de
  adelante más grandes, hacia el borde más angostos; se ven un poco más allá del borde (los anillos dan algo de la vuelta,
  `BACK`), no toda la mitad de atrás; los que dan la vuelta entran y salen con un fundido corto (sin flicker). **Transición** (solo Caracteres): **Núcleo** (un disco del color crece desde el
  medio hasta ser el punto plano), **Opacidad** (toda la esfera se llena de color por opacidad) o **Desenfoque** (por
  defecto: la esfera de color crece de 0 a 100 %, de transparente y desenfocada a opaca y nítida, con ease in / out).
  La esfera de caracteres se dibuja una vez y la de color se pinta encima en cada cuadro (`glyphOverlay`), sin escalones.
- **Imágenes** (`buildPhotoE`): el mismo prisma de vidrio que los Orbs (mismo `FS_E2`, mismos ajustes de Vidrio), con una
  de las 7 fotos de `particles/` (foto-1…7.jpg) adentro en vez de los círculos; la variante elige la foto.
  La transición: el **color de la partícula sube desde abajo**, plano y 100 % opaco (sin desenfoque ni fundido), hasta
  cubrir la foto; va **detrás del vidrio** (`pic` en `FS_E2`, `uBl`), así que la lente curva su borde recto (un anillo o
  un disco centrado no mostraban la refracción: una lente redonda los deja iguales). Arranca a ~0,72 bajo el centro (lo
  más abajo que el vidrio muestra: cerca del borde muestra lo de más adentro) y el vidrio se va recién al final
  (`1 − e⁴`). Se probaron y se dejaron: el disco desenfocado desde el centro y el trazo desde los bordes. La foto sube a la placa una vez por tamaño
  (`photoTex`); las partículas en transición se dibujan en cada cuadro, todas juntas en una hoja (`preparePhotos`), con
  512 pasos (sin saltos: con los 24 pasos cacheados de los Orbs se veía trabada). **Gira, sutil** (falso):
  con Movimiento y Velocidad, la foto se mece detrás del vidrio (dos senos lentos, cada foto a su ritmo; ~0,09 del
  radio con el Movimiento por defecto), más en el centro que en el borde, como una esfera que rota (`photoPan`, `uPan`);
  el vidrio, su luz y su borde quedan quietos. La foto va un poco más grande que el círculo (×1,22) para no acabarse.
- Se sacaron a pedido las partículas A (prisma), B (brillo), C y D (átomos) (no confundir con Option A–D) y la
  transición por tiempo (también el "Morph por tiempo", que se probó de nuevo y no funcionó).
- **Performance:** con movimiento, los prismas de Orbs de cada cuadro se dibujan juntos en una sola hoja
  (`PrismSprite.prepare`) a 30 pasos por segundo y del tamaño en que se ven (con 2 px vacíos entre uno y otro: sin eso, un resto de la hoja
  dibujaba una línea de 1 px abajo); el cuadro se redibuja solo cuando cambian.
  Orbs se dibuja en **dos pasadas** (los círculos una vez a una textura, `FS_E1`; el vidrio la lee, `FS_E2`), y con
  movimiento los círculos a 0,65 del tamaño. **La transición de los Orbs** (y la de Imágenes) se dibuja en cada cuadro
  mientras está a mitad de camino, todas las partículas juntas en una hoja (`prepareChange`), con 512 pasos: con los 24
  pasos guardados y el presupuesto de 12 ms por cuadro (`BUDGET`) se veía frameada. Quietas (punto plano o prisma
  entero) siguen guardadas.
- **Movimiento** de las partículas: a 30 pasos por segundo de tiempo real (antes, 30 por unidad de tiempo × Velocidad:
  con Velocidad bajo 1 unos cuadros repetían y otros saltaban). `PrismSprite.setLoop(segundos, velocidad)`: cada seno del
  movimiento da un número entero de vueltas en ese largo (la frecuencia más cercana), así un video vuelve exacto al
  primer cuadro (se usó para los loops de 10 s de Orbs y Caracteres); en Caracteres, la esfera da vueltas enteras.
- Zoom hasta que la partícula mida ~450 px. Sin profundidad de campo (se probó y se sacó).

## Descartado

- **Orbs, Caracteres e Imágenes** (partículas de Pixel): se mandaron a descartes a pedido, reemplazadas por Option A–D.
  Su código sigue (`style` 'e', 'g', 'i' en `prism-sprite.js`; lo de abajo, en Prism, las describe) pero no se ofrecen; un
  preset con una de ellas abre Option A.

- **Transiciones** (`transiciones/`: Mapa de bits, Concéntrico, Giro): se mandó a descartes a pedido. Se sacó de la barra
  de arriba (`EXPLORATIONS` en `toolbar.js`); el código sigue en el repo y se abre por su dirección. Lo de arriba, en
  Estructura, la describe.
- **Transition** (transiciones de una foto a sus píxeles, con plantillas de barrido, radial, por luz, etc.): se hizo y
  se borró a pedido porque no funcionó. No volver a ofrecerlo igual.
- **Puntos estables al hacer zoom** (en Líneas, la grilla anclada al modelo, en mitades, con cada punto elegido por su
  lugar): se probó y se volvió al comportamiento de antes, a pedido: llenaba de puntos muy chicos que no daban definición.
- **Lupa con el halftone del objeto** (lo de abajo suavizado en su tono y leído con una sola trama fina, ×2, como el texto
  del frame de Figma): se probó y se volvió a la anterior (cada partícula subdividida en halftone, ×6), a pedido.
- **Separaciones** (cuatricromía con cuatro tintas de la marca, en trama de semitono): se hizo y se borró a pedido.
- En Transiciones: juntar Orden y Cuadrado en un tramo "Grilla" (los puntos llegando ya cuadrados): se probó y se volvió
  a los cuatro tramos, a pedido ("no funciona bien"). Los bordes de PNG y Comer bordes sí quedaron.

## Presets

- `presets.json` en la raíz: compartidos por todo el repo. Con `npm run dev`, "Guardar preset" escribe ahí (commit para
  compartirlo); sin eso, se guardan en el navegador y se descargan. Un preset es el look, nunca la cámara ni el modelo.
- **Guardar animación** (en Presets): guarda todo para hacer el mismo video otra vez: todos los parámetros (la cámara
  también), la timeline (pistas, curvas, Duración, Giro / Dispersión / Ruido, Cuadros, tamaño, formato) y el modelo de la
  fuente y de cada keyframe de Forma, como **cómo hacerlo** (fuente, sus ajustes y su encuadre, `fit`), no sus triángulos.
  Las imágenes van adentro (colores y profundidad en PNG, una vez cada una, `imgs`); un archivo 3D va con sus triángulos;
  un **video no entra**: al abrirla, se pide subirlo de nuevo. En la lista dice "(animación)". `srcNow`, `srcPack`,
  `srcModel`, `animLoad`. Si no entra en el navegador, se descarga.
