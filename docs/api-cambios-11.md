# API, entrega 11: los clientes

Migración `0014_clientes`: tabla `contactos`, columnas nuevas en `clientes`, `usuarios` y `cotizaciones`, y una cotización puede ser de un cliente en vez de un sistema. No cambia ningún dato que ya hubiera.

## Rutas

| Ruta | Quién | Qué |
|---|---|---|
| `GET /clientes/:id` | oficina y técnico | Todo lo suyo en una respuesta |
| `POST /clientes` | oficina | Anotar a quien aún no tiene sistema |
| `PUT /clientes/:id` | oficina | Nombre, desde cuándo y contactos |
| `POST /clientes/:id/acceso` | oficina | Enlace para poner su clave, tenga o no sistema |
| `POST /clientes/:id/cotizaciones` | oficina | Cotizar sin hallazgo, con sistema o sin él |
| `POST /cotizaciones/:id/dicho` | oficina y el cliente | La respuesta a una cotización sin sistema |
| `PUT /cotizaciones/:id/sistema` | oficina | Ya tiene sistema: la cotización pasa a él |
| `GET /listas/cotizaciones/todas` | oficina y el cliente | La lista de siempre más las que no tienen sistema |

El técnico ve los clientes de los sistemas que atiende, solo con esos sistemas y sin importes (`debe`, `cobros`, `facturas` y `cotizaciones`, nulos). Lo de otro contesta 404.

## Contactos

`PUT /clientes/:id` con `contactos` recibe **la lista entera**: el que falte se quita. El primero es el principal, y su `id` es el del cliente. Cada uno tiene nombre, `que` (para qué se le llama), teléfono, correo y, si atiende en una sola casa, `sistemaId`.

- El que ya había es el principal, sin tocar nada.
- El correo del principal es con el que se entra a la app. **Poner de principal a otra persona con otro correo cierra las sesiones y borra la clave de la de antes:** hay que invitarla. Corregirle el correo a la misma persona no le quita la clave.
- No se puede dejar sin correo a quien ya entra (409 `correo_de_cuenta`), ni usar uno de otro cliente (`correo_de_otro_cliente`) o del equipo (`correo_de_equipo`).

## Acceso a la app

`acceso.estado`: `entra` (puso su clave), `invitado` (tiene un enlace sin usar, aunque haya vencido) o `sin`. Trae el correo, el enlace con su fecha y si venció, y `ultimaEntrada`: la última vez que usó la app, con una hora de margen. Nula en quien entró antes de esta versión y no ha vuelto.

## `/listas/clientes`

Cada fila trae además `contacto`, `acceso`, `ultimaVisita`, `esperaDesde`, `debe` (una entrada por moneda, con la fecha de su factura más vieja), `planes` (`vigentes` de `de`) y `desde`. Filtros nuevos: `acceso`, `debeDias` y `sinPlan`. Se ordena por todo ello y sale en el CSV.

- **Ahora salen los clientes sin sistema.** En la demostración son 13, no 12.
- La búsqueda encuentra también a los contactos.
- `desde` es lo anotado o, si es antes, la primera instalación.

Las listas de visitas, cotizaciones, facturas y solicitudes admiten `cliente=`. También estrecha las opciones de los demás filtros.

## Cotizar a quien no tiene sistema

La cotización lleva `clienteId` y `sistemaId` nulo. No aparece en las rutas de siempre, que siguen teniendo `sistemaId` obligatorio: solo en `/listas/cotizaciones/todas` y en la ficha del cliente.

1. La oficina cotiza y se responde en `/dicho`. Aceptarla no crea el cobro todavía.
2. `POST /sistemas` con `clienteId` da de alta el sistema a ese cliente.
3. `PUT /cotizaciones/:id/sistema` la pasa al sistema y, si estaba aceptada, crea el cobro. Repetirlo no cobra dos veces.

Una cotización sin hallazgo no entra sola en lo que la agenda propone: la visita de instalación se pone a mano.

## La ficha

`GET /clientes/:id` trae contactos, acceso, sistemas con su estado, alertas, vencimientos, visitas, cotizaciones, facturas, solicitudes, cobros y lo que debe. Las listas van con las últimas 100 y `totales` dice cuántas hay; de las facturas van siempre todas las que debe. Cuesta las mismas consultas con un sistema que con ocho, y hay prueba.

## Lecturas del inversor

La celda más alta, la más baja y la temperatura de la batería salen como `medido`. `cargaCalculada` pasa a `false` si el equipo cuenta su consumo (`energia.hoy.carga`). El perfil del WeCo XTS no da esa clave, así que con él sigue en `true`.
