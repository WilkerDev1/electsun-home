# API: arreglos de la auditoría 3

Sobre `c54df22`. Lo que cambia para quien llama. Todo lo nuevo es opcional: la web de hoy sigue funcionando igual.

## Para la web

| Fallo | Qué se manda | Qué contesta |
|---|---|---|
| C1 | Lo mismo de siempre, con el `id` de visita que tiene el teléfono | 200 aunque la oficina la cancelara o se la pasara a otro. Ver abajo |
| C2 | `POST /visitas/:id/enviar` con `{ termine }`, el mismo `EntradaHecho` que hoy va aparte a `/agenda/hechos` | La visita, con `cierre` |
| I8 | `POST /visitas/:id/empezar` con `{ cuando }`, la hora del toque (ISO) | La visita. `lecturaInversor.ts` dice de cuándo es la lectura |
| I9 | En el formulario de la foto, el campo de texto **`tomada`** (ISO), antes de `archivo` | `Foto.tomada`, la de la foto, y `Foto.recibida`, cuándo llegó |
| m3 | `PUT /visitas/:id/respuestas` con `{ hecho, respuestas }`. `hecho`: cuándo se contestó (ISO), como en `campo` | La visita. Donde ya había algo más nuevo, se queda lo nuevo |
| m1 | Nada distinto | Repetir `DELETE /fotos/:id` o `/cambios/:id` da 200 |
| m2 | Nada distinto, si `termine` va en el envío | Repetir el envío con el mismo `termine.id` da 200 en cualquier estado, también cerrada |

Una hora futura cuenta como «ahora». Una `tomada` que no se entiende no tira la foto: queda la de llegada.

### C1. Llegó trabajo de una visita que ya no era suya

Vale para `empezar`, `respuestas`, `campo`, `fotos`, `hallazgos`, `cambios`, `lectura`, `enviar`, y para quitar lo que él mismo puso. Entra quien la lleva o la llevó. `preparacion` no: qué llevar a una visita que ya es de otro no es trabajo hecho, y da 403.

- **Cancelada, y era suya:** vuelve a estar `en_curso` con lo que llegue. Lo que la pidió vuelve a estar en proceso, si no lo tomó otra visita.
- **Se quitó y no es de nadie:** vuelve a ser suya.
- **Ya es de otro:** lo suyo se guarda en **otra visita, aparte**, a su nombre. La del nuevo técnico no se toca. Todo lo que siga mandando con el `id` de siempre cae en la aparte, y al leer `GET /visitas/:id` recibe la suya. **El `id` de la respuesta puede no ser el que se pidió**: sirven los dos.
- `enviar` no la rechaza si le falta algo: ya se fue de la casa. Lo que falte sale en `llego.faltan`.

Campos nuevos, solo para oficina y técnico:

```ts
// VisitaResumen, y las visitas de la semana de la agenda
llego?: null | {
  porque: 'cancelada' | 'reasignada'
  motivo: string | null      // por qué se canceló
  fecha: string              // cuándo llegó lo primero
  visitaId: string | null    // la de la que salió, si va aparte
}
// Visita
aparte?: { id: string; tecnico: string | null; estado: EstadoVisita }[]   // las otras del mismo viaje: de quién es cada una
faltan?: string[]            // solo si `llego`: lo obligatorio sin contestar al enviarla
```

En la lista por validar aparece como cualquier otra. Con `llego`, la oficina la marca: «Llegó de una visita cancelada», «La hizo Rafael; ahora es de Ana».

Quien no la lleva ni la llevó recibe **403 `no_es_tu_visita`**, aunque tenga la casa asignada (I6). Una sin técnico la puede hacer cualquiera que atienda la casa. Siguen siendo 409: `enviada` si ya la envió, `bloqueada` si la suya ya se cerró.

### C2. Qué quedó resuelto

Lo que dice el técnico manda sobre lo automático, llegue antes o después y diga la hora que diga. Si dice «terminé» dos veces, vale la última.

```ts
// Visita, desde que se envía; al cliente no le llega
cierre?: null | {
  dicho: boolean             // falso: nadie lo dijo, se supone que quedó todo
  quien: string | null
  cuando: string
  resueltos: { id: string; texto: string }[]
  pendientes: { id: string; texto: string }[]
  nota: string | null        // «Falta el fusible»
}
```

**La pantalla de cierre tiene que enseñar `pendientes` y `nota`.** `POST /visitas/:id/cerrar` sigue aceptando `resueltos`; sin él vale lo del técnico.

Con la web de hoy, que manda el «terminé» después: si la oficina cierra en medio sin decir `resueltos`, al llegar se vuelve a abrir lo que él dejó pendiente.

## Lo demás

| Fallo | Qué cambia |
|---|---|
| I1 | Un inversor suelto con el aviso cerrado a mano ya no hace releer la historia en cada lectura. El aviso vuelve a los diez minutos si sigue suelto |
| I2 | Abrir un sistema suma solo ese. La ronda de cada 30 s sigue sumándolos todos |
| I3 | Cuando llega la cola del Link, el apagón se corrige a la hora en que volvió la luz |
| I5 | `resueltos` solo cierra motivos de esa casa. Los demás se ignoran y la visita se cierra igual |
| I6 | Ver C1. También `mover`, `cancelar` y `preparacion` |
| I7 | Al cliente no le llegan la nota de un cambio, ni las `:nota` de la hoja, ni las `notas` de la ficha del equipo, donde acababa la misma nota |
| m5 | Por el vivo, a cada rol su texto del aviso |
| m6 | El número lleva el año de Santo Domingo |
| m7 | Si falta el archivo en el disco, 404 |
| m8 | La limpieza va casa por casa y usa la clave |
| m10 | El ahorro anual se proyecta con días acabados y leídos al 80 % o más |

Una visita con trabajo anotado ya no se le puede dar a otro desde la agenda: 409 `empezada`.

## Cuánto aguanta

300 sistemas sembrados, 1.3 KB por lectura, base de 557 MB. PostgreSQL 18 en disco en la Legion, con los ajustes de la demo (256 MB). A las 11 am.

| | Antes | Ahora |
|---|---|---|
| Abrir la historia, con todo por sumar | 6.3 s | 24 ms |
| La suma de cada 30 s | 6.5 s | 2.4 s |
| Guardar una lectura, una tras otra | 6.9 ms (145 por segundo) | 7.4 ms (135 por segundo) |

Todo a la vez, con 60 lecturas por segundo durante 40 s:

| | Antes | Ahora |
|---|---|---|
| Abrir la historia, media y máximo | 4.8 s y 8.9 s | 30 ms y 44 ms |
| Espera de una lectura, media y máximo | 23 ms y 86 ms | 19 ms y 92 ms |
| Lecturas sin guardar al final | 0 | 0 |

En otra pasada de «ahora» la espera máxima llegó a 341 ms y la suma a 4 s. Sin medir: tres días de lecturas crudas de los 300, las conexiones MQTT de verdad y varias horas seguidas.

## Migración

`0020_visita_de_cada_quien`: columnas nuevas en `visitas`, `hechos_visita` y `fotos`. No borra nada. Un «terminé» sin nota y con la misma hora del envío se da por supuesto, no por dicho.

## `migracion.test.ts`

No acababa porque abría una base nueva en memoria por prueba: llegaba a 1.5 GB, el tope la mataba y Vitest seguía esperando. Ahora usa una sola y la vacía: 17 pruebas en 5 s, con 1 GB de máximo.
