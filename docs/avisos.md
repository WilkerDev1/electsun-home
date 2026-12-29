# Avisos en el teléfono

Pedido del dueño (29-dic): que lleguen al teléfono, que cada quien elija cuáles, por sistema o por grupo de sistemas, y que lo de su casa vaya por delante. El envío ya estaba (`api-cambios-44.md`); esto dice quién recibe qué y con cuánto ruido.

## Cómo se decide

Cada aviso tiene un **tema** y llega de un **modo**:

| Tema | Qué es |
| --- | --- |
| `fallas` | Lo grave |
| `apagones` | Se fue la luz, volvió, y «hay luz pero el inversor no la toma» |
| `bateria` | Batería baja |
| `conexion` | Dejaron de llegar datos, o un inversor no contesta |
| `otros` | Lo que no es grave: voltaje, temperatura, string sin corriente, avisos del equipo |
| `visitas`, `cotizaciones`, `solicitudes` | Lo del trabajo |

Modos: `suena`, `calla` (llega sin ruido) y `no`.

Para no elegir ocho cosas por sistema hay **niveles**, y encima se puede cambiar un tema suelto:

| Nivel | fallas | apagones | bateria | conexion | otros |
| --- | --- | --- | --- | --- | --- |
| `todo` | suena | suena | suena | suena | calla |
| `importante` | suena | calla | calla | calla | no |
| `grave` | suena | no | no | no | no |
| `nada` | no | no | no | no | no |

Los temas del trabajo no cambian con el nivel, salvo `nada`: suenan. Se callan aparte, en lo general.

## Qué regla manda

1. La del **sistema**, si tiene una suya.
2. **Los míos**: los sistemas que cada quien marca como suyos (su casa, la de sus padres). De fábrica, `todo`, y de noche también suenan los apagones y la batería. Marcar uno no da permiso para verlo: solo se marca lo que ya se ve.
3. Los **grupos** que lo contienen. Si son varios, manda en cada tema el que más avisa: un grupo no tapa lo que otro pidió.
4. La **general**. De fábrica: cliente, `todo`; técnico, `importante`; oficina y administración, `grave`.

Un grupo es de cada persona. O es una lista a mano, o un filtro (tipo, provincia, quién lo atiende), que recoge solos los sistemas nuevos.

## Lo que se mantiene

- Solo llega lo que se puede ver. Se mira al apuntarlo, al mandarlo y al entregarlo.
- Con la regla general, a la oficina la falla le llega solo si no hay visita puesta, y el apagón general, uno solo que dice cuántos. Si el sistema tiene regla suya, de los míos o de un grupo, le llega lo que esa regla diga, con visita o sin ella.
- La espera de 5 minutos y un aviso por causa y día. `conexion` y `bateria`, igual. «El inversor no toma la luz» espera 7 minutos.
- De noche (9 pm a 7 am, cada quien puede cambiarlo o quitarlo) suena lo grave. Lo que está en `calla` no suena nunca. Lo de los míos y las reglas con `noche` suenan también.
- Topes al día. Lo de los míos no gasta del tope de los demás ni se junta en «8 sistemas con falla».
- Callar `fallas` pide confirmarlo (`callas_lo_grave`).

## En Android

Un canal por cómo suena, no por tema: el tema se elige en la app y el sonido, en los ajustes del teléfono.

| Canal | Qué va | Importancia |
| --- | --- | --- |
| `mio` | Lo de los míos que suena | alta |
| `grave` | Fallas graves de los demás | alta |
| `aviso` | Lo demás que suena | normal |
| `trabajo` | Visitas, solicitudes y cotizaciones | normal |
| `silencio` | Todo lo que va en `calla` | baja |

Por Google sigue pasando solo un número. Lo que suena va con prioridad alta y siempre enseña algo: Firebase [rebaja las apps que piden prioridad alta y no enseñan nada](https://firebase.google.com/docs/cloud-messaging/android-message-priority). Lo que calla va con prioridad normal.

Sin Firebase, o si falla, la app pregunta sola cada 15 minutos (lo mínimo que deja Android; con el teléfono quieto puede tardar más).
