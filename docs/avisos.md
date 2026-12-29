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
| `otros` | Lo que no es grave: temperatura, string sin corriente, avisos del equipo |
| `visitas`, `cotizaciones`, `solicitudes` | Lo del trabajo |

Lo que es solo informativo no avisa, salvo el apagón: ni el voltaje de la calle (hoy el servidor lo apunta como informativo), ni la inestabilidad de la red, ni las garantías y contratos.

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

- Solo llega lo que se puede ver y se quiere. Se mira al apuntarlo, al mandarlo y al entregarlo: si la regla cambia con avisos pendientes, vale la nueva. Un `no` no se apunta.
- Con la regla general, a la oficina la falla le llega solo si no hay visita puesta, y el apagón general, uno solo que dice cuántos. Si el sistema tiene regla suya, de los míos o de un grupo, le llega lo que esa regla diga, con visita o sin ella.
- La espera de 5 minutos y un aviso por causa y día. `conexion` y `bateria`, igual. «El inversor no toma la luz» pide 7 minutos; el servidor ya tarda 10 en darlo por suelto, así que sale al darlo.
- El apagón general le llega a la oficina aunque su nivel sea `grave`; lo apaga callar `apagones` en la general, o `nada`. Con él, los apagones sueltos que solo pide la general no se mandan.
- Al acabarse lo avisado, se despierta el teléfono sin ruido para que lo quite. Solo la luz avisa de su vuelta.
- De noche (9 pm a 7 am, cada quien puede cambiarlo o quitarlo) suena lo grave. Lo que está en `calla` no suena nunca, y llega a cualquier hora. Lo de los míos y las reglas con `noche` suenan también; los del trabajo, si la pide la general.
- Con la pausa pasa como de noche, también con lo de los míos. Lo que caducaría esperando llega callado. Lo que ya había salido se entrega por `silencio` mientras dure; que cambie solo el canal no vuelve a sonar.
- Topes al día: 20 graves, 8 que suenan y 30 callados. Lo de los míos lleva su propia cuenta y no se junta en «8 sistemas con falla».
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

Sin Firebase, o si falla, la app pregunta sola cada 15 minutos (lo mínimo que deja Android; con el teléfono quieto puede tardar más). Se apunta igual, con la ficha nula, y a ese teléfono no se le manda nada.

## Dónde está

La decisión es una función sin base de datos, `apps/api/src/avisos/decidir.ts`; a quién puede llegar cada aviso y cuánto espera, `reglas.ts`. Las tablas son de la migración 0043.

Las pantallas están en `apps/web/src/pantallas/avisos/`. Lo que se elige se guarda solo en una cola por persona (`src/fuentes/real/avisos.ts`), que espera a la señal. Mientras haya cambios sin subir, la app calcula qué regla vale con `src/ui/avisos.ts`; `pruebas/avisos.test.ts` la compara con la del servidor.

- Elegir otro nivel borra los temas apartados. Los del trabajo se quedan, salvo en «Nada».
- «Este teléfono» depende de `window.electsunNativo.avisos`; sin él, pide actualizar la app.
- `/misavisos` no está entre los enlaces que abre la app de Android: son ajustes de uno, no algo que se mande.
