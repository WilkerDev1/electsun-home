# API 38: la oficina hace todo menos dar y quitar accesos

Migración 0033: `usuarios.da_accesos` (sí o no). Se enciende en las cuentas `administrador` que ya había, con acceso o sin él, y en las que crea `pnpm cuenta`. Las nuevas nacen apagadas.

No hay un rol nuevo: sigue siendo `administrador`. En pantalla:

| `rol` | `daAccesos` | Se llama |
| --- | --- | --- |
| `administrador` | sí | Administrador |
| `administrador` | no | Oficina |
| `tecnico` | (siempre no) | Técnico |

## Cambios en las rutas
| Qué | Cómo |
| --- | --- |
| `CuentaEquipo` | Trae `daAccesos`. |
| `POST /cuentas` | Admite `daAccesos`. Sin decirlo, es de oficina. A un técnico no se le enciende. |
| `PUT /cuentas/:cuenta` | Admite `daAccesos`. Sin decirlo, se queda como estaba; al pasar a técnico se apaga. Entre oficina y administrador no se cierran sesiones. |
| `POST /cuentas`, `PUT /cuentas/:cuenta`, `POST …/acceso`, `GET …/pendiente`, `PUT …/activo` | A quien es de oficina: 403 `solo_administrador`. Se mira en la base en cada petición, así que bajar a alguien vale en ese momento. |
| `GET /cuentas` | La oficina también. |
| `PUT /tecnicos/:tecnico` | Lo usa la app para que la oficina cambie zona y teléfono. Ahora queda en el registro. |

`invitarCliente` y `crearAcceso` (el enlace de un cliente) siguen igual: son trabajo de cada día.

Errores:
- `ultima_oficina` se llama ahora `ultimo_administrador`: el último administrador con acceso no se quita, no baja a oficina ni pasa a técnico. Las cuentas de oficina no cuentan.
- `tu_cuenta` vale también para cambiarse entre administrador y oficina.

## Registro
`cuenta_creada` guarda `rol` y `daAccesos`. `cuenta_corregida` guarda lo que había y, en `despues`, lo que queda; si cambia el papel, van `rol` y `daAccesos` de los dos lados. Las apuntadas antes de la 38 no tienen `despues`.

## Enlaces, correos y claves: los caminos que hay
| Camino | De qué cuenta puede salir | Quién |
| --- | --- | --- |
| `POST /cuentas/:cuenta/acceso` | Del equipo | Solo administradores. |
| `pnpm cuenta` | Administrador u oficina (no la convierte) | Quien tiene la máquina. |
| `POST /clientes/:id/acceso`, `POST /sistemas/:id/acceso` | Solo la de ese cliente | Oficina (y el técnico del sistema, si el cliente no ha puesto clave). |
| `POST /acceso` | La del enlace | Quien tenga el enlace. |
| `PUT /cuentas/:cuenta` (correo) | Del equipo | Solo administradores; anula sus enlaces. |
| `POST`/`PUT /clientes`, `POST`/`PUT /sistemas` (correo del cliente) | Solo de clientes | Un correo de una cuenta de Electsun: 409 `correo_de_equipo`. Los contactos que no son el principal no crean cuenta. |

No hay ninguna ruta que cambie una clave sin un enlace.

Quien deja de dar accesos (baja a oficina, pasa a técnico o se queda sin acceso) pierde los enlaces sin usar que hizo para otras cuentas del equipo: con uno guardado entraría como esa persona. Los de clientes siguen valiendo.

## La app
- Ajustes y Técnicos sacan de `GET /cuentas` si quien mira da accesos. Se vuelve a pedir: a quien bajan a oficina con la app abierta se le van los botones en menos de un minuto; el servidor ya le decía que no.
- Una app anterior ignora `daAccesos`. Lo que dé de alta será de oficina.
