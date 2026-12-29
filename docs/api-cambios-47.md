# Cambios de la API, 47: qué avisos, por sistema y por grupo

El diseño, en `docs/avisos.md`.

## Rutas

- `GET /yo/avisos/ajustes` devuelve todo lo elegido: temas y niveles, general, los míos, grupos, sistemas con regla, noche, pausa y teléfonos.
- `PUT /yo/avisos/ajustes` cambia la general, la de los míos, la noche o la pausa. Lo que no va se queda.
- `POST`, `PUT` y `DELETE /yo/avisos/grupos[/:id]`: grupos propios, 20 como mucho. Filtrar por técnico, solo la oficina.
- `GET` y `PUT /sistemas/:id/avisos`: la regla de un sistema, si es de los míos y qué llega de él.
- `POST /yo/avisos/prueba`: un aviso de prueba a mis teléfonos. Sale en la vuelta siguiente (15 s), aun de noche o en pausa.
- Callar las fallas, o dejarlas sin sonar, pide `seguro: true`; sin él, 409 `callas_lo_grave`.

## Cambia

- `POST /yo/aparatos` admite `ficha: null` (teléfono sin Firebase).
- Cada aviso trae `tema`, y `canal` es ahora `mio`, `grave`, `aviso`, `trabajo` o `silencio`. Nuevos `que`: `suelto`, `bateria`, `conexion`, `aviso` y `prueba`.
- En la respuesta, la lista de un grupo trae solo los sistemas que aún se ven, y puede venir vacía.
- El cuerpo viejo de `PUT /yo/avisos/ajustes` (`callados`) ya no vale. Ninguna app publicada lo mandaba.

## Base

Migración 0043: `avisos_ajustes`, `avisos_sistemas`, `avisos_grupos` y `avisos_grupos_sistemas`; los disparadores de `alertas` apuntan además conexión, batería, inversor suelto y lo que no es grave; `aparatos` pasa a una fila por sesión con la ficha opcional. La preferencia `avisos.callados` se traslada a la regla general y se queda guardada, sin usarse.
