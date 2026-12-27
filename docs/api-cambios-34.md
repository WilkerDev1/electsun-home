# API 34: las cuentas del equipo

Migración 0032: `usuarios.sin_acceso` (fecha y hora; vacío = tiene acceso). Lo demás es añadido: la app publicada funciona igual.

## La primera cuenta
`pnpm cuenta "Nombre" correo`: crea un administrador y enseña un enlace de un solo uso (72 h). Nunca una clave. Con el correo de un administrador hace un enlace nuevo (y, si tenía el acceso quitado, se lo devuelve). Con el de un técnico o un cliente se niega. Con la base embebida hay que apagar la API.

## Rutas, solo administrador
| Ruta | Qué hace |
| --- | --- |
| `GET /cuentas` | Técnicos y oficina, con y sin acceso. |
| `POST /cuentas` | Alta: nombre, correo, teléfono, rol y provincias. Nace sin clave. |
| `PUT /cuentas/:cuenta` | Corregir. Cambiar el correo anula enlaces; cambiar el rol cierra sesiones y, si era técnico, suelta lo suyo. El propio rol no se cambia. |
| `POST /cuentas/:cuenta/acceso` | Enlace nuevo; anula el anterior. |
| `GET /cuentas/:cuenta/pendiente` | Visitas por soltar (y cuántas confirmadas), en curso y sistemas. |
| `PUT /cuentas/:cuenta/activo` | `{activo}`: quitar o devolver el acceso. |

Errores: `correo_de_cliente`, `correo_en_uso`, `tu_cuenta`, `ultima_oficina`, `sin_acceso`. Al ponerle una visita a quien ya no sale a ellas (sin acceso, o de oficina), también deshaciendo: 409 `ya_no_va`. Cada cambio queda en el registro con quién y cuándo.

## Quitar el acceso
No borra a nadie: historial, visitas hechas y firmas siguen con su nombre.
- Cierra sus sesiones y anula su enlace.
- Sus visitas sin empezar (también las que solo tenían marcado «Salgo») quedan sin técnico ni día, con «Nombre: Ya no tiene acceso», y salen en «por agendar». Donde iba de acompañante, se quita.
- Una visita en curso no se toca.
- Sus sistemas quedan sin técnico asignado.
- No sale en huecos, agenda, propuestas ni se le puede asignar nada (tampoco al deshacer).

Devolver el acceso conserva la clave de antes. No devuelve sistemas ni visitas.

Al entrar con la clave correcta: 403 `sin_acceso`, «Tu cuenta ya no tiene acceso. Habla con la oficina.» A quien no sabe la clave no se le dice nada distinto.

## El teléfono de quien pierde el acceso sin señal
Al volver la señal el servidor contesta 401. La cola se detiene sin borrar nada: lo pendiente sigue en el aparato, marcado con su dueño, también si se cierra la app o se sale. La app pide volver a entrar y, al intentarlo, dice que la cuenta ya no tiene acceso.
- Lo pendiente **no llega a la oficina** mientras no se le devuelva el acceso.
- Si se le devuelve y entra en el mismo aparato, sube. Lo de una visita que se le soltó entra hasta 7 días después; pasado eso se rechaza a la vista («No entró»).

Antes de quitar el acceso a un técnico que puede estar sin señal, conviene preguntarle si tiene algo por subir.
