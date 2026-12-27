# API: cuando no se puede entrar

Sobre `645594f`. Una ruta nueva; en las que había, solo campos de más.

| Ruta | Quién | Qué cambia |
|---|---|---|
| `POST /acceso/mirar` con `{ codigo }` | cualquiera | Nueva. `{ nombre }` si el enlace vale, sin gastarlo. Vencido, usado, anulado, inventado o de una cuenta sin acceso: el mismo 410 `enlace_vencido` |
| `POST /sesion`, `POST /acceso` | cualquiera | El 429 lleva `espera`: segundos hasta poder volver a probar |
| `GET /soporte` | cualquiera | `respaldo: { desde, copia }` si es el servidor de respaldo. Si no, el campo no viene |

- El código va en el cuerpo: en la dirección quedaría en los registros del paso de delante. No se dice el correo.
- `mirar` comparte el freno por dirección con `POST /acceso`: 30 fallos en 15 minutos entre los dos. Uno que vale no gasta cupo.
- Si la base falla al entrar, ese intento no cuenta: la app vuelve a probar sola y si no acabaría en «demasiados intentos».

## Servidor de respaldo

`RESPALDO_DESDE` y `RESPALDO_COPIA` (fechas ISO, en `.env.example`). Manda la primera: vacía, no es el de respaldo. Si `RESPALDO_COPIA` falta o no se entiende, `copia` es nula y la app dice «Puede faltar lo último».

`/soporte` no pide sesión, así que cualquiera que lo mire ve esas dos horas. La app solo lo enseña a la gente de Electsun.

## Qué cuenta como caído

La app trata como «Electsun no responde» un 502, 503, 504, 520 a 530, un 5xx sin nuestro JSON y una página en vez de datos. El de respaldo, mientras espera, puede contestar 503 con cualquier cuerpo. Un 500 nuestro en una sola petición no apaga la app: esa parte dice «No se pudo cargar».

## `fuera.html`

Lleva un guion dentro. `cabeceras.ts` suma su huella a la de `index.html`, así que vale con la política de siempre. Si la sirve otro programa, tiene que mandar esa huella en `script-src` y permitir `connect-src 'self'`. Conviene servirla con 503 y `cache-control: no-store`: pregunta a `/api/yo` cada 20 a 24 s y recarga con 200 o 401.
