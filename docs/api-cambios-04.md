# API: el sistema a fondo, el dinero, las tablas, el buscador y CSV

Sin cambios en la base de datos. Los ejemplos son respuestas reales sobre la demostración recién sembrada (todo ficticio), recortadas: `…` marca lo quitado.

## Qué hay

| Ruta | Cliente | Técnico | Admin |
|---|---|---|---|
| `GET /listas/sistemas`, `/visitas`, `/alertas`, `/equipos` | sí | sí | sí |
| `GET /listas/clientes` | no (403) | sí | sí |
| `GET /listas/cotizaciones`, `/facturas` | sí | no (403) | sí |
| `GET /buscar?q=` | sí | sí | sí |
| `PUT /sistemas/:id/dinero` | sí | no (403) | sí |

Cada una se recorta a lo que la cuenta ve: el cliente lo suyo, el técnico lo que atiende. Lo ajeno no sale en filas, desplegables, sumas ni totales, y por `:id` contesta 404.

## El cliente ve su sistema a fondo

Recibe todas las medidas en `/ahora`, `/series`, `/calor`, la ficha de cada equipo y el `vivo`: strings, tensiones, corrientes, celdas, temperaturas, ciclos, calle y potencia del inversor. Queda fuera solo `inversor.bus.tension` (`sin_permiso` si la pide). Los registros crudos, la configuración y los códigos sin traducir no son medidas y no le llegan; las herramientas de campo siguen cerradas.

De paso, corregido: en el informe de una visita (`cambios[].serie`) el cliente recibía la serie entera. Ahora llega `••••6655`, como en la ficha.

## Dinero

### `PUT /sistemas/:id/dinero`

`{ "tarifaKwh"?: número | null, "costoInstalacion"?: número | null }`, al menos uno; `null` lo borra. Devuelve:

```json
{ "tarifaKwh": { "valor": 11.5, "tipo": "medido" },
  "ahorroAcumulado": { "valor": 110599.34, "tipo": "estimado" }, "desde": "2026-02-10",
  "ahorroAnual": { "valor": 126152.37, "tipo": "estimado" },
  "costo": { "valor": 420000, "tipo": "medido" },
  "retorno": { "valor": 0.2633, "tipo": "estimado" },
  "recuperacionAnios": { "valor": 3.3, "tipo": "estimado" },
  "recuperacion": { "fecha": "2029-06-09", "yaRecuperado": false },
  "porMes": [ { "mes": "2026-02", "ahorro": 6521.08, "acumulado": 6521.08 }, { "mes": "2026-03", "ahorro": 10482.81, "acumulado": 17003.89 }, "…" ] }
```

- Sin costo: `costo`, `retorno` y `recuperacionAnios` llegan `{ "valor": null, "motivo": "sin_costo" }` y `recuperacion` `{ "fecha": null, "motivo": "sin_costo" }`. No se estima un costo.
- Sin tarifa: nada en dinero (`sin_tarifa`) y `porMes` vacío.
- `recuperacion`: con `yaRecuperado: true`, el día en que lo ahorrado cubrió el costo; si no, el día estimado al ritmo que lleva. Menos de 30 días de historia: `sin_historia`.
- `recuperacionAnios` es el total (costo entre lo que ahorra al año), no lo que falta.

### `GET /sistemas/:id/ahorro`

Gana `dinero.recuperacion`, `dinero.porMes` y `puntos`: día a día (mes a mes en `periodo=anio`).

```json
"puntos": [ { "fecha": "2026-12-21", "generacionKwh": { "valor": 32.23, "tipo": "medido" }, "consumoKwh": { "valor": 39.12, "tipo": "medido" },
  "propioKwh": { "valor": 25.56, "tipo": "calculado" }, "co2Kg": { "valor": 20.2, "tipo": "estimado" }, "ahorro": { "valor": 293.94, "tipo": "estimado" } }, "…" ]
```

Al técnico: `"ahorro": null` en cada punto y `"dinero": null`.

## Tablas

`GET /listas/<cuál>?q=&orden=&pagina=&porPagina=&formato=`

- `q`: todas las palabras, sin acentos ni mayúsculas.
- `orden`: un campo; `-campo` al revés. Lo vacío va al final en los dos sentidos. Otro campo: 400 `orden_invalido`.
- `porPagina`: 25 por defecto, hasta 200.
- Respuesta: `{ filas, totalFilas, pagina, porPagina, opciones }`. `opciones` trae los valores de cada filtro con su etiqueta y cuántas filas tiene, sobre **todo** lo que la cuenta ve (no sobre lo filtrado): sirve para desplegables y contadores de la barra lateral.
- Filtrar y ordenar se hace en el servidor, en memoria sobre lo permitido.

| Tabla | Filtros | `orden` (primero, el de por defecto) |
|---|---|---|
| sistemas | `estado tipo provincia tecnico` | `nombre cliente provincia tipo estado potenciaKwp salud alertas socPct produccionW consumoW hoyKwh rendimiento ultimaLectura instalado` |
| clientes | `provincia cuenta` | `nombre sistemas potenciaKwp alertas proximaVisita` |
| visitas | `estado tipo sistema tecnico provincia desde hasta` | `-programada cerrada sistema cliente provincia tipo estado tecnico salud` |
| alertas | `gravedad abierta asunto sistema desde hasta` | `-desde hasta gravedad sistema provincia asunto titulo` |
| equipos | `tipo marca sistema garantia` (`vigente por_vencer vencida sin_garantia`) | `sistema tipo marca modelo cantidad serie instalado garantiaVence` |
| cotizaciones | `estado sistema desde hasta` (por `vence`) | `-numero sistema cliente motivo estado vence total` |
| facturas | `estado sistema desde hasta` (por `emitida`) | `-emitida numero sistema cliente estado total pagada` |

`orden=estado` en sistemas pone primero lo peor (falla, aviso, sin conexión, sin datos, bien); `gravedad`, primero lo crítico.

### Ejemplos

`/listas/sistemas?orden=-potenciaKwp&porPagina=2` (cada fila es la de `/flota` más `instalado`; al cliente, `cliente` y `tecnico` nulos):

```json
{ "filas": [ { "id": "c5207d4d-…", "nombre": "Nave Industrial Haina", "cliente": "Empaques Ficticios SRL", "provincia": "San Cristóbal", "estado": "falla",
      "potenciaKwp": 56.64, "salud": null, "alertas": 1, "hoyKwh": { "valor": 45.15, "tipo": "medido" }, "rendimiento": { "valor": 1.082, "tipo": "estimado" },
      "tecnico": { "id": "e205bc46-…", "nombre": "Rafael Demo" }, "instalado": "2026-01-26", "…": "…" }, "…" ],
  "totalFilas": 12, "pagina": 1, "porPagina": 2,
  "opciones": { "estado": [ { "valor": "bien", "etiqueta": "Bien", "n": 4 }, { "valor": "aviso", "etiqueta": "Con aviso", "n": 2 }, "…" ], "tipo": [ "…" ], "provincia": [ "…" ], "tecnico": [ "…" ] } }
```

`/listas/clientes`:

```json
{ "id": "1e582c09-…", "nombre": "Ana Demo Pérez", "correo": "cliente@demo.electsun.test", "telefono": "809-555-0101",
  "sistemas": [ { "id": "c97a42fa-…", "nombre": "Villa Naco" } ], "provincias": ["Distrito Nacional"], "potenciaKwp": 11.8, "alertas": 1,
  "proximaVisita": "2027-02-12T13:00:00.000Z", "cuenta": true }
```

`/listas/visitas?estado=programada` (la fila es el resumen de la visita más `provincia` y `cliente`):

```json
{ "id": "38ffa82b-…", "sistema": "Finca Arroyo Hondo", "tipo": "preventiva", "estado": "programada", "programada": "2027-04-08T13:00:00.000Z",
  "tecnico": "Rafael Demo", "motivo": "Mantenimiento periódico", "avance": 0, "provincia": "Distrito Nacional", "cliente": "Carmen Demo Díaz", "…": "…" }
```

`/listas/alertas?abierta=true&orden=gravedad`:

```json
{ "sistemaId": "c5207d4d-…", "sistema": "Nave Industrial Haina", "provincia": "San Cristóbal",
  "alerta": { "codigo": "falla.aislamiento", "asunto": "falla_equipo", "gravedad": "critica", "titulo": "El inversor reporta una falla",
    "detalle": "La fábrica sigue con energía.", "accion": "contactar", "tecnico": "aislamiento: Resistencia de aislamiento baja", "desde": "2026-12-25T14:00:00.000Z", "hasta": null } }
```

`/listas/equipos?tipo=inversor` (cliente):

```json
{ "sistema": "Villa Naco", "tipo": "inversor", "marca": "LuxpowerTek", "modelo": "LXP-LB-US 12K", "cantidad": 1, "serie": "••••0012",
  "instalado": "2026-02-10", "garantiaVence": "2031-02-10", "garantiaEstado": "vigente", "imagen": "luxpower-lxp", "…": "…" }
```

`/listas/cotizaciones` y `/listas/facturas` traen además `sumas` de lo filtrado, por moneda:

```json
{ "numero": "COT-DEMO-0102", "sistema": "Oficinas del Valle", "cliente": "Contadores Ficticios SRL", "motivo": "Limpieza y ajuste de estructura",
  "estado": "aceptada", "vence": "2027-01-13", "moneda": "DOP", "total": 11564, "cubierto": null }
{ "numero": "FAC-DEMO-0002", "estado": "pagada", "emitida": "2026-10-12", "moneda": "DOP", "total": 9676, "pagada": "2026-10-16", "formaPago": "transferencia", "…": "…" }
"sumas": [ { "moneda": "DOP", "total": 19706, "n": 3 } ]
```

## Buscador: `GET /buscar?q=&limite=`

Desde dos letras. `limite` por grupo (6; hasta 20); `totales` cuenta también lo que no cupo.

```json
{ "q": "villa",
  "sistemas": [ { "id": "2b77f157-…", "nombre": "Villa Coral Bávaro", "sector": "Bávaro", "provincia": "La Altagracia", "cliente": "Marie Demo Laurent" }, "…" ],
  "clientes": [], "equipos": [],
  "visitas": [ { "id": "e4fd87f4-…", "sistemaId": "c97a42fa-…", "sistema": "Villa Naco", "tipo": "preventiva", "estado": "programada", "programada": "2027-02-12T13:00:00.000Z" }, "…" ],
  "totales": { "sistemas": 2, "clientes": 0, "equipos": 0, "visitas": 5 } }
```

El cliente nunca recibe `clientes`, y solo encuentra una serie por lo que ve de ella (`0012`), no por la entera. Las «acciones» del `Ctrl K` son de la pantalla: la API no tiene nada que buscar ahí.

## CSV: `formato=csv`

En las siete tablas (salen **todas** las filas filtradas; más de 100 000 da 400 `csv_grande`, nunca se corta) y en las series: `historia`, `salud`, `clima`, `pronostico` (los dos con `tramo=horas|dias`), `rendimiento`, `ahorro`, `bateria`, `calle`, `calor`, `series`.

- Se arma desde la misma respuesta ya recortada: no puede salir nada que no salga en el JSON. Al técnico, ninguna columna de dinero.
- UTF-8 con BOM, comas, CRLF, `Content-Disposition: attachment`. Horas en la del lugar (`2026-12-25 12:00`), un dato que falta en blanco, los estados en español.
- Un texto que empiece por `=`, `+`, `-`, `@` (o su versión ancha, o tabulación) lleva un apóstrofo delante, también tras `;` o salto de línea. Los números no: `-5` sigue siendo un número. Por eso un teléfono `+1 809…` sale como `'+1 809…`.
- `series` sale con el mismo paso que la gráfica (hasta 800 puntos), no con cada lectura.

```
Fecha,Generado (kWh),Consumo (kWh),Sin comprar a la calle (kWh),"CO2 evitado (kg, estimado)","Ahorro (RD$, estimado)"
2026-12-21,32.23,39.12,25.56,20.2,293.94
```

## Clima: MET Norway queda apagado

`CLIMA_AGENTE` ya no tiene valor por defecto: vacío, **no sale ninguna petición** (hay prueba). Lo emulado y la demostración siguen con el clima simulado. Un sistema con lecturas reales queda con `sin_clima` en clima, pronóstico y horas de sol pico, aunque el servidor esté en demostración. `CLIMA_FUENTE=emulador` fuerza el simulado y la respuesta dice `"fuente": "emulador"`. `.env.example` y `docs/investigacion/licencias.md`, al día.

## Tiempos

PostgreSQL 18, 100 sistemas, 100 clientes, 350 equipos, 1 182 visitas y 20 779 alertas; mediana, con la máquina cargada (carga ~10).

| Ruta | Admin | Técnico | Cliente |
|---|---|---|---|
| `/listas/sistemas` | 311 ms | 211 ms | 6 ms |
| `/listas/clientes` | 13 ms | 5 ms | — |
| `/listas/visitas` | 180 ms | 95 ms | 4 ms |
| `/listas/alertas` | 394 ms | 172 ms | 8 ms |
| `/listas/equipos` | 12 ms | 5 ms | 1 ms |
| `/listas/cotizaciones`, `/facturas` | 4 ms | — | 1 ms |
| `/buscar?q=demo` | 215 ms | 98 ms | 4 ms |

Alertas con texto y orden por título: 276 ms. CSV (admin): sistemas 152 ms, visitas 172 ms (174 KB), 20 000 alertas 599 ms (2,3 MB). En `/listas/sistemas` casi todo es el cálculo de `/flota` (141 ms solo).

## Pruebas

`apps/api/test/listas.test.ts` (nueva): tablas, permisos, buscador, CSV, tarifa y costo, y un recorrido de todo lo que el cliente puede pedir (JSON y CSV) que falla si aparece una serie entera o algo de otro; comprobado que falla sin el enmascarado. Ampliadas `permisos`, `dinero` y `clima`. Los 26 archivos pasaron con PGlite y con PostgreSQL; lo tocado después se repitió.

## Lo que falta

| Dato | Unidad | De dónde saldría |
|---|---|---|
| Tarifa por tramos y por fecha (hoy, una sola para toda la historia) | RD$/kWh | La factura de la distribuidora; lo anota la oficina o el cliente |
| Fecha de emisión de una cotización (hoy se filtra por `vence`) | fecha | El servidor al crearla (pide migración) |
| Documentos del cliente (contratos, planos, facturas escaneadas) | archivo | La oficina; no hay dónde guardarlos |

Elegir columnas y seleccionar varias filas es cosa de la pantalla; no hay acciones en lote en la API.
