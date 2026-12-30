# Cambios de la API: el reloj

Un reloj entra con un código de 6 cifras que su dueño confirma desde el teléfono. Su sesión solo lee.

## Rutas

| Ruta | Quién | Entrada → salida |
|---|---|---|
| `POST /reloj/pide` | sin sesión | `{nombre}` → `{codigo, secreto, vence}` |
| `POST /reloj/recoge` | sin sesión | `{secreto}` → `{estado:'espera'}` o `{estado:'listo', sesion}` |
| `GET /yo/relojes` | todos | `[{id, nombre, desde, visto}]`, el más nuevo primero |
| `POST /yo/relojes/mirar` | todos | `{codigo}` → `{nombre}`, sin gastarlo |
| `POST /yo/relojes` | todos | `{codigo}` → la fila del reloj |
| `DELETE /yo/relojes/:reloj` | todos | null; el de otro, 404 |

## Para la app del reloj

- `pide` y `recoge` van **sin** `Authorization`: con un token viejo de reloj contestan 403.
- Preguntar `recoge` cada 3 s. Si la respuesta se pierde, repetir: da la misma sesión.
- 410 `codigo_vencido`: pedir otro código. 429 `demasiados_intentos`: esperar `espera` segundos.
- `sesion.vence` se va alargando en el servidor: no darla por caducada en el reloj. Solo un 401 la cierra.

## La sesión de un reloj

- Cualquier cosa que no sea GET contesta 403 `solo_lectura`, menos `DELETE /sesion`. Pedir «ver como» es 403 `no_puedes_ver_asi`.
- Dura 90 días desde el último uso. La de los teléfonos sigue en 30 desde que se abre.
- Muere al quitar el acceso, cambiar la clave o el papel, borrar la cuenta o quitar el reloj.
- Cinco por cuenta: al vincular el sexto sale el que lleva más sin usarse.
- Lo que lee no marca las cotizaciones como entregadas. Tampoco cuando se lo trae el teléfono con su propia sesión: lo dice con la cabecera `para-reloj: 1`.

## Cómo entra, y la respuesta perdida

La sesión se abre al recoger. El token es `HMAC(sal, secreto)`: la sal está en la base y el secreto solo en el reloj, así que repetir `recoge` devuelve el mismo sin haberlo guardado, y dos a la vez abren una sola sesión. La sal se borra con el primer uso del token o a los 10 minutos.

Si antes de que el reloj recoja se cierra la sesión del teléfono que lo confirmó, no entra: hay que repetir.

## Límites

- Códigos fallados (`mirar` y vincular): 10 por cuenta y 30 por IP cada 15 minutos.
- `pide`: 20 por IP cada 10 minutos. `recoge`: 150 por IP cada minuto.

## Base

Migración 0044: cuatro columnas en `sesiones` (`reloj`, `reloj_nombre`, `reloj_desde`, `reloj_visto`, nulas en las demás) y la tabla `relojes_pedidos`. No toca datos. Van en las copias como lo demás: restaurar sin sesiones también desvincula los relojes.
