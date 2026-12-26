# 3D de la casa en Expo

26-12-2026. **[P]** = probado aquí. **[L]** = leído en documentación, npm o GitHub, sin probar. **[E]** = estimación o juicio mío.

## Recomendación

- **Esta noche: enfoque B.** Renders de Blender Cycles (un fotograma por momento del día y tipo de sistema), fundido cruzado y flujo de energía en SVG encima. Es lo único que hoy se ve caro, carga en menos de medio segundo y casi no usa la GPU del teléfono. No hace falta Colab: la Legion saca cada render de 2048×1536 en 2,4–3 min por CPU. **[P]**
- **Después: C (híbrido).** Los renders quedan como portada y respaldo; para girar y ver equipos, R3F 9 + `expo-gl` (WebGL2) con el GLB y **luz horneada** (día y noche mezclados por shader). WebGPU cuando R3F 10 sea estable. **[E]**
- **No** publicar el GLB con luz en tiempo real tal como sale de Blender: corre a 60 fps, pero se ve a «3D barato». **[P]**

Límite de B: no gira. Solo admite un desplazamiento o zoom muy leve, y cada combinación nueva de equipos es un render más.

Al implementarlo:

- Fundido y AVIF/WebP con `expo-image` (~58.0.19, MIT); el flujo con `react-native-svg` (15.16.0, MIT), mismo código en web y nativo. **[L]** El prototipo medido es HTML + CSS puro.
- El flujo sale de los datos: sin lectura, sin animación (regla del proyecto). De noche no hay flujo desde los paneles.
- Encuadre propio para móvil y para escritorio; lo probado es 4:3.

## 1. Opciones de 3D en Expo (web y nativo)

Base actual: **Expo SDK 58** (`expo` 58.1.5), React Native 0.88.2, React 19.3.0; el 59 está en `next`. **[L]** (`bundledNativeModules.json` y npm)

| Opción | Versión | Web | Nativo con SDK 58 | Sombras / HDR-IBL / bloom | JS web (gzip) **[P]** | Mantenimiento **[L]** | Licencia |
|---|---|---|---|---|---|---|---|
| R3F + `expo-gl` + three | R3F 9.8.2, expo-gl 58.0.4, three 0.188.0 | Sí (DOM, WebGL2) | Sí, `@react-three/fiber/native` | Sí / sí en web, nativo por probar / sí en web, frágil en nativo | 312 KB (con React, 67) | Activo | MIT |
| three WebGPU + `react-native-webgpu` | 0.30.0, three 0.188.0 | Sí (`navigator.gpu`, o WebGL2 de respaldo) | Sí, con *development build* (no Expo Go), nueva arquitectura, Android API 26+ | Sí / sí / sí (nodos TSL) | 223 KB (solo three/webgpu) | Muy activo | MIT |
| `react-native-filament` | 1.11.0 (27-05-2026) | **No** | **No compila en iOS con RN 0.88**; la incidencia señala fallos en Android y JS | Sí / sí (IBL KTX) / sí | — | Parado desde mayo | MIT |
| `<model-viewer>` | 4.4.0 | Sí | Solo dentro de WebView | Sombra de contacto / sí / con `model-viewer-effects` | 316 KB | Activo (Google) | Apache-2.0 |
| Babylon React Native | 2.0.10; `@babylonjs/core` 9.40.0 | Solo con `@babylonjs/core`, otro camino | Sí (Babylon Native) | Sí / sí / sí | ~930 KB (importación gruesa, tope) | Activo, comunidad pequeña en RN | MIT / Apache-2.0 |
| WebView o componente DOM (`'use dom'`) con three | Expo DOM; `react-native-webview` | Sí (en web es DOM normal) | Sí | Lo que dé WebGL del WebView | igual que three: 131 KB base | Activo (Expo) | MIT |

Notas:

- **R3F 10** (`10.0.0-beta.1`) pasa a WebGPU por defecto y saca React Native a `@react-three/native`, que **aún no está en npm** (404). No usar todavía. **[L]**
- `expo-gl`: hay una incidencia abierta reciente en Android (el contexto no se libera al desmontar, [expo#55948](https://github.com/expo/expo/issues/55948)). En nativo, probar pronto el multisampling del posprocesado, que ha dado fallos. **[L]**
- **WebGPU exige HTTPS.** Por `http://` sobre Tailscale no existe `navigator.gpu` y three cae a WebGL2. Haría falta `tailscale serve` con certificado, que publica el nombre de la máquina en el registro público de certificados. WebGL y el enfoque B funcionan por HTTP. **[L]**
- El componente DOM es la vía más barata para llevar a nativo una escena three ya hecha en web: un solo código. A cambio, corre en un WebView. **[L]**
- Rendimiento y tamaño en **nativo**: no medidos. No se compiló ninguna app.

## 2. Enfoques

| | A: GLB en tiempo real con luz horneada | B: renders + SVG | C: híbrido |
|---|---|---|---|
| Calidad | Buena si el horneado está bien hecho; reflejos y charcos se pierden o se simulan **[E]** | La de Cycles **[P]** | La de B en portada |
| Peso | GLB 3,3–4,2 MB + HDRI 1,3 MB + JS 0,17 MB **[P]**; los lightmaps suman **[E]** | 80–170 KB por imagen (AVIF o WebP) **[P]** | B al abrir; A al pedirlo |
| Batería | GPU dibujando sin parar; hay que limitar a 30 fps o dibujar bajo demanda **[E]** | Mínima: imagen fija y un trazo animado **[E]**, sin medir | Baja casi siempre |
| Trabajo | Alto: UV sin solapes, horneado, rehacer materiales procedurales, partir mallas **[E]** | Bajo **[P]** | A + B |
| Girar | Sí, con ángulo limitado | No | Sí, en la vista viva |
| Cambiar según equipos | Ocultar nodos; el horneado conserva sombras de lo oculto si no se separa | Un render por combinación | Ambos |
| Riesgo hoy | Alto | Bajo | Medio |

Coste de B: 3 tipos × 4 momentos = 12 imágenes, unos 30–35 min de CPU con el guion de prueba. Amanecer y atardecer **no están probados**: falta escribir esas dos luces.

## 3. El modelo (`casa.blend`)

88 MB, Blender 5.2.6, Cycles. No se tocaron los originales. **[P]**

**Qué es:** no es una casa entera. Es un **patio técnico**: muro de hormigón con los equipos, cubierta inclinada de junta alzada con 8 módulos, cuarto técnico con lucernario, un volumen lateral de casa con celosías, tapias, arriates, plantas y suelo mojado. Sin puertas ni ventanas normales ni interior amueblado.

- 279 objetos (202 mallas, 57 vacíos, 18 luces, 2 cámaras), 54 materiales, 27 imágenes (hasta 4K, con HDRI).
- 1,81 M triángulos; **1,35 M son gotas de lluvia**. Sin gotas ni bruma: 462.000.
- Animado a 384 fotogramas (cámara, focos y pulsos de energía).

**Separado (nombres que sobreviven al GLB):** módulos (`i_c_modulo`), inversor (`i_c_inversor`), dos torres de baterías (`i_c_bateria_i`, `_d`), medidor (`i_c_medidor`), tablero, seccionador, cables (`cab_*`), tubos, canaleta.

**Mezclado por material, no por equipo:** prensaestopas, racores, abrazaderas y tornillos (`instalacion_*`, `montaje_*`).

**No hay:** postes ni red (la acometida va enterrada; lo que parecen postes en los renders son troncos de palmera).

**Materiales y glTF:**

| Qué | Exporta | Para conservarlo |
|---|---|---|
| Colores, metal y rugosidad constantes (equipos) | Sí | — |
| Texturas de hormigón y plantas | Parcial: la imagen sale, el viraje a gris y la humedad no | Hornear |
| Variación por ruido, hormigón mojado, charcos | No | Hornear |
| Pulsos de los cables (atributo + matemática) | No | Rehacer en shader |
| Cielo HDRI, luces de área, bruma | No | HDRI aparte; hornear la luz |

**Tipos de sistema:**

- **Híbrido:** está listo.
- **Inyección:** ocultar baterías, sus cables y zócalo. Probado: queda limpio (`variante-inyeccion-dia-960.png`).
- **Aislado:** ocultar medidor y tubos de red. Probado: **quedan racores y abrazaderas flotando**; hay que partirlos en `casa.py`. Además, para que se entienda «aislado» conviene añadir un generador o más batería.

**Peso del GLB** **[P]** (sin gotas ni bruma; MB = 10⁶ bytes):

| Variante | Completo | Solo geometría |
|---|---|---|
| Crudo (texturas originales) | 83,0 | 11,4 |
| Draco (texturas originales) | 73,3 | 1,5 |
| Meshopt | — | 2,4 |
| Texturas 1K WebP + Draco | **3,3** | |
| Texturas 1K WebP + Meshopt | **4,2** (2,7 con gzip) | |
| Texturas 1K KTX2 (ETC1S/UASTC) + Meshopt | 11,8 | |

Usar Meshopt + WebP. KTX2 pesa más en la red, pero ocupa menos memoria de GPU: solo merece la pena si el teléfono sufre.

## 4. Renders de prueba: ¿alcanza el nivel?

**El modelo sí; el encuadre todavía no.** **[P]** + **[E]**

Lo bueno: equipos, cubierta, módulos y hormigón se ven fotográficos. La noche, con bañadores, charcos y líneas ámbar, ya tiene la profundidad y los reflejos que se piden. Eevee queda casi igual de día y tarda 7 s frente a 23 s (Cycles CPU, 960 px, 48 muestras). A 2048×1536 y 96 muestras: 141 s de día, 177 s de noche.

Lo que hay que mejorar antes de enseñarlo:

1. Parece un cuarto de equipos, no «tu casa»: añadir fachada, puerta, ventanas encendidas.
2. Mucho suelo vacío; recortar o poner terraza, piso y vegetación delante.
3. De día, todo gris azulado: sol más cálido, sombras con intención, verde y cielo.
4. No se ve cielo y los troncos de palmera parecen postes: subir las copas al encuadre o quitarlas.
5. De noche los paneles son un bloque negro: reflejo de luna o filo de luz.
6. Trazar el flujo proyectando desde Blender los puntos de los cables (hoy puse las coordenadas a mano).

## 5. Prueba en navegador

**[P]** three 0.188.0, Chromium de Playwright (chromium-1255) sin ventana, GPU real de la Legion (Radeon 780M, Vulkan). Escena: GLB Meshopt, HDRI 1024×512, un sol con sombra 2048, AgX, bloom, MSAA ×4.

| Caso | fps |
|---|---|
| 960×720 | 60 (tope) |
| 412×915 a escala 2 | 60 (tope) |
| 1920×1080 | 60 (tope) |
| 2560×1440 | 49 (peor cuadro 67 ms) |

- Carga en local: 0,4–0,7 s hasta el primer cuadro. Red simulada, sin gzip (6,1 MB): 20 Mbps 3,0–4,7 s; 8 Mbps 6,7 s.
- 496 llamadas de dibujo y 800.000 triángulos en el primer cuadro (incluye la pasada de sombra). Conviene unir mallas fijas.
- JS: 687 KB, 174 KB gzip.
- Aspecto: plano y apagado, suelo sin reflejos, noche sin ambiente (`threejs-glb-sin-hornear-*.png`). Los ajustes fueron rápidos: es un punto de partida, no el techo de A. **No horneé lightmaps.**
- Enfoque B en la misma máquina: 60 fps, primer cuadro en 0,1 s en local y 0,3 s a 8 Mbps.
- **No se probó en ningún teléfono.** Los fps de la Legion no predicen los del Android.

## 6. Render final en Colab

No se abrió ninguna sesión. `~/render/teaser/kit/nube.sh` sirve de patrón, pero está atado a las escenas de `teaser/`; para `casa.blend`:

```bash
C=~/.local/bin/colab
$C pay                                  # mirar el saldo antes
$C new -s electsun --gpu T4
# instalar Blender 5.2.6 (como el caso `instalar` de nube.sh)
# subir casa.blend (88 MB, en trozos de 12 MB como `subir`) y render_iso.py
$C exec -s electsun -f lanzar.py        # blender -b casa.blend -P render_iso.py -- dia salida.png --w 2560 --muestras 256 --gpu
$C download -s electsun /content/salida.png salida.png
$C stop -s electsun                     # siempre: gasta aunque esté parada
```

`exec` se corta a los 30 s sin salida: los renders largos se lanzan en segundo plano (función `fondo` de `nube.sh`). La opción `--gpu` del guion **no está probada**. Para imágenes fijas, la CPU de la Legion basta; Colab compensa si se hacen secuencias o muchas combinaciones.

## Archivos de prueba

En `~/Proyectos/electsun-home-material/3d/pruebas/` (fuera de git):

- Renders: `cycles-cpu-iso-{dia,noche}-{960,2048}.png`, `eevee-iso-dia-960.png`, `{dia,noche}-{1440,2048}.{avif,webp}`, `variante-{inyeccion,aislado}-dia-960.png`.
- GLB: `casa-web-{meshopt,draco}-1k-webp.glb`, `casa-web-meshopt-ktx2.glb`.
- Capturas web: `threejs-glb-sin-hornear-{dia,noche}.png`, `enfoqueB-web-flujo-{dia,noche}.png`.
- Guiones: `render_iso.py`, `banco-web/` (para repetir la prueba, copiar allí el GLB como `casa-web-meshopt.glb` y los AVIF).

## Licencias y fuentes

- Recursos del modelo: Poly Haven, **CC0** (`~/render/teaser/assets/casa/FUENTES.md`); el resto es modelo propio.
- No se copió código ajeno al repo. Herramientas de prueba: gltf-transform 4.5.1 (MIT), KTX-Software 4.4.2 (Apache-2.0), three (MIT), Playwright (Apache-2.0).
- Ninguna opción de la tabla es GPL ni AGPL.

Enlaces:

- Expo SDK 58: <https://expo.dev/changelog/sdk-58> · GLView: <https://docs.expo.dev/versions/v58.0.0/sdk/gl-view/> · DOM: <https://docs.expo.dev/guides/dom-components/>
- R3F: <https://github.com/pmndrs/react-three-fiber> · v10: <https://r3f.docs.pmnd.rs/next/migration/v10> · native: <https://github.com/pmndrs/native>
- three: <https://github.com/mrdoob/three.js>
- react-native-webgpu: <https://github.com/wcandillon/react-native-webgpu> · requisitos: <https://wcandillon.github.io/react-native-webgpu/docs/getting-started/installation>
- react-native-filament: <https://github.com/margelo/react-native-filament> · RN 0.88: <https://github.com/margelo/react-native-filament/issues/362>
- model-viewer: <https://github.com/google/model-viewer> · efectos: <https://modelviewer.dev/examples/postprocessing>
- Babylon React Native: <https://github.com/BabylonJS/BabylonReactNative>
- react-native-webview: <https://github.com/react-native-webview/react-native-webview>
- WebGPU y contexto seguro: <https://developer.mozilla.org/docs/Web/API/Navigator/gpu> · Tailscale Serve: <https://tailscale.com/docs/features/tailscale-serve>
