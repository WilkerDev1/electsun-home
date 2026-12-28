# Licencias y avisos de dependencias

Revisado el 26 de diciembre de 2026 sobre `pnpm-lock.yaml`. Se repite con `pnpm audit` y `pnpm licenses list` antes de cada entrega.

## Licencias que no son permisivas

| Paquete | Licencia | Dónde | Qué implica |
| --- | --- | --- | --- |
| `@img/sharp-libvips-*` 1.3.5 (binario de `sharp`) | LGPL-3.0-or-later | Solo el servidor (`apps/api`), para limpiar las fotos | Se usa como biblioteca aparte y sin modificar. Alojado por nosotros no obliga a nada. Si algún día se entrega el servidor a un tercero, hay que incluir el aviso y dejar que cambie esa biblioteca |

No hay dependencias que sean solo GPL o AGPL.

## Código QR del Link

| Qué | Licencia | Dónde |
| --- | --- | --- |
| [qr](https://github.com/paulmillr/qr) 0.7.2, sin dependencias | MIT o Apache-2.0 | `apps/web/src/datos/camara.ts`: lee el QR del Link donde el navegador no trae `BarcodeDetector` (iPhone, Firefox) y de una foto. Se baja solo al usarlo. Se descartó `zxing-wasm`: pide relajar la política de contenido |

## El mapa con calles

Revisado el 27 de diciembre de 2026.

| Qué | Licencia | Dónde |
| --- | --- | --- |
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) 6.23.1 | BSD-3-Clause. Lo que trae dentro es ISC, MIT y BSD | `apps/web/src/graficas/calles`. Se baja solo al abrir el mapa grande |
| [PMTiles](https://github.com/protomaps/PMTiles) 4.5.0, con `fflate` | BSD-3-Clause y MIT | Lee el archivo por trozos |
| El estilo | Propio | `calles/estilo.ts`: colores de nuestros tokens sobre los nombres de capa del esquema de [Protomaps](https://docs.protomaps.com/basemaps/layers). No se copió ninguno de sus estilos ni se usan sus iconos |
| Las letras | OFL 1.1 | Las mismas de la app, de `apps/web/fuentes` |
| Los datos: OpenStreetMap, en teselas de Protomaps | ODbL 1.0 | Un archivo aparte en el servidor (`docs/mapa.md`), fuera del repo. En el repo solo va la frontera con Haití, simplificada (`calles/pais.ts`) |

Lo que pide la ODbL: el crédito «© OpenStreetMap» a la vista y enlazado a `openstreetmap.org/copyright`, y está sobre el mapa. Obliga a compartir una base de datos que mezcle la suya con otra: por eso los sistemas de los clientes se pintan encima en el momento y no se guardan con sus datos.

## La app de Android

Revisado el 27 de diciembre de 2026 sobre `apps/movil/Cargo.lock` (`cargo metadata`, solo lo de Android).

| Qué | Licencia | Dónde |
| --- | --- | --- |
| [Tauri](https://github.com/tauri-apps/tauri) 2.13, con wry y tao | MIT o Apache-2.0 | `apps/movil` y `apps/banco`. La plantilla de `gen/android` es suya |
| `minisign-verify` 0.3 | MIT | Comprueba las firmas. `minisign`, también MIT, solo en las pruebas |
| `ureq` 3, `rustls`, `tar`, `flate2`, `sha2`, `serde` | MIT o Apache-2.0 | Bajar y abrir los paquetes |
| `ring` | Apache-2.0 e ISC | El cifrado de `rustls` |
| `webpki-roots` | CDLA-Permissive-2.0 | Los certificados raíz de Mozilla |
| AndroidX, Material y Kotlin | Apache-2.0 | El lado de Android. WorkManager (`androidx.work`) sube lo pendiente con la app cerrada; no usa los servicios de Google Play |
| [jni](https://github.com/jni-rs/jni-rs) 0.21 | MIT o Apache-2.0 | `apps/movil/src-tauri`: Kotlin pide a Rust la página de subir. Ya venía con Tauri |

**No son permisivas del todo**: `cssparser`, `cssparser-macros`, `selectors`, `dtoa-short` y `option-ext` son MPL-2.0 y vienen dentro de Tauri; no se pueden quitar. Usadas sin modificar no obligan a abrir lo nuestro: solo a decir que están y de dónde salen.

La idea de servir las pantallas desde el disco es de [tauri-plugin-hot-update](https://github.com/yanqianglu/tauri-plugin-hot-update) (MIT o Apache-2.0); el código es propio.

## Lectura de inversores

| Qué | Licencia | Dónde |
| --- | --- | --- |
| `@jellybrick/dbus-next` 0.11.4, con `fast-xml-parser` y `fast-xml-builder` | MIT | `packages/modbus/src/bluetooth.ts`: Bluetooth por BlueZ. Lo cargan el laboratorio y, solo con `--puerto ble`, el Link |

Mapa de Senergy y del WeCo XTS (`packages/profiles/perfiles/senergy.json` y `weco-xts.json`): se tomaron los números de registro, que son hechos; ni código ni tablas copiadas. Enlaces y certeza, en [weco-xts.md](weco-xts.md).

| Consultado | Licencia | Uso |
| --- | --- | --- |
| [iPeel/HA-Skyline](https://github.com/iPeel/HA-Skyline) | CC BY-NC 4.0, **no comercial** | Solo hechos |
| [evcc](https://github.com/evcc-io/evcc), [Polycab-Senergy](https://github.com/pankajsammal/Polycab-Senergy-Solar-Inverter-Modbus-TCP-Integration-for-Home-Assistant), [HH-Modbus](https://github.com/ZaviiNet/HH-Modbus) | MIT | Solo hechos |
| [ha-weco-noor](https://github.com/sanfy89/ha-weco-noor) | Sin licencia | Solo consultado |
| [dfch/BydCanProtocol](https://github.com/dfch/BydCanProtocol) | MIT | Solo hechos: qué es cada bit de las tramas CAN de una batería |
| Protocolo CAN de batería de baja tensión V1.3 (Pylontech y compatibles) | Con derechos reservados | Solo hechos: los permisos de 0x35C |
| [ha-solarman](https://github.com/davidrapan/ha-solarman), definición de CHINT | MIT | Solo consultado, para contrastar |
| Protocolo Modbus de APD V1.2 y el que CHINT dio a un usuario, V4.25 | Sin licencia. El de APD lleva la marca «confidencial», aunque un distribuidor lo publicó | Solo hechos: qué dirección y qué bit es cada falla, con textos propios. No se guardan en el repo ni se reparten |
| Manuales y fichas de WeCo, Senergy y SunGoldPower | Con derechos reservados | Solo hechos: medidas, corrientes, y código y nombre de cada falla |
| Foro de Home Assistant y ayuda de SolarAssistant | Sin licencia de reutilización | Solo hechos, citados |

## Material del diseño nuevo

| Qué | Licencia | Dónde |
| --- | --- | --- |
| Google Sans Flex, con otro nombre como pide su licencia | OFL 1.1 | `docs/rediseno/prototipo/fuentes`, `apps/web/fuentes` y `apps/consola/fuentes`, con el texto de la licencia |
| Formas, muelles y medidas de Material 3 (androidx Compose) y `material-color-utilities` | Apache-2.0 | `docs/rediseno/tokens.ts`; la segunda, solo al generar los colores |
| React y react-dom 19.3, motion 12.43 | MIT | Prototipo y `apps/web` |
| Vite 8.4 y `@vitejs/plugin-react` 6.4 | MIT | Solo para construir `apps/web` |
| Phosphor Icons | MIT | Signos de la consola: `apps/consola/src/ui/signos.ts`, sacados con `herramientas/iconos.mjs` |
| Provincias de Natural Earth | Dominio público | Mapa del técnico |
| Iconos, dibujos, edificios y equipos en 3D | Propios | `packages/escenas`, prototipo |

## Datos de terceros

Consultado el 26 de diciembre de 2026.

### Clima: MET Norway, Locationforecast 2.0

Fuentes: [condiciones del servicio](https://api.met.no/doc/TermsOfService), [licencia de los datos](https://api.met.no/doc/License) y [el producto](https://api.met.no/weatherapi/locationforecast/2.0/documentation).

- Datos bajo NLOD 2.0 y CC BY 4.0: se pueden usar comercialmente con atribución. La respuesta de `/clima` trae el texto («Datos de MET Norway (CC BY 4.0)») y la pantalla tiene que enseñarlo. No se puede dar a entender que lo publica MET Norway o Yr.
- Hay que identificarse en `User-Agent` con el nombre de la aplicación y **una forma de contacto** (web o correo de la empresa). Avisan de que responden 403 si falta o es genérico, y de que no se falsee.
- No repetir antes de `Expires`, preguntar con `If-Modified-Since`, no más de una vez cada tres horas fuera de los países nórdicos, menos de 20 peticiones por segundo y como mucho cuatro decimales en las coordenadas.

Cómo se cumple (`apps/api/src/clima/met.ts`): la consulta sale solo del servidor, por casillas de 0,1° (unos 11 km), sin nada que identifique a un cliente; respeta `Expires`, `If-Modified-Since` y las tres horas; una sola pregunta por casilla a la vez.

**Desactivado hasta tener con qué identificarse.** `CLIMA_AGENTE` viene vacío y así no sale ninguna petición a MET Norway: la demostración y lo emulado usan el clima simulado, y un sistema real queda sin clima ni pronóstico (`sin_clima`). Decisión de quien lleva Electsun: por ahora el clima es ficticio; más adelante se identificará con la web de la empresa (ponerla en `CLIMA_AGENTE` en `.env`).

No se usa Open-Meteo: su servicio gratuito no es para uso comercial.

### Sol: NASA POWER

Fuente: [NASA POWER](https://power.larc.nasa.gov/), parámetro `ALLSKY_SFC_SW_DWN` (CERES), comunidad RE. Datos con licencia CC BY 4.0: se pueden usar comercialmente con atribución, sin dar a entender que NASA respalda el producto. Sin cuenta ni clave. Consultado el 27 de diciembre de 2026.

- **Promedio de cada mes**: climatología 2001–2025 de los 15 puntos del país, copiada en `apps/api/src/dominio/irradiancia.ts`.
- **Cada día**: el servidor lo pide una vez al día (`apps/api/src/clima/nasa.ts`), siempre la misma caja, sin nada que identifique a un cliente ni a la empresa. Se apaga con `SOL_REAL=0`.
- El crédito se ve en Ajustes («Datos del sol: NASA POWER (CC BY 4.0)»), debajo de la versión, y donde la oficina pregunta con qué se compara el rendimiento.

### Factor de emisión de la red dominicana

**0,6277 tCO₂/MWh, año 2024**: el factor simplificado para inventarios de gases y huella de carbono del [resumen ejecutivo «Actualización del factor de emisión de CO₂ del SENI (2019–2024)»](https://mem.gob.do/wp-content/uploads/2025/08/Resumen-ejecutivo-para-tomadores-de-decisiones.pdf), Ministerio de Energía y Minas, publicado en agosto de 2025. El margen combinado para proyectos MDL del mismo documento es otro (0,6649) y no se usa. Es una cifra citada, no se copia material del documento. La respuesta de `/ahorro` lleva el valor, el año y la fuente.

### Árboles y carbón: EPA

[Greenhouse Gas Equivalencies Calculator, cálculos y referencias](https://www.epa.gov/energy/greenhouse-gas-equivalencies-calculator-calculations-and-references), de la agencia ambiental de Estados Unidos (dominio público). Consultado el 27 de diciembre de 2026; la página dice actualizada el 4 de agosto de 2026.

- **Árbol**: 0,060 t de CO₂ por árbol urbano plantado y crecido durante diez años. Por eso la pantalla dice «árboles en diez años».
- **Carbón**: 9,00 × 10⁻⁴ t de CO₂ por libra quemada, 1,984 kg de CO₂ por kilo.

Se aplican al CO₂ que sale del factor dominicano de arriba. Otras apps de inversores usan factores más altos (cerca de 1 kg de CO₂ por kWh y 18 kg por árbol al año), y sus cifras salen mayores con la misma energía.

### La app de los Electsun Link

`apps/banco` usa lo mismo de Tauri que la de Android. En Linux abre su ventana con GTK y WebKitGTK del sistema (LGPL), enlazados y sin copiar. Las herramientas que se usarán con el ESP32, con su licencia, están en `docs/banco-link.md`; aún no entra ninguna.

## Avisos de seguridad abiertos

| Paquete | Gravedad | Por dónde entra | Alcance aquí |
| --- | --- | --- | --- |
| `domutils` 3.2.2, `css-what` | 2 altos y varios medios (consumo de CPU con documentos muy anidados) | `react-native-svg` → `css-select` | Solo se ejecuta al leer SVG con hojas de estilo desde texto (`SvgCss`). La app no lo usa: dibuja sus trazos. Se quita cuando `react-native-svg` actualice |
| `esbuild` antiguo | Medio | `drizzle-kit` | Herramienta de desarrollo: genera migraciones. No va en el producto |
| `minimatch` | Medio | `@expo/fingerprint` | Herramienta de compilación. No va en el producto |

No se fuerzan versiones mayores por debajo de quien las pide: romperlas sería peor que el aviso. Revisar si alguna pasa a usarse con datos de fuera.
