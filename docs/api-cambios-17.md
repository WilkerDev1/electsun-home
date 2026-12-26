# API 17: el reparto de la energía, lo leído de la calle, el dibujo del montaje y tres visitas por validar

Base `04af384`. Una migración (0022, una columna que admite nulo) y campos nuevos opcionales en tres respuestas. Sin rutas nuevas.

## De los paneles a la casa se vuelve a deducir

`crudo.energia.hoy.autoconsumoKwh` ya no entra en `origenConsumo` ni en `destinoSolar`. Se sigue guardando en cada tramo.
Lo que la API 16 sumó con él se corrige solo en el día de hoy y, hasta las dos de la tarde, en el de ayer.

## `historia.repartoEnergia`

De dónde vino y adónde fue toda la energía del periodo, en kWh:

| | casa | bateria | calle | resto |
|---|---|---|---|---|
| `sol` | ✓ | ✓ | ✓ | ✓ |
| `calle` | ✓ | ✓ | | ✓ |
| `bateria` | ✓ | | ✓ | ✓ |
| `sinOrigen` | ✓ | ✓ | ✓ | |

- Cada fila suma lo que dio ese origen (`pv`, `importada`, `descargaBateria`). Cada columna, lo que recibió ese destino (`carga`, `cargaBateria`, `exportada`).
- `resto`: entró y no aparece. `sinOrigen`: salió más de lo que entró. Los contadores no cuadran entre sí al vatio, y la diferencia se enseña en vez de repartirse.
- `diasFuera`: días con datos a los que les falta alguno de los seis totales. Con 0, las sumas son las de `totales`.
- `destinoSolar` es la fila `sol` de la misma cuenta. `origenConsumo.red` coincide con `calle.casa`.
- Si la batería entregó a la calle y le faltaba sol, lo entregado se le apunta a ella. Cambia `destinoSolar` solo en esos días.

De la calle a la batería se usa el contador del equipo si existe: `crudo.energia.hoy.cargaAC`, de los LuxPower. Se guarda por día en
`diarios.bateria_de_calle`; sin él, se deduce. Cuando lo hay, lo comprado que fue a la batería tampoco se le apunta a la casa.

`crudo.energia.hoy.cargaCalle` de los WeCo no sirve para esto: es lo que consume lo conectado del lado de la calle.

## `/sistemas/:id/calle`

- `leidas`: `horas` leídas, `de` cuántas lleva el periodo, y `diasSinTramos`, los días con totales de los que no se guarda a qué horas se leyó.
- En cada punto, `horasLeidas` y `leido`, los ratos seguidos `{ desde, hasta }`. Vacía si no se leyó nada.
- `leido` falta en `anio`, donde cada punto es un mes. Los dos faltan en un día sin tramos: no se sabe.
- Un equipo que duerme de noche sale sin leer a esas horas.

## El dibujo del montaje

`PUT /sistemas/:id/instalacion/dibujo` admite `forma: 'montaje'`. `dibujo.montaje` y `dibujo.propio.montaje` van siempre en la respuesta.
Cada forma guarda sus posiciones, y la del cliente sigue sin tocar la del técnico.

## La siembra: las tres visitas

Todo inventado.

| Casa | Qué se ve |
|---|---|
| Finca El Limón (Daniela) | Mantenimiento de hoy: completo, resuelto, con fotos y firma |
| Edificio Río Dulce (Rafael) | Reparación de ayer. El panel roto quedó, el breaker de la azotea no, con la nota de lo que falta. La avería sigue pendiente y hay un cambio de panel |
| Casa Costambar (Daniela) | Hecha ayer sin señal, después de que la oficina la cancelara. Faltan los terminales y la foto de los equipos |

- Se siembran llamando a las mismas funciones que usa la app (empezar, contestar, enviar, cancelar), cada paso con la hora en que habría pasado. Las fotos se guardan directamente.
- Van con la flota: con `--sin-flota` no salen. «Ayer» pasa al sábado si fue domingo.
- Al volver a sembrar salen otra vez las tres, con los mismos identificadores, aunque se hayan validado.

## Corregido en lo que ya se sembraba

| Contradicción | Ahora |
|---|---|
| La nave de Haina tenía su solicitud «por atender» con la visita de esa misma falla puesta para hoy | En marcha, con su aviso y su visita |
| La solicitud de Bávaro iba con la visita y sin el aviso que la causó | Enlazada también con el aviso |
| La malla contra aves de Arroyo Hondo constaba pagada y puesta sin ninguna visita | Una reparación cerrada el 20 de octubre |
| Santiago debía un «Mantenimiento preventivo» que su contrato cubre y que nadie hizo en esa fecha | El mismo cobro, por un informe para el seguro |
| Las fotos de visitas de la flota y de las piezas se quedaban en el disco al volver a sembrar | Se borran con su casa |

A Finca El Limón le toca hoy el mantenimiento: su última revisión pasa de hace 87 días a hace 183.

## Sin tocar

Las revisiones viejas de la flota siguen cerradas solo con su resumen, sin hoja ni fotos.
