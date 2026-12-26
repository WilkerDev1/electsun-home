# API, entrega 11b: el modo visita

Migración `0013_campo_de_la_visita`: una tabla nueva y la hoja de las visitas sin enviar. No toca respuestas, ni visitas enviadas o cerradas.

## «No revisado», con su motivo

Los campos de la hoja con `noRevisado: true` admiten `{ "noMedido": "No era seguro" }`, la misma respuesta que ya usaban los números. El motivo es obligatorio, de hasta 300 letras.

- No cuenta como bien ni como mal: no pide foto ni nota, no crea hallazgo y no entra en la salud. En el informe sale ausente con su motivo.
- `Visita.porRevisar`: lo que las visitas anteriores dejaron sin revisar o sin medir y nadie ha contestado después, con su motivo, su fecha y su visita. Nulo en las cerradas y para el cliente.
- `Salud.ultimaVisita.sinRevisar`: los nombres de lo que quedó sin mirar en la última.
- El motivo «No aplica» (`NO_APLICA`, en `@electsun/contratos/visita`) no deja nada pendiente. Las fotos tampoco: la próxima visita hace las suyas.

La hoja pasa a la versión 2. Lo admiten:

| Por qué no se puede mirar | Campos |
|---|---|
| Sin cortar la corriente | `terminales_ok`, `bornes_ok`, `reapriete_hecho`, `breakers_ok`, `sobretension_ok`, `tierra_ok`, `sin_puntos_calientes`, `rotulado_ok`, `antes_tablero` (foto) |
| Sin subir al techo | `suciedad`, `sombras`, `sin_danos`, `estructura_firme`, `techo_sellado`, `cables_ok`, `antes_paneles` y `despues_paneles` (fotos) |
| Inversor apagado o sin acceso | `sin_fallas`, `hora_correcta`, `sin_ruido_olor`, `ventilacion_libre`, `monitoreo_en_linea`, `bms_comunica`, `antiisla_ok`, `respaldo_ok`, `foto_pantalla` |
| Batería sin acceso | `sin_deformacion`, `ambiente_ok`, `foto_bateria` |

En una foto, el motivo va en `PUT /visitas/:id/respuestas` con la clave de la foto. No lo admite lo que el técnico sabe seguro: `sitio_seguro`, `limpieza_hecha`, `prueba_hecha`, `queda_operando`, `cliente_informado`, `proxima_visita` y el resumen. Tampoco las fotos `antes_inversor` y `despues_equipos`.

## Lo anotado fuera de la hoja

`PUT /visitas/:id/campo`, con solo lo que cambia:

```json
{ "hecho": "2026-12-26T14:05:00.000Z", "paso": "tablero",
  "corte": { "abierto": { "dc": "…" }, "esperaMin": 5, "pruebas": { "p1": { "q": "mide", "en": "s0", "v": 0.4, "cuando": "…" } } },
  "notas": { "tablero": "Falta una tapa" }, "manos": { "tablero": ["M1 1L20 20"] }, "marcas": { "<foto>": ["M5 5L9 9"] },
  "piezas": { "mc4": 2 }, "propuestas": { "a1": { "tipo": "mejora", "que": "Protector", "n": 1, "por": "No tiene" } },
  "firma": { "trazos": ["…"], "nombre": "…", "cuando": "…" } }
```

Contesta `{ guardadas, atrasadas, ocupa, tope }`. Todo lo guardado, en `GET /visitas/:id/campo`; no va en `GET /visitas/:id` porque los dibujos pesan.

- **Cada clave va por su cuenta** (`notas.tablero`, `corte.abierto.dc`). Lo que no viene no se toca; nulo lo quita.
- **`hecho` es cuándo se anotó**, no cuándo se mandó. Si ese dato ya tiene algo más nuevo, se queda lo nuevo y la clave sale en `atrasadas`. Una hora adelantada cuenta como la del servidor.
- **Repetir** da lo mismo y contesta bien, también con la visita ya enviada. Algo nuevo en una enviada: 409 `enviada` (la oficina sí puede). En una cerrada: 409 `bloqueada`.
- **Las pruebas del multímetro** van por identificador, no en lista: dos aparatos suman las suyas. `sesion` dice desde qué entrada se midió; que un cero medido en otro aparato o en otra entrada no abra los bornes sigue siendo cosa de la app.
- **Marcas:** por el `id` de la foto o por el `clienteId` con que se subió; se guardan por el `id`. La foto sale antes en la cola. Si no existe, 400 `campo_desconocido` con la clave en `faltan`. Al borrar la foto se van.
- **Topes:** 200 KB por dato (413 `dato_grande`, con la clave), 2 MB y 600 claves por visita (413 `visita_llena`), 1 MB por petición. Un trazo solo admite órdenes y números de SVG.
- **Quién:** escribe el técnico de la visita, quien lo acompaña o la oficina; otro técnico del sistema, 403 `no_es_tu_visita`; ajeno, 404.
- **El cliente** lee con la misma regla que las fotos, solo la visita publicada: firma, marcas en las fotos, piezas, propuestas y por qué quedó apagado. No le llegan las notas, ni escritas ni a mano, el corte ni el paso.
- Guardar solo `paso` no empieza la visita; lo demás sí, como una respuesta.

Una propuesta guardada aquí no se puede cotizar: para eso tiene que ir también como hallazgo (`POST /visitas/:id/hallazgos`, tipo `mejora` o `expansion`, con el mismo identificador en `clienteId` si es un UUID).

La duración extra, por qué no se pudo seguir y qué aparato se usa no están aquí: `preparacion` y `no-puedo` llevan los dos primeros.
