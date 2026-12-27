# API 27: el informe del cliente, por lista de lo permitido

Técnico y oficina reciben lo mismo que antes. Sin migración ni rutas nuevas.

**Qué se ve.** Cada campo de la plantilla puede llevar `cliente: true`; sin decirlo, no lo ve. Manda la plantilla **actual** del mismo `id`, también en las visitas ya guardadas. Para enseñar un campo nuevo hay que marcarlo.

Sin marcar (no le llegan): `sitio_seguro`, `cielo`, `irradiancia`, `reporte_cliente`, `foto_pantalla`, `pico_potencia`, `codigos`, `hora_correcta`, `string_voc`, `string_aislamiento`, `rotulado_ok`, `foto_bateria`, `diferencia_celdas`, `bms_comunica`, `cargas`, `trabajo_notas`, `cliente_informado`.

Lo que cambia para el cliente:

- `GET /visitas/:id`: `plantilla` trae solo sus campos, sin `ayuda`, `siCampo`, `hallazgo` ni `metrica`, y sin los pasos que quedan vacíos; `respuestas`, solo esas claves. Lo no medido llega como `{ noMedido: 'No se pudo' }` o `'No aplica'`, sin el motivo escrito.
- Averías descartadas: ni ellas, ni sus fotos, ni la respuesta que las pidió, ni las propuestas, ni su nombre en `GET /sistemas/:id/visita`.
- Una avería de un campo que no ve sí le llega, con `campo: null`; sus fotos dicen `hallazgo:<id>`.
- Fotos: las de campos visibles y las de sus averías. `GET /fotos/:id` comprueba lo mismo (404). La portada sale solo de las de tipo foto.
- Historial, galería, ficha, salud (`sinRevisar`) y puesta en marcha siguen la misma regla. La puesta en marcha cuenta solo visitas publicadas y no dice el aislamiento medido.
- `GET /visitas/:id/campo`: nuevo `piezasNombres` (`{ id: nombre }`), solo para él.
- Las lecturas del inversor del informe no cambian.

**Pendiente en la app:** poner el nombre de las piezas desde `piezasNombres` (`apps/web/src/datos/cerrada.ts`).
