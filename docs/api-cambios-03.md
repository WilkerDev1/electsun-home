# API: clima, pronóstico, rendimiento y flota

Lo de «Lo que se está añadiendo» de `docs/rediseno/encargo.md`. Todos los ejemplos son de la demostración, ficticia; las listas van recortadas.

**Para usar una ruta nueva:** borrar su nombre de `PorAdoptar` (`packages/contracts/src/rutas.ts`) y escribirla en la demostración de la app.

## Cómo viene un dato

Casi todos los números son un `Dato`, y lo medido y lo estimado se distinguen:

```json
{ "valor": 37.4, "tipo": "estimado" }        // medido · calculado · estimado
{ "valor": null, "motivo": "sin_historia" }  // nunca un cero en su lugar
```

Motivos: `sin_datos`, `sin_medida`, `sin_historia`, `sin_clima`, `sin_potencia`, `sin_bateria`, `sin_capacidad`, `sin_tarifa`, `sin_costo`, `sin_calle`, `sin_sol`, `en_reposo`, `incompleto`, `sin_permiso`. En las listas largas (puntos de gráfica) el hueco es `null` a secas.

## Rutas

`:id` es el sistema, salvo en `/equipos/:id`. El cliente ve lo suyo, el técnico lo que atiende; lo ajeno es 404. `periodo` es `dia|semana|mes|anio` y `fecha` un día cualquiera de él (`AAAA-MM-DD`).

### `GET /sistemas/:id/clima`

48 horas y 7 días. `atribucion` hay que enseñarla cuando venga. `atrasado`: la fuente no contesta y esto es lo último, con su hora en `obtenido`.

```json
{ "fuente": "emulador", "obtenido": "2026-12-26T16:00:00.000Z", "atrasado": false, "atribucion": null,
  "zona": { "latitud": 19.8, "longitud": -70.7 }, "motivo": null,
  "ahora": { "ts": "2026-12-26T16:00:00.000Z", "horas": 1, "condicion": "parcialmente_nublado", "temperaturaC": 28.8, "sensacionC": 31.6,
             "humedadPct": 72, "vientoKmh": 13.3, "vientoDesdeGrados": 106, "nubes": 0.42, "lluviaMm": 0, "uvDespejado": 6, "irradianciaEstimadaWm2": 710 },
  "horas": [ "… como «ahora»; con MET, las últimas pueden cubrir 6 horas («horas»: 6)" ],
  "dias": [ { "fecha": "2026-12-26", "condicion": "parcialmente_nublado", "temperaturaMinC": 20.2, "temperaturaMaxC": 29.1, "sensacionMaxC": 32.7,
              "humedadPct": 83, "vientoMaxKmh": 19.3, "nubes": 0.39, "lluviaMm": 0, "uvMaxDespejado": 6, "irradiacionEstimadaKwhM2": 4.71,
              "sale": "2026-12-26T11:15:13.309Z", "pone": "2026-12-26T22:11:43.685Z", "completo": true } ] }
```

Condiciones: `despejado`, `poco_nublado`, `parcialmente_nublado`, `nublado`, `niebla`, `llovizna`, `lluvia`, `aguaceros`, `tormenta`.

### `GET /sistemas/:id/pronostico`

`horas` es hoy y mañana (48, con `real` en las pasadas); `dias`, la semana. `vsEsperado` = producido / esperado hasta ahora. `bajo`, `alto` y `margen` salen de lo que se falló en días pasados: hasta tener 7, van nulos. Sin 5 días de historia, `base.rendimiento` es `sin_historia` y se supone 1.

```json
{ "fuente": "emulador", "obtenido": "2026-12-26T16:00:00.000Z", "atrasado": false, "motivo": null,
  "hoy": { "fecha": "2026-12-26", "esperadoKwh": { "valor": 25.6, "tipo": "estimado" }, "esperadoHastaAhoraKwh": { "valor": 10.35, "tipo": "estimado" },
           "producidoKwh": { "valor": 10.51, "tipo": "medido" }, "vsEsperado": { "valor": 1.015, "tipo": "calculado" } },
  "horas": [ { "ts": "2026-12-26T17:00:00.000Z", "kwh": 3.53, "bajo": 3.11, "alto": 3.94, "real": null } ],
  "dias": [ { "fecha": "2026-12-27", "kwh": { "valor": 25.78, "tipo": "estimado" }, "bajo": 22.73, "alto": 28.78 } ],
  "base": { "kwp": 5.9, "rendimiento": { "valor": 0.99, "tipo": "estimado" }, "diasDeHistoria": 30, "diasDeError": 20 },
  "margen": { "valor": 0.118, "tipo": "estimado" } }
```

### `GET /sistemas/:id/rendimiento?periodo=mes&fecha=`

```json
{ "periodo": "mes", "desde": "2026-12-01", "hasta": "2026-12-31", "origen": "emulado", "cobertura": 1, "potenciaKwp": 5.9,
  "generacionKwh": { "valor": 634.42, "tipo": "medido" }, "kwhPorKwp": { "valor": 107.53, "tipo": "calculado" },
  "horasSolPico": { "valor": 115.35, "tipo": "estimado" }, "frenteALoEsperado": { "valor": 1.25, "tipo": "estimado" }, "frenteADespejado": { "valor": 0.9, "tipo": "estimado" },
  "pico": { "w": 4085, "ts": "2026-12-04T16:20:00.000Z" }, "record": { "fecha": "2026-04-22", "kwh": 35.179 },
  "puntos": [ { "fecha": "2026-12-01", "kwh": 27.48, "kwhPorKwp": 4.66, "esperadoKwh": 19.98 } ] }
```

`pico` es el del periodo (con `periodo=dia`, el del día) y `record` el de toda la historia. En `anio`, un punto por mes.

### `GET /sistemas/:id/ahorro?periodo=mes&fecha=`

`anterior` llega hasta el mismo punto que `actual` (mismos días y, hoy, misma hora). `cambio` es relativo (`-0.004` = 0,4 % menos) y es `incompleto` si a alguno le faltan datos.

```json
{ "periodo": "mes", "origen": "emulado",
  "actual": { "desde": "2026-12-01", "hasta": "2026-12-26", "hastaHora": null, "cobertura": 1,
              "generacionKwh": { "valor": 634.42, "tipo": "medido" }, "consumoKwh": { "valor": 464.82, "tipo": "medido" },
              "compradoKwh": { "valor": 39.98, "tipo": "medido" }, "entregadoKwh": { "valor": 181.64, "tipo": "medido" },
              "autoconsumo": { "valor": 0.714, "tipo": "calculado" }, "autosuficiencia": { "valor": 0.914, "tipo": "calculado" },
              "co2EvitadoKg": { "valor": 398.2, "tipo": "estimado" }, "ahorro": { "valor": 4885.65, "tipo": "estimado" } },
  "anterior": { "desde": "2026-11-01", "hasta": "2026-11-26", "hastaHora": "2026-11-26T16:00:00.000Z", "…": "igual que actual" },
  "cambio": { "generacion": { "valor": -0.004, "tipo": "calculado" }, "consumo": { "valor": -0.016, "tipo": "calculado" }, "autosuficiencia": { "valor": 0.022, "tipo": "calculado" } },
  "factorCo2": { "kgPorKwh": 0.6277, "anio": 2024, "fuente": "Ministerio de Energía y Minas de la República Dominicana, … (2019–2024), 2025" },
  "dinero": { "tarifaKwh": { "valor": 11.5, "tipo": "medido" }, "ahorroAcumulado": { "valor": 73850.06, "tipo": "estimado" }, "desde": "2025-12-26",
              "ahorroAnual": { "valor": 73648.28, "tipo": "estimado" }, "costo": { "valor": 520000, "tipo": "medido" },
              "retorno": { "valor": 0.142, "tipo": "estimado" }, "recuperacionAnios": { "valor": 7.1, "tipo": "estimado" } } }
```

Al técnico le llegan `dinero`, `actual.ahorro` y `anterior.ahorro` en `null`. Sin tarifa: `sin_tarifa`. Sin costo: `sin_costo`. `ahorroAnual` pide 30 días de historia. RD$, con la tarifa de hoy para todo el periodo.

### `GET /sistemas/:id/bateria?periodo=dia&fecha=`

```json
{ "periodo": "dia", "desde": "2026-12-26", "hasta": "2026-12-26", "origen": "emulado", "motivo": null,
  "capacidadKwh": { "valor": 11.78, "tipo": "medido" },
  "ahora": { "estado": "cargando", "socPct": { "valor": 79, "tipo": "medido" }, "sohPct": { "valor": 99, "tipo": "medido" }, "potenciaW": { "valor": -2793, "tipo": "medido" },
             "tensionV": "…", "corrienteA": "…", "temperaturaC": "…", "ciclos": "…", "celdaMaxV": "…", "celdaMinV": "…",
             "diferenciaCeldasMv": { "valor": 11, "tipo": "calculado" }, "autonomiaMin": { "valor": 610, "tipo": "estimado" },
             "estimacion": { "tipo": "llena", "ts": "2026-12-26T16:50:00.000Z" } },
  "resumen": { "cargadoKwh": { "valor": 7.34, "tipo": "medido" }, "usadoKwh": { "valor": 2.61, "tipo": "medido" },
               "eficiencia": { "valor": 0.933, "tipo": "estimado" }, "ciclos": { "valor": 0.22, "tipo": "calculado" } },
  "puntos": [ { "fecha": "2026-12-26", "cargadoKwh": 7.34, "usadoKwh": 2.61 } ] }
```

`estimacion` sin hora: `{ "tipo": null, "motivo": "en_reposo" }`. Sin batería: `motivo: "sin_bateria"`.

### `GET /sistemas/:id/calle?periodo=mes&fecha=`

```json
{ "periodo": "mes", "desde": "2026-12-01", "hasta": "2026-12-31", "motivo": null,
  "horasSinLuz": { "valor": 9.83, "tipo": "medido" }, "apagones": { "valor": 9, "tipo": "medido" }, "masLargoMin": { "valor": 110, "tipo": "medido" },
  "cortes": [ { "desde": "2026-12-23T14:05:00.000Z", "hasta": "2026-12-23T15:10:00.000Z", "minutos": 65 } ],
  "tensionMinV": { "valor": 119.5, "tipo": "medido" }, "tensionMaxV": { "valor": 122.5, "tipo": "medido" }, "tensionMediaV": { "valor": 121, "tipo": "calculado" },
  "frecuenciaMinHz": { "valor": 59.96, "tipo": "medido" }, "frecuenciaMaxHz": { "valor": 60.04, "tipo": "medido" },
  "puntos": [ { "fecha": "2026-12-01", "minutosSinLuz": 0, "cortes": 0 } ] }
```

Un día sin lecturas es `null`, no «sin apagones». Aislado: `motivo: "sin_calle"`. `hasta: null` en un corte es que sigue.

### `GET /sistemas/:id/calor?dato=pv&desde=&hasta=`

`dato`: `pv`, `carga`, `importada`, `exportada`. 30 días si no se dice, 92 como mucho. kWh de cada hora local; `null` es hueco.

```json
{ "dato": "pv", "unidad": "kWh", "desde": "2026-12-25", "hasta": "2026-12-26", "origen": "emulado", "maximo": 3.846,
  "dias": [ { "fecha": "2026-12-25", "horas": [ 0, 0, "… 24" ] } ] }
```

### `GET /sistemas/:id/series?claves=a,b&desde=&hasta=`

Hasta 8 claves y 400 días; sin fechas, las últimas 24 h. El servidor elige `intervaloMin` (5, 15, 30, 60, 120, 180, 360 o 1440) para no pasar de 800 puntos. `disponibles` es la lista para el selector. Lo que no es potencia, carga, red ni energía se guarda cada 5 minutos 90 días; más atrás llega por días (la media).

```json
{ "desde": "2026-12-25T16:00:00.000Z", "hasta": "2026-12-26T16:00:00.000Z", "intervaloMin": 5, "origen": "emulado",
  "ts": [ "2026-12-25T16:00:00.000Z", "… 288" ],
  "series": [ { "clave": "pv.potencia", "etiqueta": "Producción solar", "unidad": "W", "motivo": null, "valores": [ 3716, "…" ], "min": 0, "max": 4011, "media": 1121.563 } ],
  "disponibles": [ { "clave": "bateria.celda.max", "etiqueta": "Celda más alta", "unidad": "V", "grupo": "bateria" } ] }
```

Errores: `demasiadas_claves`, `rango_invalido`, `rango_largo` (400). Una clave que no se puede dar llega con `motivo` (`sin_permiso`, `sin_medida`, `sin_datos`).

### `GET /equipos/:id`

```json
{ "sistemaId": "…", "equipo": { "id": "…", "tipo": "inversor", "marca": "LuxpowerTek", "modelo": "SNA-US 6K", "serie": "DEMO-PUERTOPLATA-01", "garantias": [ "…" ], "ficha": [ "…" ] },
  "imagen": "luxpower-sna", "ts": "2026-12-26T16:00:00.000Z", "antigua": false,
  "lecturas": [ { "clave": "pv.potencia", "etiqueta": "Producción solar", "unidad": "W", "grupo": null,
                  "valor": { "valor": 3585, "tipo": "medido" }, "limite": { "min": null, "max": 8000, "de": "ficha" }, "uso": 0.448 } ],
  "historial": [ { "fecha": "2024-06-26", "tipo": "instalacion", "titulo": "Instalado", "visitaId": null } ] }
```

`imagen` es la `pieza` de `packages/escenas/salida/equipos/equipos.json` (`porCatalogo`); sin ella, la genérica del tipo o `null`. `limite.de`: `ficha` (fabricante) o `seguridad` (umbral de aviso).

### `GET /flota` (técnico y administrador)

```json
{ "ts": "2026-12-26T16:00:00.000Z",
  "resumen": { "sistemas": 12, "conDatos": 7, "potenciaKwp": { "valor": 159.34, "tipo": "calculado" }, "produccionW": { "valor": 34907, "tipo": "medido" }, "hoyKwh": "…", "mesKwh": "…" },
  "estados": { "bien": 4, "aviso": 2, "falla": 1, "sin_conexion": 1, "sin_datos": 4 },
  "provincias": [ { "provincia": "Distrito Nacional", "sistemas": 3, "potenciaKwp": 24.82, "hoyKwh": 33.5 } ],
  "sistemas": [ { "id": "…", "nombre": "Casa Costambar", "cliente": "Héctor Demo Santos", "sector": "Costambar", "provincia": "Puerto Plata", "latitud": 19.803, "longitud": -70.712,
                  "tipo": "hibrido", "escena": "casa", "estado": "bien", "situacion": "como en /sistemas", "potenciaKwp": 5.9, "salud": 100, "alertas": 0, "equipoDistinto": false,
                  "socPct": "Dato", "produccionW": "Dato", "consumoW": "Dato", "hoyKwh": "Dato", "rendimiento": { "valor": 1.242, "tipo": "estimado" },
                  "chispa": [ 3806, "… 24 horas, la última al final" ], "ultimaLectura": "2026-12-26T16:00:00.000Z", "tecnico": { "id": "…", "nombre": "Daniela Demo" } } ],
  "alertas": [ { "sistemaId": "…", "sistema": "Nave Industrial Haina", "alerta": "Alerta" } ],
  "agenda": [ "VisitaResumen, por fecha" ],
  "vencimientos": { "garantias": [ { "sistemaId": "…", "sistema": "Casa Gazcue", "vence": "2027-01-15", "dias": 20, "equipoId": "…", "equipo": "Huawei SUN2000-5KTL-L1", "concepto": "Garantía de instalación" } ],
                    "mantenimientos": [ { "sistemaId": "…", "sistema": "Oficinas del Valle", "vence": "2026-11-08", "dias": -48 } ],
                    "contratos": [ { "sistemaId": "…", "sistema": "Colmado La Esquina", "vence": "2027-02-05", "dias": 41, "nombre": "Plan Cuidado (demo)" } ] },
  "cotizaciones": [ { "id": "…", "numero": "COT-DEMO-0101", "sistemaId": "…", "sistema": "Colmado La Esquina", "moneda": "DOP", "total": 17110, "estado": "enviada", "vence": "2027-01-13" } ],
  "facturas": [ { "id": "…", "numero": "FAC-DEMO-0101", "sistemaId": "…", "sistema": "Residencial Los Jardines", "moneda": "DOP", "total": 10030, "emitida": "2026-12-14" } ],
  "solicitudes": [ { "sistemaId": "…", "sistema": "Casa Costambar", "solicitud": "Solicitud" } ],
  "actividad": [ { "ts": "…", "tipo": "alerta", "sistemaId": "…", "sistema": "Colmado La Esquina", "texto": "El inversor está muy caliente" } ],
  "tecnicos": [ { "id": "…", "nombre": "Daniela Demo", "sistemas": 4, "visitas": 1, "proxima": "2027-01-04T14:00:00.000Z" } ] }
```

`estado`: `falla` > `sin_datos` (sin Link) > `sin_conexion` > `sin_datos` > `aviso` > `bien`. El técnico recibe `cotizaciones`, `facturas` y `tecnicos` en `null`. `alertas` trae 50 como mucho y `actividad` 40. Lo de hoy puede ir 30 s por detrás.

## Campos y comportamiento que cambian

- `provincia` en el sistema (lista y detalle); `costoInstalacion` en el detalle (`null` para el técnico).
- `POST /sistemas` acepta `provincia`; `PUT /sistemas/:id` acepta `provincia`, `tarifaKwh` y `costoInstalacion`. Los dos importes, solo administrador (`solo_oficina`, 403).
- **El cliente ve ahora todo lo de su sistema** (strings, celdas, temperaturas, frecuencia, contadores), también en `/ahora` y `/vivo`. Solo quedan internos `inversor.potencia` e `inversor.bus.tension` (`metricas.ts`). Cambié la prueba que esperaba lo contrario.
- **Cambio de inversor** (otro perfil, marca o serie): los contadores del anterior y del nuevo no se restan entre sí, un salto imposible tampoco se suma, se cierran las alarmas del aparato que se fue y se abre `equipo.distinto` (`info`, asunto `aviso_equipo`): «Detectamos un inversor distinto» al cliente, «El equipo detectado no es el registrado» al personal. Se cierra cuando la ficha coincide o vuelve el de antes. En `/flota`, `equipoDistinto`.
- Un apagón que se repite guarda cada episodio: `calle` y los minutos sin luz ya no cuentan el hueco entre ellos.

## Clima

- `FuenteClima` con dos versiones (`apps/api/src/clima/`): `emulador` para lo emulado y la demostración (mismas nubes y mismo reloj que la consola) y `met` para lo real. `CLIMA_FUENTE` lo fuerza.
- A MET Norway solo va la casilla de 0,1° **de las coordenadas del sistema** (no hay tabla de municipios), sin nada del cliente. Respeta `Expires`, `If-Modified-Since`, 3 h entre preguntas y 8 s de espera; si falla sirve lo último con su hora y, sin nada, ausente.
- La irradiancia la estima el servidor (sol y nubes) y se llama así.
- **MET está apagado** hasta que `CLIMA_AGENTE` lleve un contacto de la empresa: sin él no sale ninguna petición y lo real queda sin clima (ver `docs/api-cambios-04.md`).

## Demostración

`pnpm demo --sembrar` o `pnpm sembrar` (`--sin-flota` para solo las tres casas): 12 sistemas en 10 provincias, con un año de historia, cortes, agenda, cotizaciones, una factura pendiente, contratos y `tecnico2@demo.electsun.test`. La siembra tarda unos 75 s con PGlite. Los nueve de fuera no pasan por el emulador: la API les da su lectura cada 30 s mientras `MODO_DEMO`.

## Tiempos

100 sistemas, un año cada 5 minutos (10,5 millones de filas y 36 600 días; base de 2,8 GB), PostgreSQL 18 en Docker (768 MB, `fsync=off`), Legion con otros agentes trabajando. Sin red; mediana de las repeticiones tras la primera. Tamaños sin comprimir.

| Ruta | Mediana | Primera | Consultas | Tamaño |
| --- | --- | --- | --- | --- |
| `/flota`, administrador (100 sistemas) | 65 ms | 136 ms | 19 | 194 KB |
| `/flota`, técnico | 44 ms | 50 ms | 16 | 137 KB |
| `/clima` (emulador) | 4 ms | 19 ms | 2 | 14 KB |
| `/pronostico` | 54 ms | 54 ms | 19 | 5 KB |
| `/rendimiento` mes · año | 18 · 159 ms | 22 · 194 ms | 15 | 3 KB |
| `/ahorro` mes · año | 20 · 11 ms | 17 ms | 16 | 2 KB |
| `/bateria` día · año | 10 · 11 ms | 12 ms | 19 | 2 KB |
| `/calle` mes · año | 11 · 35 ms | 13 · 37 ms | 12 | 2 KB |
| `/calor` 30 · 92 días | 13 · 47 ms | 36 ms | 4 | 12 KB |
| `/series` 24 h · 30 d · 90 d de strings · 1 año | 4 · 43 · 115 · 14 ms | 7 · 37 · 114 · 15 ms | 5–10 | 12–40 KB |
| `/equipos/:id` | 4 ms | 8 ms | 10 | 3 KB |
| `/sistemas` (la lista que ya había) | **293 ms** | 331 ms | **1125** | 63 KB |

La flota hace las mismas consultas con 3 sistemas que con 100. Las pantallas de técnico y administrador deberían partir de `/flota`: la lista antigua consulta sistema por sistema.

## El sol, en un solo sitio

Nuevo `@electsun/sol` (`packages/sol`; la app lo ve como `@electsun/contratos/sol`): `posicionSol(ms, lat, lon)`, `salidaYPuesta(inicioDiaMs, lat, lon)`, `irradianciaClara`, `bajoNubes`, `enPanel`. La API ya lo usa.

Para el emulador (no lo toqué): añadir `"@electsun/sol": "workspace:*"` y en `apps/emulador/src/sol.ts` sustituir `posicionSolar` y `Sol` por

```ts
import { posicionSol } from '@electsun/sol'
export type { Sol } from '@electsun/sol'
export const posicionSolar = (t: number, lat: number, lon: number) => posicionSol(t * 1000, lat, lon)
```

`elevacion`, `azimut`, `cosZ` y `extra` salen iguales. Ineichen, Hay-Davies y la turbidez se quedan en el emulador.

La API importa además tres módulos puros del emulador (`azar`, `clima`, `tiempo`) para que el clima de la demostración sea el mismo. Si se mueven o cambian de firma, se rompe `apps/api/src/clima/emulador.ts`: convendría pasarlos a un paquete.

## Datos que las pantallas pueden pedir y no existen

| Dato | Unidad | De dónde saldría |
| --- | --- | --- |
| Índice UV con nubes | índice | MET solo da el de cielo despejado (`uvDespejado`); habría que estimarlo |
| «Qué llevar» a una visita | lista de texto | La oficina, al agendar |
| Documentos del cliente (contrato, manuales) | nombre, tipo, archivo | La oficina los sube; hoy no hay dónde guardarlos |
| Buscar un equipo por su serie (`Ctrl K`) | texto | Ruta de búsqueda; `/flota` solo permite sistemas y clientes |
| Tarifa por tramos o su historia | RD$/kWh por periodo | Hoy hay una tarifa por sistema |
