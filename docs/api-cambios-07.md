# API: la ficha de un sistema en una respuesta

Una migración, que se aplica sola al arrancar: `0008_ficha_de_sistema` (`sistemas.circuito`, `equipos.instalado_por` y `reemplaza_a`, `visitas.empezada` y `enviada`, `cubos.tarde`, `cotizaciones.enviada`). **No se rellena nada hacia atrás**: lo que ya había queda ausente.

Los ejemplos son respuestas reales sobre la demostración recién sembrada (todo ficticio), recortadas: `…` marca lo quitado. Lo nuevo en las respuestas de antes es opcional en el contrato, para que la demostración de `apps/app` compile sin tocarla.

El esquema de lo nuevo está en `packages/contracts/src/ficha.ts`.

## Qué cambia

| Ruta | Quién | |
|---|---|---|
| `GET /sistemas/:id/ficha` | todos | todo lo que pinta la ficha, de una vez |
| `GET /sistemas/:id/historial?pagina&porPagina&tipos` | todos | una sola línea de tiempo, por páginas (hasta 100) |
| `GET /sistemas/:id/fotos?pagina&porPagina` | todos | las de sus visitas; el cliente, las de las publicadas |
| `GET /sistemas/:id/strings?periodo=dia\|mes&fecha` | todos | cada entrada por hora o por día, frente a las iguales |
| `PUT /sistemas/:id/circuito` | admin y técnico | calibre, conductores y protección de cada tramo |
| `GET /sistemas/:id/series?intervalo=dia` | todos | un punto por día, con `minimos` y `maximos` |

Lo ajeno, 404. Las cinco rutas nuevas están en `POR_ADOPTAR`: quien las llame desde `apps/web` las tipa con `NombreApi`, no con `NombreRuta`.

| En respuestas de antes | |
|---|---|
| `Sistema.contrato` | `visitas: {incluidas, usadas}` (nulo si no se anotó), `visitasIncluidas`, `desde` |
| `EquipoInstalado` | `instaladoPor` (también se puede anotar al crear y editar el equipo) |
| `Monitoreo` | `ultimaSenal: {dbm, ts}` de un Link callado; `llegaron` **ya no va en `GET /sistemas`**, solo en el detalle |
| `Cotizacion` | `enviada`, puesta por el servidor al enviarla |
| Ficha del monitoreo | `llegadas`, y `llegoDespues` en cada corte |

## La ficha

Claves: `ts, sistema, salud, lectura, equipos, hoy, generador, circuito, alertas, casos, proximaVisita, mantenimientoVence, monitoreo, puesta, hallazgos, cotizaciones`.

De la casa híbrida, como la ve su cliente:

```json
{ "salud": {"puntaje": 100, "…": "…"},
  "hoy": {"fecha": "2026-12-26", "pvKwh": {"valor": 15.13, "tipo": "calculado"}, "consumoKwh": {"valor": 15.16, "tipo": "calculado"}, "esperadoKwh": {"valor": 39.2, "tipo": "estimado"}},
  "sistema": {"contrato": {"nombre": "Plan Cuidado (demo)", "vence": "2027-02-28", "cubreMantenimiento": true, "visitasIncluidas": 2, "visitas": {"incluidas": 2, "usadas": 1}}, "…": "…"},
  "equipos": [
    {"tecnica": {"tipo": "inversor", "potenciaKw": 12, "mpptMinV": 120, "mpptMaxV": 500, "entradas": 3, "tensionMaxV": null, "corrientePorEntradaA": null}, "…": "…"},
    {"tecnica": {"tipo": "panel", "potenciaW": 590, "vocV": 51.4, "iscA": 14.42, "vmpV": 43.6, "impA": 13.54}, "…": "…"},
    {"tecnica": {"tipo": "bateria", "capacidadKwh": 16.08, "tensionV": 51.2, "corrienteMaxA": 165}, "…": "…"},
    {"tecnica": null, "…": "…"} ],
  "circuito": [
    {"tramo": "string", "stringId": "9dffe07b-…", "calibre": "10 AWG", "tipo": "Fotovoltaico 1000 V", "conductores": 2, "proteccionA": 20, "anotadoPor": "Rafael Demo", "fecha": "2026-02-12"}, "…" ],
  "mantenimientoVence": "2027-02-12",
  "cotizaciones": [{"numero": "COT-DEMO-0001", "motivo": "Protector de sobretensión en el tablero", "estado": "enviada", "vence": "2027-01-15", "enviada": "2026-12-16T14:00:00.000Z", "moneda": "DOP", "total": 10620, "…": "…"}],
  "casos": [], "generador": null }
```

Al técnico, las cotizaciones le llegan sin `moneda` ni `total`.

`equipos[].lecturas`, con el límite de su ficha (aquí con la historia del emulador; con dos strings en serie del mismo panel, el panel pone su propio límite de tensión):

```json
{"clave": "pv.1.tension", "etiqueta": "Tensión del string", "unidad": "V", "grupo": "String 1", "valor": {"valor": 329.7, "tipo": "medido"}, "limite": {"min": 120, "max": 500, "de": "ficha"}, "uso": 0.659}
{"clave": "pv.1.tension", "…": "…", "valor": {"valor": 329.7, "tipo": "medido"}, "limite": {"min": null, "max": 411.2, "de": "ficha"}, "uso": 0.802}
```

Lo que no se ha leído llega como `{"valor": null, "motivo": "sin_medida"}`. `generador` es nulo si el inversor no lo lee; si lo lee y no hay medida, viene con sus dos datos ausentes.

## Casos: lo que hay que atender

No hay pasos de campo. Cada caso lleva una `clave` estable para enlazarlos cuando los revise un técnico de Electsun: `averiado`, `string_sin_corriente`, `falla_equipo`, `aviso_equipo`, `sin_red`, `voltaje_calle`, `sin_comunicacion`, `bateria_caliente`, `inversor_caliente`, `bateria_baja`, `bateria_sin_lectura`, `produccion_baja`.

Un string de una nave de la demostración que deja de dar corriente (se le mandan lecturas con la entrada 1 a cero):

```json
{ "clave": "string_sin_corriente", "alertaId": null, "gravedad": "aviso", "titulo": "String 1 sin corriente", "desde": "2026-12-26T15:00:00.000Z",
  "equipoId": "a3a163cd-…", "string": {"mppt": 1, "ids": ["bfc5899c-…"], "nombre": "String 1"},
  "pruebas": [
    {"clave": "pv.1.corriente", "etiqueta": "Corriente del string 1", "unidad": "A", "valor": {"valor": 0, "tipo": "medido"}, "limite": {"min": null, "max": 14.42, "de": "ficha"}, "ts": "2026-12-26T15:55:00.000Z"},
    {"clave": "pv.1.tension", "…": "…", "valor": {"valor": 0, "tipo": "medido"}, "limite": {"min": null, "max": 617, "de": "ficha"}},
    {"clave": "pv.2.corriente", "…": "…", "valor": {"valor": 8, "tipo": "medido"}, "limite": null}, "…" ],
  "grafica": {"claves": ["pv.1.corriente", "pv.2.corriente", "pv.3.corriente"], "desde": "2026-12-26T09:00:00.000Z"},
  "perdidaKwh": {"valor": 3.8, "tipo": "estimado"}, "antes": [], "toca": ["continua"],
  "medir": [
    {"id": "voc:1", "que": "Tensión en vacío, String 1", "unidad": "V", "esperado": {"min": null, "max": 617}, "segun": "ficha"},
    {"id": "aislamiento:1", "que": "Aislamiento a tierra, String 1", "unidad": "MΩ", "esperado": {"min": 1, "max": null}, "segun": "plantilla"} ],
  "llevar": [{"id": "multimetro", "tipo": "herramienta", "nombre": "Multímetro", "cantidad": 1, "listo": false, "por": "visita"}, "…"],
  "vecinos": null }
```

- `toca` (`continua`, `alterna`, `bateria`) dice qué se va a tocar, para que la pantalla avise antes. No es un paso.
- El cliente recibe las mismas `pruebas`, con `medir`, `llevar` y `vecinos` nulos.
- `vecinos` solo sale en `sin_red`: los tres sistemas más cercanos que esa cuenta ve, con su calle.
- `produccion_baja` no tiene aviso: sale cuando la parte de producción de la salud baja de 75.
- Un string sin corriente necesita media hora seguida con sol.

**Arreglado de paso:** el aviso de falla del inversor nunca decía qué string estaba sin corriente, porque buscaba `pv.mppt.N.corriente` y los equipos mandan `pv.N.corriente`. Ojo: eso solo completa un aviso que manda el equipo. Un string que se cae sin que el inversor avise sale como caso en la ficha, pero **no abre aviso** ni cambia el estado en `/flota`.

## Puesta en marcha

Solo en sistemas recién instalados (menos de 14 días, o con la visita de puesta en marcha sin cerrar). Hasta los siete días, `salud.puntaje` es nulo.

```json
{ "salud": {"puntaje": null, "resumen": "Recién instalado: el puntaje sale a los siete días."},
  "puesta": {"instalado": "2026-12-22", "primeraLectura": null, "saludDesde": "2026-12-29",
    "pasos": [
      {"clave": "link_en_linea", "titulo": "Link en línea", "hecho": false, "detalle": "Sin Electsun Link"},
      {"clave": "strings_medidos", "titulo": "Strings medidos", "hecho": false, "detalle": "0 de 2"},
      {"clave": "aislamiento", "titulo": "Aislamiento de los strings", "hecho": false, "detalle": null},
      {"clave": "siete_dias", "titulo": "Siete días para la salud", "hecho": false, "detalle": "4 de 7 días"},
      "…" ] } }
```

`primeraLectura` es fecha y hora; `hecho: null` es que no se puede saber.

## Historial y fotos

`GET /sistemas/:id/historial?porPagina=6`. `tipos`: `visita, cambio, hallazgo, alerta, apagon, corte_link, cotizacion, solicitud`.

```json
{ "filas": [
    {"id": "apagon:540e9558-…:1797807600000", "tipo": "apagon", "ts": "2026-12-20T23:00:00.000Z", "hasta": "2026-12-21T00:35:00.000Z", "abierto": false, "titulo": "Se fue la luz de la calle", "gravedad": "info", "visita": null, "…": "…"},
    {"id": "visita:c12f942c-…", "tipo": "visita", "ts": "2026-08-14T14:00:00.000Z", "titulo": "Mantenimiento", "quien": "Rafael Demo",
     "visita": {"tipo": "preventiva", "duracionMin": 95, "salud": 96, "medidas": [{"campo": "irradiancia", "etiqueta": "Irradiancia", "valor": 850, "unidad": "W/m²", "malo": false}, "…"], "fotos": 7, "hallazgos": 1, "cambios": 0, "portada": "/api/fotos/3128e261-…"}, "…": "…"},
    "…" ],
  "totalFilas": 6, "pagina": 1, "porPagina": 6 }
```

`GET /sistemas/:id/fotos?porPagina=2`:

```json
{ "filas": [{"id": "c913b615-…", "url": "/api/fotos/c913b615-…", "tipo": "despues", "rotulo": "Trabajo y fotos después: Equipos", "tomada": "2026-08-14T13:59:00.000Z", "campo": "despues_equipos", "visitaId": "c12f942c-…", "fecha": "2026-08-14", "visitaTipo": "preventiva", "…": "…"}, "…"],
  "totalFilas": 14, "pagina": 1, "porPagina": 2 }
```

`quien` es solo el nombre: al cliente no le llega teléfono ni correo de nadie.

## Strings

La misma nave, una hora con la entrada 1 a cero (`periodo=dia`, un punto por hora; aquí, uno):

```json
{ "periodo": "dia", "desde": "2026-12-26", "ts": ["2026-12-26T15:00:00.000Z", "…"],
  "entradas": [
    {"mppt": 1, "nombre": "String 1", "paneles": 12, "grupo": "g1", "tensionV": [0], "corrienteA": [0], "potenciaW": [0], "diferencia": [-1], "diferenciaPeriodo": {"valor": -0.335, "tipo": "calculado"}},
    {"mppt": 2, "nombre": "String 2", "paneles": 12, "grupo": "g1", "tensionV": [480], "corrienteA": [8], "potenciaW": [3840], "diferencia": [null], "diferenciaPeriodo": {"valor": 0, "tipo": "calculado"}},
    {"mppt": 3, "nombre": "String 3", "paneles": 9, "grupo": "g2", "tensionV": [480], "corrienteA": [8], "potenciaW": [3840], "diferencia": [null], "diferenciaPeriodo": {"valor": null, "motivo": "sin_datos"}} ] }
```

`/series` ya daba `pv.N.*` de una en una; esto añade a qué string corresponde cada entrada y la comparación. Se comparan las del **mismo tamaño y orientación** (`grupo`), contra la mediana de las demás. Sin con quién comparar, nulo: la 3 no tiene pareja, y la 2 solo tiene a la muerta. En la casa híbrida las tres son distintas y ninguna se compara.

## Series por día, para «7 días» y «30 días»

`?claves=bateria.soc,energia.hoy.importada&desde=2026-12-20&intervalo=dia`:

```json
{ "intervaloMin": 1440, "ts": ["2026-12-20T04:00:00.000Z", "2026-12-21T04:00:00.000Z", "…"],
  "series": [
    {"clave": "bateria.soc", "valores": [54.288, 52.983, "…"], "minimos": [24, 24, "…"], "maximos": [100, 100, "…"]},
    {"clave": "energia.hoy.importada", "valores": [13.656, 13.558, "…"]} ] }
```

`valores` es la media del día; en `energia.hoy.*`, los kWh del día. Comprado (`importada`) y entregado (`exportada`), cargado (`cargaBateria`) y usado (`descargaBateria`) son claves aparte.

## Circuito

`PUT /sistemas/:id/circuito` se mezcla con lo anotado: cambia solo lo que se manda, `null` borra ese dato, y un tramo sin datos desaparece. Un `stringId` de otro sistema, 400 `string_ajeno`.

```json
{"tramos": [{"tramo": "generador", "calibre": "8 AWG", "conductores": 3}]}
```

Contesta la lista entera; cada tramo lleva quién lo anotó y cuándo. Tramos: `string, bateria, calle, salida, casa, generador, datos`.

## Lecturas que llegan y Link callado

En `monitoreo` de la ficha, 14 días de 48 tramos. Con media hora a tiempo, media hora reenviada desde la cola y una hora que no llega (se muestran los tramos de las 11:30 a las 14:30):

```json
"llegadas": {"intervaloMin": 30, "dias": ["…", {"fecha": "2026-12-26", "tramos": [null, "llego", "tarde", "falta", "falta", null]}]},
"cortes": [{"desde": "2026-12-26T16:30:00.000Z", "hasta": "2026-12-26T17:30:00.000Z", "minutos": 60, "llegoDespues": true}]
```

Cada tramo es media hora: `falta` si llegó menos de la mitad de lo esperado; `tarde` si más de la mitad de lo llegado vino con 10 minutos o más de atraso; `llego` en otro caso; nulo si no se esperaba nada. Lo recibido antes de esta versión cuenta como `llego`. `sistema.monitoreo` de ese Link, ya desconectado:

```json
{"linkId": "EL-EJEM-0002", "enLinea": false, "senalDbm": null, "ultimaSenal": {"dbm": -74, "ts": "2026-12-26T17:30:00.000Z"}, "llegaron": {"hoy": 0.5, "dias30": 0.5}, "…": "…"}
```

## Cómo se cuentan algunas cosas

- **Visitas del plan usadas:** las preventivas cerradas entre `desde` y `vence`; sin `desde`, el año que termina al vencer.
- **`visita.duracionMin` del historial:** del momento en que el servidor la ve empezada al momento en que la recibe enviada. Con menos de 5 minutos o más de 16 horas, nulo (se rellenó o se mandó después). Para que sea exacta sin señal, la app tendría que mandar sus propias horas.
- **`corrienteMaxA`** de la batería: la de descarga.
- **`instaladoPor`:** se anota al cambiar el equipo en una visita, al cerrar la puesta en marcha o a mano.
- **`PUT` del contrato:** no admite `visitas` de vuelta; es un dato calculado.
- **Catálogo:** al LXP-LB-US 12K le faltan tensión máxima y corriente por entrada, y llegan nulas.

## Tiempos

PostgreSQL 18 en la Legion, 12 sistemas de demostración, petición completa dentro del proceso (sin red). Mediana y peor de 15 a 25 repeticiones, con otros agentes trabajando en la máquina.

| Petición | Mediana | Peor |
|---|---|---|
| Ficha, casas (admin y cliente) | 33–35 ms | 57 ms |
| Ficha, finca, nave y colmado | 44–55 ms | 60 ms |
| Historial (20) | 7 ms | 12 ms |
| Fotos (20) | 2 ms | 2 ms |
| Strings, día | 3 ms | 4 ms |
| Strings, 30 días | 53–65 ms | 80 ms |
| Series, 30 días por día, 6 claves | 7 ms | 8 ms |
| `GET /sistemas/:id` (de antes) | 5 ms | 7 ms |
| `GET /sistemas`, 12 sistemas | 57 ms | 80 ms |

`GET /sistemas` no va más lento que antes de este cambio: medidos alternando las dos versiones en las mismas condiciones, 53–67 ms ahora y 59–100 ms antes.
