# API: contar un problema desde la app

Sobre `bcc1984`. Rutas nuevas; las que había no cambian.

| Ruta | Quién | Qué hace |
|---|---|---|
| `POST /problemas` | técnico, oficina, administrador | Formulario: `datos` (JSON, `NuevoProblema`) y `archivo` si hay foto. Contesta `{ id }` |
| `GET /problemas?estado=abiertos\|arreglados&pagina=&porPagina=` | oficina, administrador | De lo último a lo más viejo, con `totalFilas` y `quedan` (los abiertos) |
| `PUT /problemas/:problema` con `{ arreglado }` | oficina, administrador | Marcar o deshacer. Marcado dos veces, queda quien fue primero |
| `GET /problemas/:id/foto` | oficina, administrador | La foto. A los demás, 404 |

## `POST /problemas`

- `clienteId` es la llave y el `id`: repetirlo contesta 200 y no apunta nada más, ni gasta cupo. El de otra persona da 409 `ya_existe`.
- 20 por persona y hora. El siguiente da 429 `demasiados_problemas`; la app lo guarda y lo manda más tarde.
- Topes: `texto` 2000, `pantalla` 200 (sin `?` ni `#`), `agente` 300, `version` 40, 20 errores de 200, `datos` 30 000 en total. La foto, los de las demás fotos, y se guarda recodificada.
- Una `cuando` futura cuenta como «ahora».
- De los errores solo viaja qué se pidió (método y ruta con sus `:id` sin rellenar) y el código, o qué dijo el programa ya recortado. Nunca cuerpos.

## Base y copias

Migración `0034_problemas`: tabla `problemas`. Las fotos van en `datos/problemas/`, y `scripts/copia.ts` las mete en la copia.
