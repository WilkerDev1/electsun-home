# API 14: hay luz en la calle, pero el inversor va por su cuenta

Sin migración, sin rutas nuevas y sin escribir nada en ningún equipo.

## Qué cambia

- **Asunto nuevo `suelto_de_calle`** (y la clave de caso del mismo nombre). El inversor dice `respaldo` o `aislado` con la calle presente durante **10 minutos seguidos**. Gravedad `aviso`, clase `red`: no baja la salud ni mete una visita en la agenda.
- `desde` es la primera lectura del tramo, no el momento en que se avisa. El detalle también lo dice: «Va así desde las 9:02 am».
- Se cierra al volver, al irse la luz, o si pasan 6 minutos sin poder comprobarlo.
- **`voltaje_calle` queda solo para los avisos que lo declaran.** Los demás de la calle (frecuencia, fases, «red anormal») son `aviso_equipo` de clase `red` y gravedad `info`: «Aviso sobre la calle». Todos juntos en uno, con el texto del fabricante para el técnico. No cambian la frase del sistema.
- Si el inversor va suelto, ese aviso genérico se suma como fuente al de `suelto_de_calle` y no abre otro.

## Qué dice la situación mientras dura

| Campo | Valor |
|---|---|
| `calle` | `con_luz` |
| `casa` | `encendida`; `apagada` solo si la batería llegó a la reserva y ya no sale nada |
| `autonomiaMin` | se calcula como en un apagón, con la reserva |
| `frase` | «Hay luz en la calle, pero tu casa va con el sol y la batería» |
| `frase`, con poca batería | «Hay luz en la calle, pero queda poca batería: te alcanza hasta las 10:40 pm» |

Si parte de la casa sigue tomando de la calle, dice «…pero el inversor va por su cuenta». No cuenta como apagón ni como minutos sin luz.

## Para el técnico

El caso trae la tensión, la frecuencia y la carga leídas, y en `medir`: tensión y frecuencia en la entrada, `alarmas_inversor` y `limites_red`. Las dos últimas solo se miran y no llevan rango. `toca` va vacío: la ficha no propone cortar nada.

## Bordes

- Mientras el inversor marca `comprobando` no se suma ni se corta la cuenta: lo hace en cada intento de volver.
- Sin tensión de la calle, o sin estado del inversor, no se afirma nada.
- **`luxpower-sna` no avisa.** Es un equipo de los que van por su cuenta por diseño y toman la calle cuando les falta batería. Está en `consultas/suelto.ts`.
- El perfil de Deye no distingue este modo (`en_red` vale para los dos): ahí no se detecta.
- Un aviso genérico que quedó abierto como `voltaje_calle` se corrige solo cuando el Link lo repite, cada minuto.
