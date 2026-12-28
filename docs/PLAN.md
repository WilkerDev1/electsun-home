# Electsun Home: plan de la primera demo

Escrito el 26 de diciembre de 2026, antes de mover el trabajo a la Legion Go. Lo marcado **decidido** lo dijo el dueño; lo demás es propuesta técnica y puede cambiar si la investigación lo desmiente.

## 1. Qué es

Portal y app de Electsun que gira en torno al sistema solar instalado de cada cliente.

- **Cliente:** al entrar ve su casa en 3D con su tipo de sistema y un panel estético con datos reales si hay monitoreo. Tiene equipos, modelos, garantías, estado de salud, último reporte destacado, historial, alertas y servicios por WhatsApp (problema, revisión, mantenimiento, expansión). No modifica parámetros de la planta. Todo resumido y fácil de entender.
- **Técnico / administrador:** datos completos de cada parte monitorizable, perfiles de clientes, mantenimientos pendientes y reporte asistido paso a paso (formulario, fotos obligatorias, averías, propuestas de mejora o expansión), con lectura profunda del inversor si hay monitoreo.
- **Perfil del sistema:** modo manual paso a paso desde un catálogo de equipos como el de SolarSim. A futuro, automático desde cotizaciones y facturas, o deducido desde el inversor y corregido a mano.
- **Monitoreo propio (Electsun Link):** un ESP32 con RS485, USB, Ethernet, Bluetooth y LTE que lee inversores de cualquier marca sin depender de sus apps. Esta noche es virtual; mañana lo hace la Legion Go con un adaptador USB-RS485.
- **Vincular un monitoreo:** código QR, USB, Wi-Fi y Bluetooth.

## 2. Decidido por el dueño

| Tema | Decisión |
| --- | --- |
| Estilo | «Cambia con el sol»: casa e interfaz claras de día y oscuras de noche según la hora real del sistema |
| Inversor de mañana | Aún no se sabe. Preparar Luxpower, WeCo y Deye por igual, con escáner que detecte marca, velocidad e ID |
| Dónde se trabaja | Todo en la Legion Go, también el servidor de la demo, por Tailscale. pve01 está disponible para después |
| Lenguaje | TypeScript en todo lo que corre en PC, servidor y app: API, emulador, Electsun Link para Linux y laboratorio RS485. Solo el chip ESP32 usará otro lenguaje, más adelante, con los mismos perfiles |
| Tecnología de la app | La demo sale del código del prototipo del rediseño, en web (React DOM, `apps/web`), también en el teléfono; decidido el 26-dic en lugar de React Native. La app de Android es Tauri (Rust) con esas mismas pantallas y actualizaciones propias; decidido el 27-dic: `docs/app-android.md` |
| Edificios 3D | Seis para elegir según el cliente: casa, villa, edificio, comercio, fábrica y finca, hechos en Blender con Opus 5.6 high |
| Otros puertos | Si un inversor ofrece otra vía de lectura (Ethernet, Wi-Fi local, puerto del dongle, bus de la batería), se tiene en cuenta como alternativa al RS485 |
| Modelos | Diseño y tareas difíciles (emulador, firmware): Opus 5.6 high. Grueso del trabajo: Sonnet 5.6 high o xhigh. Los subagentes que hagan falta |
| Autonomía | No molestarlo hasta tener algo decente |
| Diseño | Lucirse. No parecerse a LuxCloud ni a Noor; de ellas solo interesa cómo gestionan datos, reportes e información |
| Creatividad | «Sé creativo y sorpréndeme, no te estanques en los diseños de ejemplo que te mandé». Las referencias fijan el nivel de acabado, no la composición |
| Referencias | Estudiar proyectos importantes y comunitarios; adaptar lo bueno y arreglar lo malo antes que reinventar |

## 3. Arquitectura propuesta

```
electsun-home/
  apps/web          Vite + React: la app (ver apps/web/LEEME.md). `pnpm demo` la sirve con la API en un solo puerto
  apps/consola      La consola del emulador
  apps/api          Node + TypeScript + Fastify, contrato OpenAPI, PostgreSQL, tiempo real por SSE o WebSocket
  packages/profiles Mapas de registros por marca y modelo, como DATOS (fuente única de verdad)
  packages/catalog  Catálogo de equipos exportado de SolarSim (88 equipos, sin precios)
  packages/contracts Contratos en Zod: métricas, perfiles, mensajes MQTT y API. `pnpm contratos` saca OpenAPI y JSON Schema
  packages/modbus   Modbus RTU de solo lectura: tramas, puerto serie, identificación y lectura por perfil
  packages/tokens   Colores, tipografía y espacios en JSON, para generar RN hoy y SwiftUI/Compose mañana
  apps/link         Electsun Link para Linux (la Legion): lee el inversor y publica por MQTT
  apps/emulador     Emulador de planta fotovoltaica con puerto Modbus virtual
  apps/lab          Consola de laboratorio para la prueba con inversor real
```

Flujo: inversor real o emulado → RS485/Modbus → Electsun Link → MQTT → API → base de datos y tiempo real → app.

Razones:

1. **Los protocolos son datos, no código.** Un perfil describe registros, escala, signo, unidad y cómo reconocer el modelo. Lo leen el firmware, el emulador y el laboratorio. Lo que descifremos mañana se corrige en un archivo, sin recompilar.
2. **Laboratorio, Link y emulador comparten el paquete `modbus`.** Lo que lea bien mañana el laboratorio lo leerá igual el Link. El firmware del ESP32 vendrá después y se comprobará con las mismas capturas grabadas y los mismos perfiles.
3. **Contrato OpenAPI y tokens en JSON** para que el paso a nativo reutilice API, modelo de datos y diseño.
4. **MQTT** porque aguanta cortes y LTE.
5. PostgreSQL 18 en Docker, el mismo en la Legion y en pve01 (`compose.yaml`). PGlite solo para pruebas rápidas. El broker MQTT va dentro de la API.

## 4. Emulador de planta

Primero investigar: firmware abierto de inversores híbridos y de inyección que pueda ejecutarse en Linux, y emuladores ya hechos. Si ninguno sirve entero, fabricar el nuestro reutilizando piezas con licencia compatible.

Lo que debe simular:

- Sol de Santo Domingo (posición, nubes, temperatura) con velocidad ajustable, para ver un día en minutos.
- Strings de paneles tomados del catálogo, seguimiento MPPT, recorte por potencia y sombras.
- Baterías LFP con curva de tensión, límites de corriente, temperatura, ciclos y salud.
- Consumo de una casa dominicana (aires, bomba, inversor de noche) y red con **apagones**, voltaje bajo y variación de frecuencia.
- Modos: inyección, autoconsumo, respaldo, aislado, prioridad de batería.
- Fallas a pedido: string caído, aislamiento, sobretemperatura, BMS sin comunicación, panel sucio.
- Salida por un puerto serie virtual, con el mismo mapa de registros que el inversor real. Debe poder responder como Luxpower, WeCo o Deye, además de un inversor de inyección (Huawei, Solis o Fronius).

El firmware no debe poder distinguir si habla con el emulador o con un equipo real.

## 5. Prueba con inversor real

Material según la guía del laboratorio: adaptador Waveshare USB-RS485, breakouts con A y B cruzados, puerto RS485 de monitoreo (no el del BMS ni el del medidor), y en Luxpower el dongle Wi-Fi desconectado durante la prueba.

- **Solo lectura.** Las funciones de escritura Modbus van bloqueadas en el código, no solo por costumbre.
- El laboratorio debe: buscar velocidad, paridad e ID; reconocer la marca; volcar rangos de registros; vigilar cuáles cambian; comparar con lo que muestra la pantalla del inversor; grabar todo en archivos que luego se puedan reproducir sin el equipo.
- Los permisos USB de la Legion ya están: usuario en `uucp` y regla `/etc/udev/rules.d/70-electsun-rs485.rules`, que crea `/dev/electsun-rs485`. El grupo se aplica al volver a iniciar sesión; la regla, al conectar el adaptador.
- La Legion no debe suspenderse mientras esté conectada al inversor. Pendiente de preparar.

Marcas del catálogo: Luxpower (SNA-US 6K, LXP-LB-US 8K/10K/12K, GEN-LB-US 16K), WeCo (XT-6K, XTS-8K/10K/12K), Deye (SG03LP1, SG05LP1, SG05LP2), Ion Energy (ION-LV-12K-US), Huawei SUN2000, Solis S6-GR1P y Fronius Primo.

Pistas por verificar (existencia, vigencia y licencia): lxp-bridge, ha-solarman, kellerza/sunsynk, homeassistant-solax-modbus, huawei-solar-lib, OpenInverterGateway, evcc, OpenEMS, Libre Solar, pymodbus, pvlib.

## 6. Mantenimiento

Los jefes todavía no entregan la hoja de requisitos. La demo usa como base las secciones 9 a 13 de «Electsun Monitor unificado: requerimientos de producto y técnicos» (visita por pasos, fotos antes y después, corriente por string, salud de la planta con sus cuatro casos de prueba, hallazgos, cotización e informe). Los pasos deben ser **datos configurables**, para cambiarlos sin rehacer pantallas cuando llegue la hoja real.

El cliente ve salud, último reporte, historial, alertas, cotización de reparación y factura si no lo cubre el contrato. El técnico ve pendientes y crea reportes. Los técnicos no ven precios ni costos.

## 7. Diseño

- La casa 3D es la protagonista y cambia según el tipo de sistema: inyección, híbrido con baterías, aislado. Flujo de energía visible sobre ella.
- El tema sigue el amanecer y el atardecer del lugar del sistema, con transición suave y opción manual. Ambos deben leerse igual de bien.
- Marca: azul marino `#0F2C64`, celeste `#31B6EF`, naranja `#F7A230` (medidos sobre el logo). El manual de marca indica `#3366CC`, `#3F9ED9` y `#FFCC00`; el diseñador elige una base y lo justifica.
- Gustos conocidos del dueño: interfaz tranquila, texto mínimo, sin bordes de color marcados ni botones chillones, buen contraste, animaciones pulidas, `prefers-reduced-motion` respetado. En 3D: profundidad, reflejos y atmósfera; le molesta lo que parece «3D barato».
- Español primero. Barra inferior en móvil y menú lateral en escritorio.
- Skills: `design-taste-frontend`, `frontend-design`, `modern-web-guidance`, `high-end-visual-design`.

## 8. Fases

| Fase | Trabajo | Modelo | Termina cuando |
| --- | --- | --- | --- |
| 0 | Investigación en paralelo: protocolos por marca, firmware y emuladores abiertos, apps y proyectos de referencia, 3D en React Native | Sonnet 5.6 high | Hay informes en `docs/investigacion/` con fuentes y licencias |
| 1 | Contratos: formato de perfil, mensajes MQTT, OpenAPI y modelo de datos | Orquestador | Los demás pueden trabajar sin esperarse |
| 2a | Diseño: dirección, tokens, pantallas clave y casa 3D | Opus 5.6 high | Capturas revisadas de día y de noche, en móvil y escritorio |
| 2b | Emulador de planta y perfiles | Opus 5.6 high | Un día simulado cuadra: la energía que entra es la que sale |
| 2c | Electsun Link y laboratorio RS485 | Opus 5.6 high | Reconoce los tres emuladores sin decirle cuál es |
| 3 | API, base de datos, roles, catálogo, perfil manual y vinculación | Sonnet 5.6 high | Pruebas en verde |
| 4 | Pantallas de cliente y técnico, y mantenimiento | Sonnet 5.6 xhigh | Recorrido completo de cada rol |
| 5 | Integración: emulador → Link → API → app en vivo | Orquestador | Un apagón simulado se ve en la app |
| 6 | Revisión de código y visual, correcciones y guía para la prueba real | Opus y Sonnet | Demo abierta desde el teléfono por Tailscale |

**Prioridad si el tiempo no alcanza:** laboratorio RS485 y perfiles, luego la vista principal del cliente con datos en vivo, después mantenimiento, y al final el resto.

## 9. Reglas del equipo Legion Go

- 16 GB de RAM compartidos con la GPU, el navegador del dueño y otros hilos. Linux reparte la memoria entre CPU y GPU según haga falta, así que cuenta la columna «disponible» de `free -h`, no la «libre». Un solo render de Blender o emulador de Android a la vez; de 4 a 6 agentes simultáneos.
- **Herramientas (decidido por el dueño):** se instala lo que haga falta, sin limitarse. Ya hay Docker con Compose, ImageMagick, CMake y Ninja. Docker arranca solo al usarlo; hasta reiniciar la sesión, sus órdenes van con `newgrp docker`. Los contenedores publican puertos solo en 127.0.0.1. Para instalar con pacman, pedir la clave con la tarjeta y juntar todo en una sola vez.
- No matar procesos ajenos. Hay otro hilo que a veces usa la máquina (proyecto Cuadra).
- Blender: `~/render/opt/blender/blender`. Modelos de la casa: `~/render/teaser/escenas/casa*.py` y `~/Proyectos/electsun-home-material/3d/casa.blend`. No borrar los originales.
- Los servicios escuchan solo en local y Tailscale, nunca abiertos a internet.
- **3D (decidido por el dueño):** ajustar modelos con el MCP de Blender y alquilar GPU en Google Colab para los renders; tiene un plan pagado de unos US$10. El MCP de este proyecto es `blender_home`, puerto 9885: antes hay que abrir Blender en la Legion con el complemento `blender_mcp` escuchando en ese puerto (del 9881 al 9884 son de los teasers, no usarlos). Colab se maneja con el CLI `~/.local/bin/colab`, ya autenticado, y `~/render/teaser/kit/nube.sh` sirve de ejemplo. La sesión gasta unidades aunque esté parada: mirar el saldo antes de abrirla y cerrarla siempre al terminar.
- pve01 responde desde la PC principal, pero la Legion todavía no tiene su clave autorizada. No hace falta para la demo; pedir permiso antes de autorizarla.

## 10. Privacidad

Las capturas de LuxCloud y Noor contienen nombres de clientes y números de serie reales. Se quedan en la Legion (`~/Descargas/electsun home references`) y no entran al repo, ni a prompts de servicios externos, ni a datos de ejemplo. La demo usa clientes ficticios, señalados como tales.

## 11. Pendiente del dueño

- Hoja de requisitos de mantenimiento de los jefes.
- Marca y modelo del inversor de mañana, en cuanto se sepa.

## 12. Una sola app, no pantallas sueltas

Cada dato nace en un sitio y los demás lo reutilizan. Estas conexiones deben existir y funcionar; las auditorías las comprueban una a una.

| Desde | Hacia | Qué pasa |
| --- | --- | --- |
| Catálogo | Perfil, avisos de compatibilidad, producción esperada, emulador | La ficha del equipo se escribe una vez |
| Escaneo del inversor | Perfil del sistema | Lo detectado completa o contradice lo cargado a mano; el técnico confirma |
| Lectura en vivo | Casa 3D, frase de estado, alertas, salud, formulario del técnico | Una sola lectura para todos; ninguna pantalla recalcula |
| Alerta | Solicitud por WhatsApp, visita, historial | La solicitud lleva la alerta y el equipo; la visita nace sabiendo el motivo |
| Visita | Hallazgos, salud, equipos, historial, próxima visita | Al cerrarla se actualiza todo eso sin volver a escribirlo |
| Hallazgo | Cotización → factura | Con el contrato y la garantía consultados antes de cobrar |
| Garantía y contrato | Alertas, solicitudes, cotización | Avisa antes de vencer; «cubierto» sale solo |
| Hora y lugar del sistema | Tema, luz de la casa 3D, gráficas, «hoy» | Un único reloj solar |
| Perfil de registros | Laboratorio, Link, emulador, escaneo | Se corrige en un archivo y cambia en los cuatro |

Regla: antes de crear un cálculo, texto, componente o tipo, buscar si ya existe. Los compartidos viven en `packages/`.

## 13. Auditorías por fase (decidido por el dueño)

Ninguna fase importante se cierra sin pasarlas. Las hace un agente que no escribió el código, con el encargo original y sin la opinión de quien lo hizo. Los hallazgos se corrigen y se vuelven a revisar.

| Auditoría | Mira | Cuándo |
| --- | --- | --- |
| Interfaz | Jerarquía, coherencia visual, día y noche, móvil y escritorio, textos, accesibilidad, estados vacíos, de carga y de error. Usando la app, no leyendo el código | Al terminar el diseño, las pantallas y la integración |
| Funciones | Recorridos completos por rol, la tabla de la sección 12, datos que se contradicen entre pantallas, callejones sin salida | Al terminar las pantallas y la integración |
| Interna | Duplicación, límites entre paquetes, una sola fuente por dato, errores, permisos, consumo de memoria, solo lectura hacia el inversor | Al terminar el laboratorio, el emulador, la API y la integración |

## 14. Interfaz del emulador

El emulador tendrá su propia consola visual: la planta en marcha, el sol y las nubes, cada string, la batería, los consumos de la casa y el tráfico Modbus, con controles para mover la hora, cortar la luz y provocar fallas. Usa los tokens, los componentes y los edificios 3D de la app. Se construye cuando el emulador y el sistema de diseño estén listos.
