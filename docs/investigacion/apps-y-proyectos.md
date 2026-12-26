# Apps y proyectos de referencia

Consultado el 26 de diciembre de 2026. Las capturas propias se miraron en local; aquí no hay nombres, direcciones ni números de serie.

Cómo leer las fuentes:

- **Captura:** visto en las capturas de LuxCloud o Noor (la app de WeCo). Son 60 archivos, no 45.
- **Repo / página:** leído directamente.
- **Búsqueda:** resumen de un buscador sobre reseñas, foros o páginas que no abrí. Sirve como pista, no como medida de frecuencia.

## Lo que nos quedamos

1. **Casa 3D con flujo encima y cuatro números** (solar, red, batería, consumo), con la hora del dato. Origen: captura de LuxCloud y Noor.
2. **Estado del sistema en una frase** («Con luz de la calle», «Usando batería», «Sin conexión desde las 14:10»), antes que cualquier cifra. Origen: «Mode / System On Grid» de Noor.
3. **Periodos Hoy / Semana / Mes / Año / Total**, separando potencia (ahora) de energía (acumulado). Origen: captura de Noor.
4. **Balance de energía por origen y destino** («de dónde salió lo que consumiste»), calculado una sola vez. Origen: Noor, tarjetas Energy de [Home Assistant](https://www.home-assistant.io/dashboards/energy/).
5. **Eventos con inicio, fin, duración y filtro Activos / Resueltos.** Origen: captura de LuxCloud.
6. **Estado agregado OK / Aviso / Falla por equipo y por planta**, y vista de flota con las alarmas activas primero. Origen: filtro Notice/Normal de LuxCloud; [VRM, alarmas y flota](https://www.victronenergy.com/media/pg/VRM_Portal_manual/en/alarms-and-monitoring.html).
7. **Vigilar la comunicación como una alarma propia**, distinta de las fallas del equipo. Origen: [VRM](https://www.victronenergy.com/media/pg/VRM_Portal_manual/en/alarms-and-monitoring.html).
8. **Historial de firmware** (componente, versión, fecha, resultado) y foto de la instalación en la ficha de la planta. Origen: captura de Noor.
9. **Detalle de batería para el técnico:** SOC, SOH, ciclos, celda máxima y mínima en voltaje y temperatura. Origen: captura de LuxCloud y Noor.
10. **Flujo animado cuya velocidad depende de la potencia, con umbral para ignorar valores mínimos.** Origen: [power-flow-card-plus](https://github.com/flixlix/power-flow-card-plus) (MIT).
11. **Plantillas como datos, con versión, rango y condición por campo.** Origen: [XLSForm](https://xlsform.org/en/) y [ODK](https://docs.getodk.org/form-logic/), [JSON Forms](https://jsonforms.io/docs/uischema/rules).
12. **Acceso a soporte desde la pantalla de estado**, con el contexto ya puesto en el mensaje de WhatsApp. Origen: [app Enphase](https://enphase.com/homeowners/app) (búsqueda para «soporte desde Status»).

## Lo que evitamos

1. **Cifras que se contradicen en la misma pantalla.** En Noor, las tarjetas del día dan una exportación e importación de unos 18 kWh cada una, y el diagrama y las donas del mismo día dan cerca de 1 kWh a la red y 100 % del consumo desde paneles. Origen: captura.
2. **Ceros donde no hay dato.** Días futuros dibujados como cero en la gráfica semanal y planta desconectada con «0.0 kWh». Origen: captura de Noor y LuxCloud.
3. **Gráficas con diez variables y cinco ejes superpuestos**, o curvas suavizadas sobre valores diarios que inventan puntos intermedios. Origen: captura de Noor.
4. **Alarmas que solo dicen un código en inglés**, todas del mismo color y repetidas en lista. Origen: captura de LuxCloud y Noor.
5. **Ajustes que cambian el inversor junto al monitoreo** (modos, SOC, corrientes, «Quick Charge», arranque de generador). En la demo no existe ninguno. Origen: captura; regla de solo lectura del proyecto.
6. **Métricas de vitrina en portada** (CO2 evitado, «independencia de la red», créditos y medallas). Origen: captura; queja de usuarios de Enphase sobre «Energy Independence» (búsqueda).
7. **Depender de una sola nube ajena.** El acuerdo de WeCo permite cortar el servicio; Deye Cloud tuvo una caída de unas tres horas ([MyBroadband](https://mybroadband.co.za/news/energy/654438-top-chinese-inverter-brand-in-south-africa-hit-by-network-outage.html), búsqueda). Origen: captura y búsqueda.
8. **Datos atrasados presentados como «en vivo».** Quejas de 3 a 5 minutos de retraso y de «Offline» estando conectado en Deye Cloud (búsqueda).
9. **Cliente atrapado cuando cambia el instalador o el dueño de la casa**, sin forma de recuperar el acceso. Origen: quejas sobre SolarEdge (búsqueda).
10. **Adivinar qué electrodoméstico consume.** La queja recurrente de Sense es una bolsa «Otros» que crece (búsqueda, [foro](https://community.sense.com/t/other-category-grows-to-nearly-50-after-2-years/8533)).
11. **Unidades y signos sin explicar** («kW» para energía acumulada, «mA» donde parece otra cosa, potencia negativa del inversor). Origen: captura.
12. **Juzgar la salud con una lectura engañosa**: batería llena sin exportación recorta los paneles y parece una falla. Origen: análisis de la fórmula del documento interno (sección 5).

---

## 1. LuxCloud y Noor: cómo gestionan la información

### Métricas y agrupación

| Nivel | LuxCloud | Noor (WeCo) |
| --- | --- | --- |
| Lista de plantas | Foto, Normal/Offline, generación hoy y total; búsqueda por nombre o serie; filtro Todas/Aviso/Normal | Foto de la instalación, energía hoy/total, potencia FV y de carga, fecha de instalación |
| Planta, ahora | Red, solar, consumo, batería (W, %, cargando/descargando) | Modo, con o sin red, clima, FV, red, carga, batería |
| Planta, energía | Producción, consumo, carga, descarga, importación, exportación | Lo mismo, más ahorro, CO2 e independencia de la red |
| Inversor | Modelo, serie, firmware, datalogger y protocolo, rendimiento hoy/total, respaldo (EPS) L1/L2 | Versiones de cada procesador, potencia, corriente y voltaje por fase (carga, red, inversor), frecuencia, temperatura |
| Batería | V, A, ciclos, SOH, SOC, Ah restantes/capacidad, celda máx./mín. (V y °C, con número de celda) | Módulos, ciclos, V, A, kW, estado, tiempo cargando/descargando/en espera, corrientes y voltajes que pide el BMS, protocolo |

En las capturas no aparecen voltaje ni corriente por string o MPPT en ninguna de las dos.

### Gráficas y periodos

- LuxCloud: potencia del día (batería, red, consumo, SOC, acoplado AC; en la leyenda visible de la versión nueva no está solar) con detalle al tocar; energía en barras por Mes, Año y Total; filtro de series; pantalla completa. La vista antigua añade dona de destino de la producción.
- Noor: interruptor Potencia/Energía; Hoy, Semana, Mes, Año, Total; diagrama de Sankey («Statistics») o curvas («Charts») con «Select Param»; donas de origen del consumo y destino solar.

### Reportes

Solo hay un botón de descarga en Noor. No se ve ningún informe para el cliente, ni historial de visitas, ni reporte de mantenimiento. LuxCloud ofrece suscripción por correo.

### Ajustes remotos (Noor; en LuxCloud hay «Config» y botones de acción)

- Modos: automático, recorte de picos, prioridad de batería, horario.
- Batería: tipo, profundidad de descarga con red y sin red, potencia máxima de carga, SOC de parada de carga, de arranque de descarga y de carga forzada.
- Comunicación: protocolo CAN de la batería, corriente máxima solicitada. Fecha y hora. «Expert Setting» aparte.
- Tarifas: precio medio de compra y de venta.

Para nosotros: ninguno en la demo. Tarifa sí, porque es un dato nuestro y no escribe en el equipo.

### Roles

- LuxCloud: instalador (código propio y enlace de registro por rol) y usuario final; centro de servicio con vincular usuario, datos de instalación, registro y garantías.
- Noor: cuenta de instalador con Plantas y Miembros; permiso de monitoreo remoto que el usuario puede apagar; 2FA; acceso RMA y garantía.

### Estados y alarmas

- Planta o equipo: Normal, Notice, Offline, Online, Standby, On Grid.
- Eventos vistos: «No AC Connection», «AC Voltage out of range», «Grid Abnormal». **Los vistos son todos de la red pública, no fallas del equipo.** En República Dominicana esto va a ser lo habitual: un apagón no debe bajar la salud ni asustar.
- Traducción propuesta:

| Original | En la app (cliente) | Acción |
| --- | --- | --- |
| No AC Connection | «Se fue la luz de la calle. Estás con respaldo.» (sin batería: «Los paneles esperan a que vuelva la luz.») | Ninguna |
| AC Voltage out of range / Grid Abnormal | «El voltaje de la calle está fuera de rango.» | Avisar solo si se repite; el técnico ve el valor |

### Qué falta o confunde

- Sin gravedad, explicación ni qué hacer; sin reconocer ni comentar una alarma.
- Sin vencimientos de garantía por equipo (solo un enlace al portal).
- Sin producción esperada: no se puede saber si 30 kWh es bueno o malo.
- Fechas incoherentes en la vista Semana de Noor (fecha seleccionada de principios de mes, gráfica de la última semana; los totales parecen los de un día).
- Dos inversores en una planta: el detalle da la mitad de la producción que la portada, sin decir que es «solo este equipo».
- Inglés, siglas sin explicar (EPS, DOD, DSP) y dos estilos distintos dentro de LuxCloud.

### Aviso sobre la garantía WeCo

El acuerdo de servicio visible en Noor indica que la **garantía extendida exige mantener el sistema conectado a internet** (queda exento solo si WeCo corta su nube). Antes de desconectar un datalogger WeCo para poner Electsun Link, leer el acuerdo completo y confirmar las condiciones. Este acuerdo también dice que el acceso local por Bluetooth o software de PC sigue disponible sin la nube.

## 2. Apps comerciales

| App | Hace bien | Quejas o límites | Fuente |
| --- | --- | --- | --- |
| Tesla | Flujo con color por origen; historial de «veces que la batería te respaldó»; avisos de apagón y batería baja; modo automático ante tormenta | Datos congelados o en cero, pantallas de energía y portada que no coinciden, notificaciones de apagón que no llegan (foros) | Búsqueda: [soporte Tesla](https://www.tesla.com/support/energy/powerwall/mobile-app) (la página rechaza lectura automática) |
| Enphase | Estado y salud del sistema, producción por panel, reportes día/semana/mes/año, contacto con instalador o soporte | Rediseño con texto pequeño y menos función en tableta; «independencia energética» vista como venta | [Página](https://enphase.com/homeowners/app) (leída); quejas por búsqueda ([Trustpilot](https://www.trustpilot.com/review/enphase.com)) |
| SolarEdge | El instalador decide el nivel del cliente: tablero, tablero más distribución, o completo | Pérdida de conexión al cambiar internet, sin aviso de problemas, soporte inalcanzable, cuentas atascadas | Búsqueda: [cuentas](https://solaredge.com/us/support/system-owner/create-a-monitoring-platform-account), [BBB](https://www.bbb.org/us/ca/milpitas/profile/solar-energy-equipment/solaredge-technologies-inc-1216-1532097/complaints) |
| FusionSolar | Cuentas de empresa y de propietario separadas | Portada que no es en vivo, datos poco fiables, problemas de acceso (poca evidencia) | Búsqueda: [App Store](https://apps.apple.com/gb/app/fusionsolar/id1529080383) |
| Sunsynk / Deye Cloud | Flujo parecido a la pantalla del inversor | Retraso de minutos, «Offline» falso, sin registro local, notificaciones que no llegan, anuncios | Búsqueda: [Play](https://play.google.com/store/apps/details?id=com.deyesolar) |
| Victron VRM | La mejor separación: roles usuario, técnico, admin; alarmas configurables con histéresis; límite de notificaciones; vista de flota; notas y fotos por instalación | Muy densa para un cliente (juicio mío por el índice del manual) | [Manual](https://www.victronenergy.com/media/pg/VRM_Portal_manual/en/alarms-and-monitoring.html) (índice leído) |
| Emporia | Alertas que el usuario define, guardadas 30 días | Avisos que a veces no llegan (un caso en su foro) | Búsqueda: [ayuda](https://help.emporiaenergy.com/en/articles/13226588-notifications-and-alerts) |
| Sense | Consumo total y solar en vivo | Detección de equipos decepcionante, «Otros» enorme | Búsqueda: [foro](https://community.sense.com/t/did-sense-give-up/16362) |
| SolarAssistant | Local, funciona sin internet; tablero con métricas y fallas activas | No es abierto (licencia de pago); permite cambiar ajustes a distancia | [Ayuda](https://solar-assistant.io/help/dashboard/overview) (leída); [sitio](https://solar-assistant.io) (búsqueda) |

### Patrones para nuestra app

**Vista principal del cliente,** en este orden:

1. Frase de estado y hora del último dato.
2. Casa 3D con flujo.
3. Hoy: producido, consumido, y de dónde vino el consumo.
4. Batería: porcentaje; «quedan aprox. N h» solo si hay capacidad y consumo leídos, rotulado como estimación.
5. Lo pendiente: alerta activa, próxima visita, último reporte.

**Flujo de energía:** máximo 4 o 5 nodos; la línea sin flujo se atenúa; un equipo sin lectura muestra «—», no 0; signo convertido a palabras («exportando», «cargando»).

**Alertas en lenguaje claro:** qué pasa, desde cuándo, si tiene que hacer algo, botón de WhatsApp. Tres niveles (informativo, revisar, urgente). Los eventos repetidos se agrupan («La luz se fue 4 veces hoy»). Lo de la red pública es informativo.

**Cliente frente a instalador:** el cliente ve estado, energía, equipos, garantías, reportes y sus documentos. El técnico ve además registros, fases, celdas, firmware, eventos crudos y código original. Los precios no los ve el técnico. El acceso del cliente pertenece a la planta y lo puede reasignar Electsun.

## 3. Proyectos abiertos

«Último commit» es el de la rama por defecto, vía API de GitHub. ⚠ = se estudia, no se incorpora.

### Energía y monitoreo

| Proyecto | Licencia | Último commit | Aprovechar | Evitar |
| --- | --- | --- | --- | --- |
| [evcc](https://github.com/evcc-io/evcc) | MIT (las partes para patrocinadores quedan fuera) | 2026-12-25 | Plantillas de dispositivo declarativas, interfaz sobria, API REST y MQTT | Su foco es carga de vehículos; control activo |
| [OpenEMS](https://github.com/OpenEMS/openems) | Edge y Backend EPL-2.0; ⚠ UI AGPL-3.0 | 2026-12-25 | Modelo Edge/Backend y canales abstractos por tipo de equipo | Java industrial, demasiado grande; no tomar la UI |
| [Home Assistant](https://github.com/home-assistant/core) ([frontend](https://github.com/home-assistant/frontend)) | Apache-2.0 | 2026-12-26 / 25 | Modelo consumo / producción / almacenamiento, comparar periodos, Sankey, autosuficiencia | Configurar sensor por sensor |
| [power-flow-card-plus](https://github.com/flixlix/power-flow-card-plus) (código en [flixlix-cards](https://github.com/flixlix/flixlix-cards)) | MIT | 2026-12-18 | Geometría y velocidad del flujo, tolerancia para valores mínimos, red caída | Sus decenas de opciones; es web, no React Native |
| [sunsynk-power-flow-card](https://github.com/slipx06/sunsynk-power-flow-card) | MIT | 2026-10-31 | Híbrido completo: respaldo, cargas esenciales, tiempo restante, estados por marca (incluye Lux) | Densidad visual |
| [EMHASS](https://github.com/davidusb-geek/emhass) | MIT | 2026-12-22 | Predicción de producción y consumo, para más adelante | Optimización y automatización: fuera de la demo |
| [MyEMS](https://github.com/MyEMS/myems) | MIT (edición comunidad) | 2026-12-23 | Reglas de alarma y reportes por periodo | Orientado a ISO 50001 industrial |
| [emoncms](https://github.com/emoncms/emoncms) / [emonhub](https://github.com/openenergymonitor/emonhub) | ⚠ AGPL-3.0 / sin licencia detectada (no copiar) | 2026-12-23 / 21 | Series de intervalo fijo con huecos explícitos (según conocimiento previo, no revisado en el código) | Todo el código |
| [ThingsBoard](https://github.com/thingsboard/thingsboard) | ⚠ **Business Source License 1.1** desde 4.4.0 (gratis en uso comercial solo hasta 100 dispositivos, un servidor, con clave y marca visible) | 2026-12-23 | Gemelo de dispositivo, reglas y ciclo de vida de alarmas | Adoptarlo como base |
| SolarAssistant | ⚠ Propietario | — | Referencia de tablero local | — |

### Mantenimiento y activos

| Proyecto | Licencia | Último commit | Aprovechar | Evitar |
| --- | --- | --- | --- | --- |
| [Atlas CMMS](https://github.com/Grashjs/cmms) | ⚠ AGPL-3.0 | 2026-12-21 | Modelo: activo, ubicación, orden de trabajo e historial, solicitud, preventivo, tarea y checklist, pieza, costo | Costos y tiempos visibles al técnico; pensado para planta fija |
| [openMAINT](https://sourceforge.net/projects/openmaint/) | ⚠ AGPL según SourceForge | publicación 2026-10-14 (sin repo en GitHub) | Flujo preventivo / programado / correctivo | Pesado; documentación floja según reseñas |
| [GLPI](https://github.com/glpi-project/glpi) | ⚠ GPL-3.0 | 2026-12-23 | Separar datos económicos y de garantía del activo (Infocom), contratos, plantillas de ticket | Es mesa de ayuda de TI |
| [Snipe-IT](https://github.com/grokability/snipe-it) | ⚠ AGPL-3.0 | 2026-12-25 | Ciclo del activo, garantía y auditoría | Inventario de TI, no sistemas instalados |
| [Shelf](https://github.com/Shelf-nu/shelf.nu) | ⚠ AGPL-3.0; la app móvil es PolyForm Internal Use | 2026-12-23 | QR por activo, recordatorios de garantía | No mirar la app móvil para copiar |

### Formularios por pasos

| Proyecto | Licencia | Último commit | Aprovechar | Evitar |
| --- | --- | --- | --- | --- |
| [SurveyJS](https://github.com/surveyjs/survey-library) | Librería MIT; ⚠ Creator, PDF y Dashboard comerciales | 2026-12-25 | Esquema de páginas y condiciones | El editor visual es de pago; renderer web |
| [JSON Forms](https://github.com/eclipsesource/jsonforms) | MIT | 2026-12-22 | Separar datos (JSON Schema) de presentación y reglas | Sin renderer React Native oficial (conocimiento previo) |
| [react-jsonschema-form](https://github.com/rjsf-team/react-jsonschema-form) | Apache-2.0 | 2026-12-18 | — | Solo web |
| [Formily](https://github.com/alibaba/formily) | MIT | **2025-06-21** | — | Parado hace 18 meses |
| [ODK Collect](https://github.com/getodk/collect) / [Central](https://github.com/getodk/central) | Apache-2.0 | 2026-12-18 / 11 | Borradores sin conexión, envío en cola, `relevant` y `constraint`, versión de formulario | Depender de su servidor y su app Android |
| [KoboToolbox](https://github.com/kobotoolbox/kpi) | ⚠ AGPL-3.0 | 2026-12-24 | Flujo de revisión de envíos | Encuestas, no órdenes de trabajo |

**Decisión:** renderer propio en React Native para 7 tipos de campo, con [react-hook-form](https://github.com/react-hook-form/react-hook-form) y [zod](https://github.com/colinhacks/zod) (MIT). La plantilla es nuestra (sección 6). No compensa adaptar una librería web.

### Portal de cliente

No encontré un portal de cliente solar abierto que valga como base. [Odoo](https://github.com/odoo/odoo) (LGPL-3.0), [ERPNext](https://github.com/frappe/erpnext) (⚠ GPL-3.0) y [OCA field-service](https://github.com/OCA/field-service) (⚠ AGPL-3.0) traen portal y órdenes de campo, pero arrastran un ERP entero y el documento interno descarta esa integración. Se hace propio.

### Cálculo solar (útil para salud y emulador)

[pvlib](https://github.com/pvlib/pvlib-python) BSD-3, [RdTools](https://github.com/NREL/rdtools) MIT (degradación y suciedad), [PVAnalytics](https://github.com/pvlib/pvanalytics) MIT (calidad de datos).

## 4. Modelo de datos

### Entidades

| Entidad | Campos clave |
| --- | --- |
| Cliente | nombre, teléfono, usuarios con acceso |
| Planta | cliente, nombre, zona, coordenadas aproximadas, zona horaria, tipo (híbrido, inyección, aislado), fecha de instalación, orientación e inclinación, kWp, producción esperada por mes (kWh, con su origen), tarifa, política de exportación |
| Ítem de catálogo | categoría, fabricante, modelo, specs |
| Equipo instalado | planta, ítem, copia de specs al instalar, serie (opcional), fecha, posición, estado, reemplaza a |
| Batería (extra) | capacidad nominal y utilizable, módulos; SOH y ciclos vienen de lecturas |
| String | inversor, MPPT, módulo, cantidad en serie, azimut, inclinación |
| Garantía | equipo, clase (producto, rendimiento, mano de obra, extendida), inicio, fin, ciclos o energía límite, **condiciones** (p. ej. conexión a internet), documento |
| Contrato | planta, tipo, vigencia, qué cubre, visitas por año |
| Dispositivo de monitoreo | planta, tipo, perfil y versión, última comunicación, forma de vinculación |
| Lectura | dispositivo, métrica, valor, unidad, hora, calidad (`ok`, `ausente`, `dudosa`) |
| Alarma | equipo, código original, clase (red, equipo, batería, comunicación), gravedad, inicio, fin, texto para cliente |
| Solicitud de servicio | planta, tipo (problema, revisión, mantenimiento, expansión), estado, canal |
| Visita | planta, tipo (puesta en marcha, preventiva, correctiva), técnico, fechas, estado (programada, en curso, por validar, cerrada), plantilla y versión |
| Plantilla de inspección | id, versión, pasos; una versión publicada no se edita |
| Respuesta | visita, paso, campo, instancia (string o batería), valor o «no medido» + motivo, origen (manual, inversor) |
| Evidencia | visita, campo, tipo (antes, después, daño, pantalla), rótulo, hora del dispositivo y del servidor, SHA-256 |
| Hallazgo | visita o alarma, tipo, gravedad, texto técnico, texto para cliente, evidencias, estado |
| Cotización | planta, hallazgos, líneas, total, moneda, vigencia, estado, cubierto por contrato |
| Factura | cotización o contrato, número, total, estado, PDF (solo mostrar; no se emite aquí) |

### Frente al documento interno

**Añadir para la demo:**

- Dispositivo de monitoreo, lectura y alarma. El documento deja telemetría y portal de cliente fuera del MVP (secciones 18 y 19); el plan los pone en el centro.
- Garantía como entidad (el documento solo guarda un vencimiento por equipo), Contrato, Solicitud de servicio y Factura visible.
- Plantilla versionada: el documento fija los pasos en texto y deja las plantillas para la fase 2.
- Texto para cliente separado del técnico en hallazgos y alarmas.
- Batería en la visita: la sección 9 no la inspecciona y es lo más caro de un híbrido.
- Voltaje de red por fase (L1-L2, L1-N, L2-N) en vez de un «voltaje general».

**Quitar o posponer:** mapa con polígonos y PostGIS, fases de obra, extracción de datasheets con IA, pizarras, ubicación de técnicos, frecuencia adaptativa, enlace público e informe PDF inmutable (basta la vista de reporte), versionado de ítems (basta la copia de specs), ROI al cliente.

**Corregir antes de implementar la salud (sección 10):**

- El balance compara con la corriente mayor del inversor. Dos strings con distinta orientación o distinto número de paneles dan una «falla» falsa. Comparar solo strings equivalentes.
- El puntaje de pico castiga el recorte por batería llena y sin exportación, el límite de exportación, el día sin sol a mediodía y el apagón en inyección. En esos casos: «no concluyente».
- El ROI (`producción × (1 − salud/100) × tarifa`) supone que la salud es energía perdida; no lo es. No mostrarlo al cliente en la demo.
- «Emergencia» por debajo de 75 es alarmista para el cliente: usar «Revisar pronto».
- Los cuatro casos de prueba de 10.2 sí son coherentes con la fórmula; conservarlos.

## 5. Índice de salud

### Propuesta

No un número solo: cuatro **componentes visibles**, y el total como resumen.

| Componente | Peso | Cómo | Sin datos |
| --- | --- | --- | --- |
| Producción | 40 | Real / esperada en los últimos 30 días. 90 % o más = 100; 50 % o menos = 0; lineal entre medias | Menos de 20 días válidos: no se calcula |
| Equipos y alarmas | 25 | Sin fallas activas = 100; aviso = 60; falla = 0. Los eventos de la red pública no cuentan | Sin monitoreo o sin comunicación > 24 h: no se calcula |
| Batería | 15 | SOH que informa el BMS: ≥90 → 100; 80 → 70; ≤70 → 40; más alertas de temperatura o celdas | Sin SOH: no se calcula. Sin batería: no existe el componente |
| Mantenimiento | 20 | Al día = 100; vencido hasta 30 días = 70; más = 40 | Nunca visitado: no se calcula |

- `salud = Σ(peso × puntaje) / Σ(pesos con dato)`.
- Se muestra «con 3 de 4 datos». Si el peso con dato es menor del 60 % de los que aplican, **no hay número**: «Sin datos suficientes».
- Topes: falla activa o hallazgo grave abierto limitan a 74, aunque el promedio salga alto.
- Estados: 90+ «Bien», 75 a 89 «Atención», menos de 75 «Revisar pronto».
- La salud de visita del documento interno (corriente y pico) se guarda aparte y se muestra con su fecha. No se mezcla con el índice en vivo en la demo.
- Umbrales y pesos son valores de demo, configurables. No salen de ninguna norma.

### Producción esperada

- Orden de preferencia: la de la propuesta original (por mes); si no, modelo con irradiancia del periodo y pvlib; si no, el mismo mes del año anterior; si no hay nada, no se compara.
- [NASA POWER](https://power.larc.nasa.gov/) declara CC BY 4.0 y no pide clave. [Open-Meteo](https://open-meteo.com/en/terms) gratis es **solo para uso no comercial**. PVGIS está caído hasta el 4 de enero; calcular y guardar los 12 meses, no depender en vivo.
- El *performance ratio* (energía / kWp ÷ irradiancia en el plano / 1 kW/m²) es para el técnico. La versión corregida por clima es de [NREL](https://www.nrel.gov/docs/fy13osti/57991.pdf). Con irradiancia de satélite y sin sensor, es orientativo.
- Excluir de la comparación: batería llena sin exportar, límite de exportación, apagón (inyección), equipo sin comunicar.

### Qué no afirmar

- «Tu sistema es seguro»: la seguridad eléctrica sale de una visita con instrumentos.
- «Tienes un panel dañado o sucio»: los datos del inversor solo permiten sugerir revisión.
- «La batería te durará N años», ni que el SOH es una medición: es una estimación del BMS, que se desvía sin ciclos completos ([Fronius](https://fronius.com/~/downloads/Solar%20Energy/Whitepaper/SE_WP_Charging_Behaviour_LFP_Batteries_EN.pdf), búsqueda).
- Ahorro en dinero sin tarifa configurada; y siempre como estimación.
- Que la garantía cubre algo: se muestra la fecha y las condiciones, decide el fabricante.

## 6. Inspección por pasos en móvil

### Patrones

- **Borrador local en cada cambio** (SQLite + archivos de foto); envío en cola con estado visible: en el teléfono, subiendo, enviado, falló.
- **Un paso por pantalla**, con barra de progreso y salto libre entre pasos; el bloqueo ocurre al enviar, no al avanzar.
- **Condiciones declarativas:** aquí `aplicaA` por paso; más adelante condición por campo (`relevant` en ODK, `rule` en JSON Forms).
- **Dos clases de rango:** límite de captura (evita errores de dedo, no deja guardar) y rango aceptable (guarda y crea hallazgo).
- **«No medido» con motivo** en cualquier lectura. Vacío no es «No» ni cero.
- **Fotos:** cámara dentro del formulario, miniatura y repetir; antes y después obligatorias; comprimir en el teléfono; hora y hash en el servidor; sin ubicación en la imagen.
- **Lectura del inversor precargada** con hora y origen; el técnico la confirma o anota la diferencia con la pantalla.
- **Resumen antes de enviar:** faltantes (con salto al campo), valores fuera de rango, hallazgos sugeridos, fotos y salud calculada. Al cerrar, todo queda de solo lectura; correcciones como adenda.
- Controles de 44 px o más, teclado numérico, unidad visible.

### Base normativa

- **IEC 62446-1** (documentación y puesta en marcha). Categoría 1: continuidad de tierra, polaridad, cajas de combinación, Voc e intensidad por string, pruebas funcionales, aislamiento; categoría 2 añade curvas I-V y termografía (resúmenes de terceros, p. ej. [Fluke](https://www.pv-magazine.com/wp-content/uploads/2024/04/Fluke_FINAL_May-2024.pdf), búsqueda). El umbral de aislamiento usado abajo (1 MΩ para Voc mayor de 120 V) es de memoria: **verificar en la norma**.
- **IEC 62446-2:2020** (mantenimiento). Índice leído en la [muestra pública](https://cdn.standards.iteh.ai/samples/22747/710e532f163e48aab5e8f0bb1b91a0e1/IEC-62446-2-2020.pdf): intervalos y disparadores, inspección visual, inversor, seccionadores, módulos, conectores, cableado, estructura, conductos, conexiones, sombras, strings, vegetación, limpieza y correctivo. El texto es de pago.
- **NREL, O&M de FV y almacenamiento, 3.ª ed.** ([NREL/TP-7A40-73822](https://www.nrel.gov/docs/fy19osti/73822.pdf), 2018). No pude descargarlo; hay que leer sus tareas antes de cerrar la plantilla real.
- **Fabricante:** el [manual Deye SG01LP1](https://au.deyeinverter.com/deyeinverter/2024/06/11/instructions_sun-7.6-8k-sg01lp1-au_240611.pdf) pide, al menos dos veces al año, limpiar ventiladores y conductos, comprobar que no haya códigos de falla y que la comunicación con la batería de litio sea correcta. Falta revisar los manuales Luxpower y WeCo.

### Plantilla de demo

Híbrido: 12 pasos. Inyección: 10 (sin batería ni respaldo). Aislado: 11 (sin red).

Reglas para leer el JSON:

- `si_no`: las preguntas están redactadas para que «Sí» sea lo correcto. «No» ejecuta `siFalla`; sin `siFalla`, es solo registro.
- `opcion`: la primera de `opciones` es la correcta; otra ejecuta `siFalla`.
- `numero` y `medicion_inversor`: con `siFalla`, `min`/`max` es el rango aceptable; sin `siFalla`, es el límite de captura.
- `hallazgo` crea un borrador que pide foto; `foto` y `nota` las exigen en ese campo.
- `opciones` y `repetirPor` (`string` o `bateria`) son dos claves añadidas al formato pedido: sin ellas no se expresan las opciones ni las lecturas por unidad.
- Los rangos son de demo (red 120/240 V, 60 Hz, batería LFP de 48 V). Confirmar con los jefes y los fabricantes.

```json
{
  "id": "preventivo-residencial",
  "version": 1,
  "titulo": "Mantenimiento preventivo residencial (demo)",
  "pasos": [
    {
      "id": "llegada",
      "titulo": "Llegada",
      "ayuda": "Si no es seguro, no subas.",
      "aplicaA": ["hibrido", "inyeccion", "aislado"],
      "campos": [
        {"id": "sitio_seguro", "etiqueta": "Es seguro trabajar", "tipo": "si_no", "obligatorio": true, "siFalla": "nota"},
        {"id": "cielo", "etiqueta": "Cielo", "tipo": "opcion", "opciones": ["Despejado", "Parcial", "Nublado"], "obligatorio": true},
        {"id": "irradiancia", "etiqueta": "Irradiancia", "tipo": "numero", "unidad": "W/m²", "min": 0, "max": 1400, "obligatorio": false},
        {"id": "reporte_cliente", "etiqueta": "Qué reporta el cliente", "tipo": "texto", "obligatorio": false}
      ]
    },
    {
      "id": "fotos_antes",
      "titulo": "Fotos antes",
      "ayuda": "Antes de tocar nada.",
      "aplicaA": ["hibrido", "inyeccion", "aislado"],
      "campos": [
        {"id": "antes_paneles", "etiqueta": "Paneles", "tipo": "foto", "obligatorio": true},
        {"id": "antes_inversor", "etiqueta": "Inversor", "tipo": "foto", "obligatorio": true},
        {"id": "antes_tablero", "etiqueta": "Protecciones", "tipo": "foto", "obligatorio": true}
      ]
    },
    {
      "id": "inversor_lectura",
      "titulo": "Lectura del inversor",
      "ayuda": "Compara con la pantalla.",
      "aplicaA": ["hibrido", "inyeccion", "aislado"],
      "campos": [
        {"id": "foto_pantalla", "etiqueta": "Pantalla", "tipo": "foto", "obligatorio": true},
        {"id": "potencia_fv", "etiqueta": "Potencia solar", "tipo": "medicion_inversor", "unidad": "kW", "min": 0, "max": 100, "obligatorio": true},
        {"id": "energia_hoy", "etiqueta": "Energía hoy", "tipo": "medicion_inversor", "unidad": "kWh", "min": 0, "max": 1000, "obligatorio": true},
        {"id": "energia_total", "etiqueta": "Energía total", "tipo": "medicion_inversor", "unidad": "kWh", "min": 0, "max": 10000000, "obligatorio": false},
        {"id": "pico_potencia", "etiqueta": "Pico registrado", "tipo": "medicion_inversor", "unidad": "kW", "min": 0, "max": 100, "obligatorio": false},
        {"id": "sin_fallas", "etiqueta": "Sin fallas activas", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "codigos", "etiqueta": "Códigos de falla", "tipo": "texto", "obligatorio": false},
        {"id": "hora_correcta", "etiqueta": "Fecha y hora correctas", "tipo": "si_no", "obligatorio": true, "siFalla": "nota"}
      ]
    },
    {
      "id": "paneles",
      "titulo": "Paneles y estructura",
      "ayuda": "Revisa suciedad, sombras y fijaciones.",
      "aplicaA": ["hibrido", "inyeccion", "aislado"],
      "campos": [
        {"id": "suciedad", "etiqueta": "Suciedad", "tipo": "opcion", "opciones": ["Limpio", "Polvo", "Excremento de aves", "Polvo químico"], "obligatorio": true, "siFalla": "foto"},
        {"id": "sombras", "etiqueta": "Sombras", "tipo": "opcion", "opciones": ["Sin sombras", "Vegetación", "Estructura"], "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "sin_danos", "etiqueta": "Paneles sin daños", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "estructura_firme", "etiqueta": "Estructura firme y sin óxido", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "techo_sellado", "etiqueta": "Techo sin filtraciones", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "cables_ok", "etiqueta": "Cables y conectores bien", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"}
      ]
    },
    {
      "id": "strings",
      "titulo": "Strings",
      "ayuda": "Mide con pinza DC. Solo personal calificado.",
      "aplicaA": ["hibrido", "inyeccion", "aislado"],
      "campos": [
        {"id": "string_corriente", "etiqueta": "Corriente", "tipo": "numero", "unidad": "A", "min": 0, "max": 30, "obligatorio": true, "repetirPor": "string"},
        {"id": "string_voltaje", "etiqueta": "Voltaje en operación", "tipo": "numero", "unidad": "V", "min": 0, "max": 1000, "obligatorio": false, "repetirPor": "string"},
        {"id": "string_voc", "etiqueta": "Voc", "tipo": "numero", "unidad": "V", "min": 0, "max": 1000, "obligatorio": false, "repetirPor": "string"},
        {"id": "string_aislamiento", "etiqueta": "Aislamiento", "tipo": "numero", "unidad": "MΩ", "min": 1, "obligatorio": false, "siFalla": "hallazgo", "repetirPor": "string"}
      ]
    },
    {
      "id": "protecciones",
      "titulo": "Protecciones y tierra",
      "ayuda": "Desconecta según el procedimiento del fabricante.",
      "aplicaA": ["hibrido", "inyeccion", "aislado"],
      "campos": [
        {"id": "breakers_ok", "etiqueta": "Breakers y fusibles bien", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "sobretension_ok", "etiqueta": "Protector de sobretensión bien", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "tierra_ok", "etiqueta": "Tierra conectada", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "sin_puntos_calientes", "etiqueta": "Sin calentamiento ni marcas", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "terminales_ok", "etiqueta": "Terminales ajustados", "tipo": "si_no", "obligatorio": true, "siFalla": "nota"},
        {"id": "rotulado_ok", "etiqueta": "Rótulos legibles", "tipo": "si_no", "obligatorio": false, "siFalla": "nota"}
      ]
    },
    {
      "id": "inversor_estado",
      "titulo": "Inversor",
      "ayuda": "Limpia ventiladores y conductos.",
      "aplicaA": ["hibrido", "inyeccion", "aislado"],
      "campos": [
        {"id": "ventilacion_libre", "etiqueta": "Ventilación libre y limpia", "tipo": "si_no", "obligatorio": true, "siFalla": "foto"},
        {"id": "sin_ruido_olor", "etiqueta": "Sin ruidos ni olores raros", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "temp_inversor", "etiqueta": "Temperatura", "tipo": "medicion_inversor", "unidad": "°C", "min": 0, "max": 70, "obligatorio": false, "siFalla": "hallazgo"},
        {"id": "monitoreo_en_linea", "etiqueta": "Monitoreo en línea", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"}
      ]
    },
    {
      "id": "red",
      "titulo": "Red",
      "ayuda": "Sin luz de la calle, marca «No medido».",
      "aplicaA": ["hibrido", "inyeccion"],
      "campos": [
        {"id": "v_l1_l2", "etiqueta": "Voltaje L1-L2", "tipo": "numero", "unidad": "V", "min": 208, "max": 252, "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "v_l1_n", "etiqueta": "Voltaje L1-N", "tipo": "numero", "unidad": "V", "min": 108, "max": 132, "obligatorio": true, "siFalla": "nota"},
        {"id": "v_l2_n", "etiqueta": "Voltaje L2-N", "tipo": "numero", "unidad": "V", "min": 108, "max": 132, "obligatorio": true, "siFalla": "nota"},
        {"id": "frecuencia", "etiqueta": "Frecuencia", "tipo": "medicion_inversor", "unidad": "Hz", "min": 59.5, "max": 60.5, "obligatorio": true, "siFalla": "nota"},
        {"id": "antiisla_ok", "etiqueta": "Al abrir la red, deja de exportar", "tipo": "si_no", "obligatorio": false, "siFalla": "hallazgo"}
      ]
    },
    {
      "id": "bateria",
      "titulo": "Batería",
      "ayuda": "Una ficha por batería.",
      "aplicaA": ["hibrido", "aislado"],
      "campos": [
        {"id": "foto_bateria", "etiqueta": "Batería", "tipo": "foto", "obligatorio": true, "repetirPor": "bateria"},
        {"id": "soc", "etiqueta": "Carga (SOC)", "tipo": "medicion_inversor", "unidad": "%", "min": 0, "max": 100, "obligatorio": true, "repetirPor": "bateria"},
        {"id": "soh", "etiqueta": "Salud según BMS (SOH)", "tipo": "medicion_inversor", "unidad": "%", "min": 80, "max": 100, "obligatorio": false, "siFalla": "hallazgo", "repetirPor": "bateria"},
        {"id": "ciclos", "etiqueta": "Ciclos", "tipo": "medicion_inversor", "min": 0, "max": 20000, "obligatorio": false, "repetirPor": "bateria"},
        {"id": "temp_max_celda", "etiqueta": "Temperatura máxima", "tipo": "medicion_inversor", "unidad": "°C", "min": 10, "max": 45, "obligatorio": false, "siFalla": "hallazgo", "repetirPor": "bateria"},
        {"id": "diferencia_celdas", "etiqueta": "Diferencia entre celdas", "tipo": "medicion_inversor", "unidad": "mV", "min": 0, "max": 50, "obligatorio": false, "siFalla": "nota", "repetirPor": "bateria"},
        {"id": "bms_comunica", "etiqueta": "El inversor lee la batería", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "bornes_ok", "etiqueta": "Bornes limpios y firmes", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "sin_deformacion", "etiqueta": "Sin golpes, hinchazón ni fugas", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"},
        {"id": "ambiente_ok", "etiqueta": "Lugar seco y ventilado", "tipo": "si_no", "obligatorio": true, "siFalla": "foto"}
      ]
    },
    {
      "id": "respaldo",
      "titulo": "Respaldo",
      "ayuda": "Pide permiso antes de cortar la red. En aislado, solo medir.",
      "aplicaA": ["hibrido", "aislado"],
      "campos": [
        {"id": "prueba_hecha", "etiqueta": "Prueba autorizada y hecha", "tipo": "si_no", "obligatorio": true, "siFalla": "nota"},
        {"id": "respaldo_ok", "etiqueta": "Las cargas siguieron encendidas", "tipo": "si_no", "obligatorio": false, "siFalla": "hallazgo"},
        {"id": "v_respaldo", "etiqueta": "Voltaje de salida L1-L2", "tipo": "numero", "unidad": "V", "min": 220, "max": 250, "obligatorio": false, "siFalla": "hallazgo"},
        {"id": "cargas", "etiqueta": "Cargas en respaldo", "tipo": "texto", "obligatorio": false}
      ]
    },
    {
      "id": "trabajo",
      "titulo": "Trabajo y fotos después",
      "ayuda": "Deja el sistema encendido.",
      "aplicaA": ["hibrido", "inyeccion", "aislado"],
      "campos": [
        {"id": "limpieza_hecha", "etiqueta": "Limpieza de paneles", "tipo": "si_no", "obligatorio": true},
        {"id": "reapriete_hecho", "etiqueta": "Reapriete de conexiones", "tipo": "si_no", "obligatorio": true},
        {"id": "trabajo_notas", "etiqueta": "Otros trabajos", "tipo": "texto", "obligatorio": false},
        {"id": "despues_paneles", "etiqueta": "Paneles", "tipo": "foto", "obligatorio": true},
        {"id": "despues_equipos", "etiqueta": "Equipos", "tipo": "foto", "obligatorio": true},
        {"id": "queda_operando", "etiqueta": "El sistema queda funcionando", "tipo": "si_no", "obligatorio": true, "siFalla": "hallazgo"}
      ]
    },
    {
      "id": "cierre",
      "titulo": "Cierre",
      "ayuda": "Escribe para el cliente.",
      "aplicaA": ["hibrido", "inyeccion", "aislado"],
      "campos": [
        {"id": "resumen_cliente", "etiqueta": "Resumen en palabras sencillas", "tipo": "texto", "obligatorio": true},
        {"id": "recomendacion", "etiqueta": "Mejora o expansión propuesta", "tipo": "texto", "obligatorio": false},
        {"id": "proxima_visita", "etiqueta": "Próxima visita", "tipo": "opcion", "opciones": ["6 meses", "3 meses", "12 meses"], "obligatorio": true},
        {"id": "cliente_informado", "etiqueta": "Cliente informado", "tipo": "si_no", "obligatorio": true, "siFalla": "nota"}
      ]
    }
  ]
}
```

## Pendiente de verificar

- Texto de IEC 62446-1/-2 y del informe de NREL; manuales de mantenimiento Luxpower y WeCo.
- Condiciones completas de la garantía extendida de WeCo.
- Quejas de apps: confirmarlas en las tiendas si alguna va a decidir algo.
- PVGIS para República Dominicana cuando vuelva.
