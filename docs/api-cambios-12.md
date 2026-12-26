# API, entrega 12: lo que quedaba de la 09

Migración `0015_registro_y_preferencias`: tablas `registro` y `preferencias`. Migración `0016_seguimiento_y_averias`: tabla `averias` y, en las cotizaciones, si se entregó y si se abrió.

| Ruta | Quién | Qué |
|---|---|---|
| `GET /flota/rendimiento?dias=15` | todos, cada uno lo suyo | Cada sistema, día a día (1 a 31 días, hasta ayer) |
| `DELETE /facturas/:id/pago` | oficina | El cobro vuelve a quedar pendiente |
| `DELETE /solicitudes/:id/atender` | oficina y técnico | La solicitud se abre como estaba |
| `DELETE /cotizaciones/:id/enviar` | oficina | La cotización vuelve a como estaba antes de enviarla |
| `POST /cotizaciones/:id/enviar` `{ "vence": "2027-01-15" }` | oficina | Envía un borrador o reenvía una vencida |
| `POST /cotizaciones/:id/vista` | el cliente de esa cotización | La acaba de abrir. Repetirlo no cambia la primera vez |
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
- Al quitar «averiado» queda guardado desde cuándo y hasta cuándo lo estuvo (tabla `averias`). Esos días tampoco cuentan en `/flota`, en el rendimiento de cada sistema ni en la producción de la salud. Si por eso no quedan días para comparar, el motivo es `averiado`. De lo quitado antes de esta versión no hay fechas.

## Deshacer

Durante 24 horas y una sola vez; después, 409 `fuera_de_plazo`. Lo hecho antes de esta versión tampoco se deshace.

- **Una cotización** se retira hasta que el cliente la abre (409 `ya_vista`) o contesta (409 `respondida`). Si ya le había llegado, el historial lo dice. Una vencida que se reenvió vuelve a ser la vencida de antes, con su plazo.
- **Una solicitud** que cerró una visita no se abre por aquí.
- Queda guardado quién hizo y quién deshizo. En el historial del sistema lo ve la oficina; el técnico, solo lo de las solicitudes; el cliente, nada.

## Entregada y vista

La oficina recibe `seguimiento` en cada cotización: en las listas, en las del sistema y en su ficha. Al cliente y al técnico no les llega.

- `entregada`: la primera vez que salió en una respuesta de la app del cliente. **No dice que la abriera.**
- `vista`: la primera vez que la abrió. La app llama a `POST /cotizaciones/:id/vista` al abrirla; **mientras no lo haga, ninguna sale vista** y todas se pueden retirar en sus 24 horas. Un borrador, una retirada o una ajena contestan 404.
- `seguimiento: null`: es un borrador, o se envió antes de esta versión y no se sabe. Esas no se retiran.

## Enviar

Solo un borrador o una vencida; si no, 409 `no_se_envia`. Si es de un hallazgo que ya tiene otra cotización en curso o está resuelto, 409 `ya_cotizado`. Los importes y la cobertura son los que tenía: no se vuelven a calcular.

## Preferencias

Un objeto de hasta 8 KB por clave (413 si pasa) y hasta 50 claves por cuenta. La clave empieza por letra y admite letras, números, punto y guiones. El servidor no mira lo que hay dentro. Gana lo último que se guarda.
