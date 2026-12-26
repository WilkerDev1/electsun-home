# API, entrega 11a: las curvas de cerca

Sin migración. Una ruta nueva; `/series` sigue igual.

`GET /sistemas/:id/series/detalle?claves=pv.potencia,red.tension&desde=…&hasta=…&puntos=400`

- `desde` es obligatorio; sin `hasta`, hasta ahora. De 1 a 8 claves y 48 h como mucho: para más ancho está `/series`.
- `puntos`: el tope por curva, de 20 a 2000. Si no se dice, 400.
- La ve cada rol como `/series`: al cliente no le llega la tensión del bus.

```json
{ "desde": "…", "hasta": "…", "origen": "real", "fuente": "lecturas",
  "guardado": { "lecturas": { "dias": 3, "desde": "2026-12-24T11:02:10.000Z" }, "tramos": { "dias": 400, "desde": "…" } },
  "series": [{ "clave": "pv.potencia", "etiqueta": "Producción solar", "unidad": "W", "motivo": null,
    "pasoS": 60, "agrupada": true, "t": [0, 60, 120, 300], "valores": [2100, 2140, null, 1980],
    "minimos": [2080, 900, null, 1950], "maximos": [2130, 2900, null, 2010], "min": 900, "max": 2900 }] }
```

## Cómo se pinta

- Une cada punto con el siguiente y corta donde `valores` es nulo. Un nulo marca dónde empieza un hueco; termina en el punto que sigue.
- **Cada curva lleva sus instantes** (`t`, en segundos desde `desde`): el Link no lee todo al mismo ritmo, y con unos instantes comunes lo que se lee cada minuto saldría roto.
- `agrupada: false`: cada punto es un dato guardado, con su hora. Pasa cuando caben en `puntos`.
- `agrupada: true`: `pasoS` es el tramo (5, 10, 15, 30 s; 1, 2, 5, 10, 15, 30, 60 min), con `minimos` y `maximos` de lo leído. Un pico de una sola lectura sigue ahí aunque se mire el día entero.
- Los tramos caen siempre en el mismo sitio: al mover la ventana la curva no tiembla.
- Es un hueco si faltan al menos dos lecturas seguidas. En un apagón, la tensión de la calle es un hueco, no un cero.

## Hasta dónde se puede acercar

**Las lecturas crudas se guardan 3 días** (`RETENCION_CRUDO_DIAS`); las medias de cinco minutos, 400, y las que no son potencia, carga ni tensión de la calle, 90. `guardado` dice los días y lo más antiguo que queda de ese sistema.

Si una parte del rango es anterior a `guardado.lecturas.desde`, `fuente` es `tramos`: toda la curva va en medias de cinco minutos, sin picos. Ahí la app no debería ofrecer acercarse más.

## Lo que cuesta

Con lecturas cada 5 s de 47 claves, en PostgreSQL:

| Rango | 1 clave | 6 claves |
|---|---|---|
| 1 h | 47 ms | 23 ms, 44 KB |
| 24 h | 71 ms | 174 ms, 39 KB |
| 47 h | 159 ms | 410 ms, 38 KB |

Cada día de crudos a ese ritmo son unos 36 MB por sistema. Guardar 30 días en vez de 3 sería alrededor de 1 GB por sistema.
