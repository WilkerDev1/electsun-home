# API: `/flota` para el inicio de los tres papeles

Sin migración. Todo lo nuevo es opcional en el contrato, para que las respuestas grabadas de `apps/web` y la demostración de `apps/app` sigan valiendo sin tocarlas.

Los ejemplos son respuestas reales sobre la demostración recién sembrada (todo ficticio), recortadas: `…` marca lo quitado.

## Qué cambia

| `GET /flota` | |
|---|---|
| Quién | antes admin y técnico; ahora también el cliente, con lo suyo |
| Cada sistema | `zonaHoraria`, `almacenamientoKwh`, `inversor`, `foto`, `monitoreo`, `dia`, `puesta` |
| `resumen` | `consumoW`, `almacenadoKwh`, `capacidadKwh`, `capacidadLeidaKwh` |
| `dia` | el día de la flota por medias horas |
| `actividad[]` | `asunto` en los avisos, para elegir icono sin leer el texto |
| `hechas` | las visitas de hoy ya cerradas; no están en `agenda` |

Y en la ficha (`GET /sistemas/:id/ficha`), `casos[].medir[].conTension`.

La próxima visita y `llevar` siguen como estaban: los cambiará la agenda.

## Qué recibe cada quien

| | Administrador | Técnico | Cliente |
|---|---|---|---|
| Sistemas | todos | los que atiende | los suyos |
| `cliente` y `tecnico` de cada sistema | sí | sí | nulos, como en `/sistemas` |
| `cotizaciones` | con borradores e importes | sin borradores ni importes | sin borradores, con importes |
| `facturas` | las pendientes | nulo | las suyas pendientes |
| `tecnicos` (carga) | sí | nulo | nulo |
| `agenda` | con contacto y distancia | igual | sin contacto ni distancia; de las no validadas, sin salud, resumen, avance ni portada |

La distancia no le llega al cliente porque se mide desde la visita anterior del técnico, que es en otra casa.

## Cada sistema

Una casa de la demostración, con el Link en línea:

```json
{ "nombre": "Casa Costambar", "estado": "bien", "…": "…",
  "zonaHoraria": "America/Santo_Domingo", "almacenamientoKwh": 11.78,
  "inversor": {"marca": "LuxpowerTek", "modelo": "SNA-US 6K", "potenciaKw": 6},
  "foto": null,
  "monitoreo": {"linkId": "EL-DEMO-0006", "enLinea": true, "salida": "wifi", "senalDbm": -51, "ultimaSenal": null, "enCola": 0, "llegaron": {"hoy": 1, "dias30": 1}, "…": "…"},
  "dia": {"pvKw": ["…", 2.09, 2.5, 2.89, "…"], "esperadoKw": ["…", 1.58, 1.91, 2.19, "…"]},
  "puesta": null }
```

Un Link callado dice la última señal que dio y de cuándo es:

```json
"monitoreo": {"enLinea": false, "salida": "wifi", "senalDbm": null, "ultimaSenal": {"dbm": -74, "ts": "2026-12-24T13:55:00.000Z"}, "enCola": null, "llegaron": {"hoy": 0, "dias30": 0.929}, "…": "…"}
```

Uno recién instalado, sin Link todavía:

```json
{ "nombre": "Casa Los Maestros", "salud": null, "monitoreo": null, "puesta": {"instalado": "2026-12-22", "primeraLectura": null}, "…": "…" }
```

- `monitoreo`, `foto`, `zonaHoraria`, `almacenamientoKwh` y `puesta` dicen lo mismo que el detalle y la ficha de ese sistema; hay una prueba que lo compara uno a uno. Sirven para pintar la lista sin pedir ninguna ficha.
- `monitoreo` es el objeto de `/sistemas/:id` entero. `salida` es la vía (`wifi`, `ethernet`, `lte`).
- `inversor` es el de la ficha; con varios, el primero, y `potenciaKw` es la de todos.

## El resumen y el día

```json
"resumen": { "sistemas": 12, "conDatos": 7, "…": "…",
  "consumoW": {"valor": 24749, "tipo": "medido"},
  "almacenadoKwh": {"valor": 52.68, "tipo": "calculado"}, "capacidadKwh": {"valor": 130.08, "tipo": "calculado"}, "capacidadLeidaKwh": 59.98 }
```

El porcentaje de las baterías de la flota es `almacenadoKwh / capacidadLeidaKwh`: de 130 kWh instalados solo 60 dicen ahora su carga, y el resto no cuenta como vacío.

```json
"dia": { "fecha": "2026-12-26", "intervaloMin": 30,
  "pvKw": ["…", 36.86, 40.47, 43.35, 44.92, null, null, "…"],
  "consumoKw": ["…", 27.61, 28.5, 29.79, 30.15, null, null, "…"],
  "esperadoKw": ["…", 59.62, 66.02, 71.05, 74.62, 76.68, 77.19, "…"],
  "esperadoConDatosKw": ["…", 52.58, 58.23, 62.66, 65.82, null, null, "…"],
  "conDatos": ["…", 10, 10, 10, 10, 0, 0, "…"] }
```

(De cada lista de 48, aquí las de las 10:00 a las 12:30.)

- Cada punto es media hora desde la medianoche del sistema. `pvKw` y `consumoKw` son la media de lo medido; lo que no ha pasado, o no tiene quién lo diga, es nulo. La media hora en curso lleva lo que haya.
- `esperadoKw` es **estimado**: un día normal de la época (el mismo total que `hoy.esperadoKwh` de la ficha) repartido con la forma del sol sin nubes. No mira el clima de hoy.
- **Compara `pvKw` con `esperadoConDatosKw`, no con `esperadoKw`.** El segundo cuenta también los sistemas callados, y de ellos no se sabe si producen menos.
- `dia` de cada sistema trae `pvKw` y `esperadoKw`, para la gráfica de la tabla.

## `conTension` en las mediciones

```json
{"id": "tension_calle", "que": "Tensión en el breaker de entrada", "unidad": "V", "esperado": {"min": 208, "max": 252}, "segun": "plantilla", "conTension": true}
{"id": "temperatura_inversor", "que": "Temperatura del inversor", "unidad": "°C", "esperado": {"min": 0, "max": 70}, "segun": "plantilla", "conTension": false}
```

| Con tensión | Sin tocar nada vivo |
|---|---|
| tensión en el breaker, frecuencia, tensión en vacío, aislamiento, corriente, bornes de la batería | temperatura de la batería y del inversor |

Una medida con `conTension: true` nunca puede presentarse como «ya cortado». `false` no dice que el equipo esté apagado, solo que esa lectura se toma sin tocarlo.

## Arreglado, de lo apuntado en `apps/web/PENDIENTE.md`

- **Tensión esperada en el breaker.** Pedía 208–252 V también donde la calle mide 120. Ahora sale de lo que ese sistema ha medido en los últimos 30 días: L1-N (108–132) o L1-L2 (208–252), y lo dice en `que`. Sin historia, o en trifásico, se mide sin valor esperado.
- **Demo, Haina:** con el inversor parado ya no acumula kWh hoy.
- **Demo, cortes del Link:** lo medido durante un corte sale como `tarde` en `llegadas`.

Lo que sigue igual:

- **Un string caído no abre aviso** por sí solo (ver la corrección en `api-cambios-07.md`).
- Los rendimientos de más del 100 % de la demo son de sus últimos 7 días completos, aunque hoy esté callado o averiado.
- La cotización sin fecha de envío es de una demostración sembrada antes de `0008`; sembrando de nuevo la trae.
- La historia de `inversor.temperatura` de las tres casas la tiene que dar `apps/emulador`, que solo escribe la del disipador.

## Tiempos

PostgreSQL 18 en la Legion, 12 sistemas, petición completa dentro del proceso (sin red). La máquina estaba cargada y las medidas bailan, así que están tomadas alternando la versión anterior y esta, cuatro veces cada una; va la mediana.

| `GET /flota` | Ahora | Antes | Tamaño |
|---|---|---|---|
| Administrador (12 sistemas) | 16 ms | 14 ms | 29 → 40 KB |
| Técnico (8) | 12 ms | 11 ms | 20 → 28 KB |
| Cliente (1) | 6 ms | no la tenía | 4 KB |
