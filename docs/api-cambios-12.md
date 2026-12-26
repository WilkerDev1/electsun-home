# API, entrega 12: lo que quedaba de la 09

Migración `0015_registro_y_preferencias`: tablas `registro` y `preferencias`, y `cotizaciones.vista`. Las cotizaciones que ya estaban enviadas se dan por vistas, porque no se sabe.

| Ruta | Quién | Qué |
|---|---|---|
| `GET /flota/rendimiento?dias=15` | todos, cada uno lo suyo | Cada sistema, día a día (1 a 31 días, hasta ayer) |
| `DELETE /facturas/:id/pago` | oficina | El cobro vuelve a quedar pendiente |
| `DELETE /solicitudes/:id/atender` | oficina y técnico | La solicitud se abre como estaba |
| `DELETE /cotizaciones/:id/enviar` | oficina | La cotización vuelve a como estaba antes de enviarla |
| `POST /cotizaciones/:id/enviar` `{ "vence": "2027-01-15" }` | oficina | Envía un borrador o reenvía una vencida |
| `GET /yo/preferencias` | todos | Un objeto con todas, por clave |
| `PUT /yo/preferencias/:clave` | todos | Sustituye esa clave |

`GET /soporte`, sin sesión, trae además `demo`: si ese servidor deja entrar como un rol de demostración.

## Rendimiento día a día

```json
{ "dias": ["2026-12-24", "2026-12-25"],
  "sistemas": [ { "sistemaId": "…", "kwh": [21.4, 9.1], "esperadoKwh": [23.5, 23.5], "rinde": [0.911, null], "sinMedir": [null, "bateria_llena"], "supuesto": [] } ] }
```

- Las cuatro listas van en el orden de `dias`. `rinde` es nulo justo cuando `sinMedir` dice por qué. Hoy no entra: va a medias.
- `averia`: marcado como averiado, o con una falla grave del equipo durante al menos una hora de sol.
- `sin_datos`: no llegó nada, o menos del 80 % del día. En ese caso `kwh` lleva lo que llegó.
- `bateria_llena`: sin sitio donde meter la energía. `sin_potencia`: no están anotados sus paneles.
- Al quitar «averiado» no queda guardado desde cuándo lo estuvo: esos días pasan a medirse, salvo que hubiera un aviso grave.

## Deshacer

Durante 24 horas y una sola vez; después, 409 `fuera_de_plazo`. Lo hecho antes de esta versión tampoco se deshace.

- **Una cotización** no se retira si el cliente ya la vio (409 `ya_vista`) o contestó (409 `respondida`). Cuenta como vista en cuanto le llega en cualquier pantalla, aunque no la abra. Una vencida que se reenvió vuelve a ser la vencida de antes, con su plazo.
- **Una solicitud** que cerró una visita no se abre por aquí.
- Queda guardado quién hizo y quién deshizo. En el historial del sistema lo ve la oficina; el técnico, solo lo de las solicitudes; el cliente, nada.

## Enviar

Solo un borrador o una vencida; si no, 409 `no_se_envia`. Si es de un hallazgo que ya tiene otra cotización en curso o está resuelto, 409 `ya_cotizado`. Los importes y la cobertura son los que tenía: no se vuelven a calcular.

## Preferencias

Un objeto de hasta 8 KB por clave (413 si pasa) y hasta 50 claves por cuenta. La clave empieza por letra y admite letras, números, punto y guiones. El servidor no mira lo que hay dentro. Gana lo último que se guarda.
