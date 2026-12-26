# API 16: guardar la instalación

Migración `0021`: tablas `cambios_instalacion`, `dibujos` y `lecturas_medidor`; `fotos` admite las de una pieza; en `sistemas`, `red_puesta` y `creado_por`; en `visitas`, `sin_resolver`. No escribe nada en ningún equipo. Ningún dato nuevo es un paso de corte ni dice que algo sea seguro.

## Cómo está guardada

- **Se guardan los cambios, no el resultado.** Cada anotación es una fila con su identificador, quién y cuándo, puestos por el aparato. La instalación se rehace al leerla: plantilla sacada de la ficha, más los cambios en el orden en que se hicieron. Por eso da igual en qué orden lleguen, y repetir uno no lo duplica.
- **Vale lo último que se hizo, campo a campo.** Uno anota el calibre y otro el largo del mismo cable sin señal: quedan los dos.
- **Las formas son las de `@electsun/instalacion`.** Una prueba compara los tipos del contrato con los del paquete.
- **Lo deducido no se guarda**, y lo que nadie anotó llega ausente. Ningún amperaje ni calibre sale de una fórmula.
- **La ficha manda en lo suyo.** Equipos, strings, tipo, voltaje y fases se cambian desde aquí o desde donde siempre, y es el mismo dato. Lo anotado en `circuito` se ve en el cable o la pieza que le toca, y al revés.

## Rutas

Todas bajo `/sistemas/:id/instalacion`.

| Ruta | Para qué | Quién |
|---|---|---|
| `GET` | Todo junto | Oficina, su técnico, su cliente |
| `POST /cambios` | De 1 a 300 cambios sueltos. Es la que sirve sin señal | Oficina y técnico |
| `PUT` | La instalación entera, con la `version` que se leyó | Oficina y técnico |
| `GET /cambios` | Los últimos 500, con lo que decía antes | Oficina y técnico |
| `PUT /dibujo` | Dónde va cada pieza, en `alta` o `ancha` | Todos; el cliente, el suyo |
| `POST /fotos` | Foto de una pieza. Se quita en `DELETE /fotos/:id` | Oficina y técnico |
| `POST /lecturas` | Lo que marca el medidor | Oficina y técnico |

### Al leer

- `deducida`: nadie la ha tocado, sale entera de la ficha. `anotado` en cada pieza y cable: quién y cuándo; nulo, la puso la plantilla.
- `como`: el tipo, si toda la casa va por el inversor, generador, bypass y pinza. Nulo: nadie lo ha dicho y se dibuja lo normal.
- `faltan.ficha` y `faltan.piezas`: qué falta y qué se gana al anotarlo.
- `sueltos`: lo que se guardó y no se ve, con el porqué. Por ejemplo, el calibre de un cable que otro quitó. Se enseña para que nadie crea que se perdió.
- **Al cliente no le llegan** `faltan`, `sueltos` ni las fotos de placa, que enseñan series.
- La reserva de batería no está aquí: sigue en `Sistema`.

### Los cambios

`pieza`, `cable`, `servicio`, `como`, `insertar` (en medio de un cable), `armar` (colgar algo o recablear), `quitar`, `deshacer`, y los de la ficha: `equipo`, `quitar_equipo`, `string`, `quitar_string`.

- Todos llevan `id` y `cuando` del aparato. Un reloj adelantado cuenta como ahora.
- Nulo borra un dato. `datos` vacío: alguien lo miró y está como se ve.
- La respuesta trae la instalación y `rechazados`: los que no se guardaron y repetirlos no sirve. Se quitan de la cola.
- `quitar_equipo` es para uno puesto por error. Si estuvo en una visita no se quita y sale en `sueltos`: eso es un cambio de equipo.

### Dos personas a la vez

- Con `PUT`, la segunda recibe `409 cambio` y no pisa nada. Se vuelve a leer y se decide.
- Con `POST /cambios` no hay choque: gana lo último de cada campo, y lo de antes queda en `GET /cambios`.

## Crear a medias

- `POST /sistemas` acepta `equipos` vacío, un `id` puesto por el aparato (también en equipos y strings) y `cambios`, con lo anotado en el mismo alta.
- Un equipo del que solo se sabe que está va en `cambios` como `equipo`, con `tipo` y sin modelo. No se le pone potencia.
- Repetir el alta devuelve el mismo sistema. Si ya es de otro técnico, `409 ya_creado`: está hecha y no hay que repetirla.
- Vincular el Link después no toca nada de lo anotado.
- Cambiar el inversor en una visita deja sus cables como estaban.
- **El alta tiene que llegar antes que lo demás**, o llevarlo en `cambios`. Un cambio de un sistema que aún no existe recibe `404`, y hay que reintentarlo.

## Medidor

- Las lecturas no se corrigen: se manda otra con `enLugarDe`, y la vieja se sigue viendo.
- `medidor.comparaciones`, entre cada dos seguidas: `real` (lo que dice el medidor), `visto` (lo mismo según el inversor) y `fuera` (la diferencia). Con las dos cifras anotadas, `real` es lo comprado menos lo entregado y puede ser negativo; con una, lo comprado. Si falta historia en medio, falta el número y dice por qué.
- `medidor.marca`: lo que debería marcar ahora.
- La foto se sube aparte con `que: 'medidor'` y `lecturaId`.

## Quien estuvo y ya no la atiende

El técnico que empezó una visita en esa casa en los últimos 7 días puede mandar lo que anotó sin señal **aquel día**: cambios, fotos y lecturas. No ve la casa: `instalacion` vuelve nula.

## Visitas puestas a mano

Una visita creada a mano sigue por agendar si el técnico la cerró sin resolver y la oficina no la dio por resuelta. Solo las cerradas desde esta versión: de las anteriores no se sabe.

## De los paneles a la casa

Si el equipo cuenta lo que va de los paneles a la casa hoy (`crudo.energia.hoy.autoconsumoKwh`, los WeCo XTS), `origenConsumo` y `destinoSolar` usan ese número en vez de deducirlo. El resto se reparte entre batería y calle sin pasar de lo que dio cada una.

- El total de siempre no se usa.
- `crudo.pv.aCasa.potencia` tampoco: se lee despacio, y mezclarla con las potencias rápidas de cada tramo daría repartos que no cuadran.
- Los días ya guardados no cambian.

## Lo que choca con `docs/instalacion.md`

| Dice | Hay | Qué se hizo |
|---|---|---|
| «Conductores» en el cable | El paquete solo tiene `porPolo`, que es otra cosa | `conductores` se queda en `ficha.circuito` |
| Buscar los sistemas a los que les falta algo | Mirarlo en cada casa cuesta decenas de milisegundos | No hay filtro en la lista. Haría falta guardar el resultado |
| Oficina: «cliente, sitio en el mapa» | Latitud y longitud son obligatorias | Se quedan obligatorias: el clima y el pronóstico salen de ahí |
| Servicio 120/240, 120/208 o 277/480 | La red de la ficha admite otras, como 127/220 | Llegan como `voltaje: null`; la ficha conserva la suya |

Además, un híbrido sin batería sale con la batería por anotar: nadie puede decir todavía «no lleva».

## Para la app

- `EntradaSistema.equipos` puede ir vacío. Las 7 rutas nuevas están en `POR_ADOPTAR`.
- Para lo hecho sin señal, `POST /cambios`; `PUT` es para guardar con la pantalla delante.
- La demo hay que volver a sembrarla para ver una instalación anotada.
