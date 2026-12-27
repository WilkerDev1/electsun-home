# Cambios de API 44: avisos con la app cerrada (el servidor)

Falta la app: apuntar el teléfono, pedir los avisos al despertar y enseñarlos. Falta el proyecto de Firebase.

## Rutas

| Ruta | Para qué |
| --- | --- |
| `POST /yo/aparatos` `{ficha, plataforma}` | Apuntar este teléfono al entrar y cada vez que Firebase cambie la ficha |
| `GET /yo/avisos/nuevos` | Los avisos sin ver: `numero`, `que`, `canal`, `gravedad`, `titulo`, `texto`, `hora`, `destino`. La app pone los que vengan y quita los que no |
| `POST /yo/avisos/vistos` `{numeros}` | Vistos. A los demás aparatos de esa persona les llega un `0` para que vuelvan a mirar |
| `GET` y `PUT /yo/avisos/ajustes` | Canales del papel y cuáles calla. Callar `fallas` sin `seguro: true` es un 409 `callas_lo_grave` |

Por Google pasa `{token, data: {n}, android: {priority}}` y nada más.

El teléfono se borra al salir, al cerrarse su sesión por cualquier motivo, al quitar el acceso y cuando Firebase dice que no existe. No se le manda a una sesión vencida.

## Quién recibe qué

| Aviso (`que`) | Cliente | Técnico | Oficina y admin. | Canal | Espera |
| --- | --- | --- | --- | --- | --- |
| `falla` grave | su sistema | los que atiende | sin visita puesta | fallas | 5 min |
| `apagon`, `luz` | su sistema; `luz` solo si se le dijo el corte | — | — | apagones | 5 min |
| `apagon_general` (5 sistemas o más) | — | — | uno, con cuántos | apagones | 5 min |
| `visita_puesta` | su sistema | — | — | visitas | 5 min |
| `visita_asignada`, `visita_quitada` | — | la suya | — | visitas | 5 min |
| `visita_cambiada` (también cancelada) | su sistema | la suya | — | visitas | 5 min |
| `manana` (desde las 6 pm) | su visita | uno con todas | — | visitas | — |
| `cotizacion` por contestar | su sistema | — | — | cotizaciones | — |
| `respuesta` (contestada por el cliente en su app) | — | — | sí | cotizaciones | — |
| `solicitud` nueva | — | — | sí, menos quien la apuntó | solicitudes | — |

La tabla está en `apps/api/src/avisos/reglas.ts`. Quién ve cada sistema es lo mismo que en las pantallas (`quienesVen`, comparado en una prueba con `puedeVer`), y se vuelve a mirar al entregar.

## Cuándo y cuántas veces

- De 9 pm a 7 am solo suena la falla grave; lo demás sale a las 7 si sigue siendo verdad.
- Una causa, un aviso: la falla y el corte, uno por sistema y día; la visita, solo el último cambio.
- Por persona y día: 8 normales y 20 graves. Más de 3 fallas de golpe son una que dice cuántas.
- Se apunta como mandado antes de mandar: un corte a mitad no lo repite. Si Firebase no responde, reintenta a 1, 5, 15 y 60 min; queda en la lista.
- El `numero` sale de la persona y la causa: es el mismo tras un reinicio o en otro servidor, así que el teléfono no lo duplica.
- En el respaldo no se manda lo que ya tocaba antes de que empezara a atender. Lo que el principal mandó después de su última copia y el respaldo vuelve a detectar por su cuenta sí puede sonar otra vez, con el mismo `numero`.

## Cómo está hecho

- Migración `0038_avisos`: `aparatos`, `avisos` (aviso y cola) y `sucesos`, que llenan disparadores sobre `alertas`, `visitas`, `solicitudes` y `cotizaciones`, en la misma operación que lo provoca.
- Cada 15 s: sucesos → avisos → envío. Las consultas no dependen de cuánta gente haya (prueba con 8 y 70 casas).

## Para encenderlo

`FCM_CUENTA=/ruta/fuera/del/repo/cuenta.json`, la cuenta de servicio de Firebase. Sin ella no se manda nada y no falla nada. El respaldo necesita el mismo archivo en la misma ruta.
