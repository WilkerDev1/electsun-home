# `@electsun/agenda`

La agenda del equipo, según [`docs/agenda.md`](../../docs/agenda.md). Puro: sin base de datos, red, reloj ni dependencias. Lo usan igual el servidor y la app.

Todo parte de una `Agenda`: lo que se sabe en un momento (`src/tipos.ts` la explica campo a campo). La hora va dentro, en `ahora`. No se modifica: se hace otra.

## Las cuatro preguntas

```ts
jornada(agenda, tecnico, dia): Jornada
porAgendar(agenda): Fila[]
proponer(agenda, casa, nueva): Opcion[]        // hasta tres
remedios(agenda, problema, nueva): Opcion[]
```

`nueva` es el identificador que tendrá la visita si hay que crearla: el paquete no los inventa.

**`jornada`** — martes, 9:20; Rafael llegó a Naco a las 8:10 y aún le falta Gazcue. Las horas son minutos del día; `real` dice cuáles marcó él.

```ts
jornada(agenda, 'rafael', '2027-01-12')
// { turno: { desde: 480, hasta: 1080 }, km: 11.5, estimado: true, camino: 25, trabajo: 150, avisos: [],
//   paradas: [
//     { visita: 'v1', casa: 'naco',   estado: 'en_curso', llega: 490, termina: 580, real: { llega: true, termina: false }, km: 1.2, dicho: null, … },
//     { visita: 'v2', casa: 'gazcue', estado: 'puesta',   llega: 591, termina: 651, real: { llega: false, termina: false }, km: 5, dicho: { desde: 540, hasta: 660 }, tarde: 0, … } ] }

// Son las 11:05 y sigue en Naco. Nadie ha tocado nada:
// avisos: [{ que: 'tarde', visita: 'v2', texto: 'Llegaría ≈ 11:15 am y se le dijo ≈ 10 am' }]
```

Cada parada trae además `sumados` (aparecieron después de decidirla), `sobran` (ya no hacen falta) y `luego` (se dejaron para después a propósito). El camino es la suma de los tramos: los primeros 15 km de cada uno a 30 km/h y el resto a 75.

**`porAgendar`** — una fila por casa, con todo lo que la espera.

```ts
// [{ casa: 'mella', visita: null, motivos: [solicitud, mantenimiento], grave: false, desde: …, minutos: 180, vuelve: null }]
// Si ya se intentó: vuelve: { visita: 'v7', dia: '2027-01-12', porque: 'no_se_hizo' | 'nadie' | 'a_medias' | 'cancelada' }
```

**`proponer`** — la primera es la recomendada.

```ts
proponer(agenda, 'mella', crypto.randomUUID())
// razon: 'Yeison pasa cerca el jueves, +1 km'           llega: 502   consecuencia.texto: 'A 1 se le llega a otra hora'
// razon: 'Lo antes posible: Yeison, mañana'             llega: 502   consecuencia.texto: 'No se mueve a nadie'
// razon: 'Rafael puede mañana. Es quien la instaló'     llega: 503   consecuencia.texto: 'No se mueve a nadie'

// Con una alerta grave y una ampliación de 16 h en la misma casa, y todos con algo esta mañana:
// razon: 'Lo antes posible: Yeison, hoy, solo por lo grave (1 h). Lo demás, después'
// razon: 'Por todo, lo antes posible: Yeison, mañana'
```

La primera guarda en la visita `deja: ['cotizacion:14']`. Mientras esté puesta, la ampliación sale en `luego` y no se suma; al terminar, o si no había nadie, vuelve a `porAgendar`. Para que vaya por todo: `decidir(agenda, [{ ...visita, deja: [] }])`.

**`remedios`** — por lo que haya pasado:

| Qué pasó | Problema |
|---|---|
| Cualquier aviso de una visita sin empezar | `{ que: 'aviso', visita }` |
| Urgencia | `{ que: 'urgencia', casa }`. Va por todo si no le cuesta a nadie; si no, solo por lo grave |
| Un técnico no viene | `{ que: 'no_viene', ausencia }` (la ausencia se guarda con la misma decisión) |
| El cliente pide otro día, o no había nadie | `{ que: 'otro_dia', visita }` |
| El cliente cancela | `{ que: 'cancela', visita, porque }` |
| Faltó una pieza | nada: «terminé» con lo resuelto, y lo demás ya está en `porAgendar` |
| Aviso `sin_cerrar` | nada: se guarda el «terminé» que faltaba |

```ts
remedios(agenda, { que: 'aviso', visita: 'v2' }, '…')
// razon: 'Avisar al cliente: ≈ 11:30 am'     consecuencia.texto: 'Se mueve 1, 1 confirmada'   // con lluvia: '…, con lluvia fuerte'
// razon: 'Dejarla para mañana con Rafael'    consecuencia.texto: 'Se mueve 1, 1 confirmada'
remedios(agenda, { que: 'no_viene', ausencia: { id: '…', tecnico: 'rafael', desde: '2027-01-12', hasta: '2027-01-12' } }, '…')
// razon: 'Repartir lo suyo: Yeison'          consecuencia.texto: 'A 1 le va otro técnico'
// razon: 'Dejarlo por agendar'               consecuencia.texto: 'Queda 1 por agendar, 1 confirmada'
```

## Cambiarla

**`descartar`** — ya no hace falta ir por esto. Vale desde «por agendar» y desde una visita puesta; si la visita se queda sin nada, se cancela con ella.

```ts
descartar(agenda, 'mella', ['mantenimiento:mella:2027-01-20'], { quien: 'oficina', nota: 'Lo hace por su cuenta' })   // Opcion, o nulo si ya no estaba pendiente
// razon: 'Ya no hace falta: Mantenimiento'      consecuencia.texto: 'No se mueve a nadie'
// razon: 'Ya no hace falta: El inversor suena'  consecuencia.texto: 'Se cancela 1, 1 confirmada'
```

```ts
const r = aplicar(agenda, opcion.decision)
if (r.ok) r.agenda, r.deshacer           // deshacer es aplicar(r.agenda, r.deshacer), que lleva `deshace: true`
else r.porque                            // 'cambio': otra persona lo tocó antes · 'empezada' · 'tarde': ese día ya no puede ser
```

- Arrastrar: `poner(agenda, casa, { tecnico, dia, antesDe }, nueva)` da una `Opcion`, quepa o no; nula si ahí ya no puede ser. Cae donde se suelta: si las vecinas tienen el mismo `orden`, la decisión trae también las filas de detrás, corridas. Para enseñar cómo quedaría el día: `jornada(aplicar(agenda, o.decision).agenda, …)`.
- Lo demás (el cliente confirmó, se le dijo una hora, tardará más, va alguien más): `decidir(agenda, [{ ...visita, confirmada }])`.
- Lo que se le dice al cliente además del día: `alrededor(600)` es «≈ 10 am», `MANANA`, `TARDE`, `enPunto(600)`; `enPalabras` lo escribe.

## Los textos de WhatsApp

No deciden ni calculan: redactan lo que ya hay. Los manda una persona.

```ts
mensajeTecnico(agenda, 'yeison', '2027-01-14', { v3: { direccion: 'Km 28, portón verde', llevar: ['pinza', 'candado'] } })
// *Jueves 14 de enero* · Yeison
//
// *1. ≈ 8:35 am · Casa Yamasá*
// El inversor suena
// Llevar: pinza, candado
// Km 28, portón verde
// https://maps.google.com/?q=18.63,-69.9
//
// ≈ 39 km en total
mensajeCliente(agenda, 'v3', 'Laura')
// Hola, Laura. El jueves 14 de enero pasa Yeison, de Electsun, por Casa Yamasá: El inversor suena. ¿Le viene bien?
```

## Qué guarda el servidor

Hecho en `apps/api`: `consultas/motivos.ts` lee los motivos, `consultas/agenda.ts` carga y guarda, `rutas/agenda.ts` son las rutas. Qué devuelve cada una, en [`docs/api-cambios-agenda.md`](../../docs/api-cambios-agenda.md).

**`visitas`, columnas nuevas:** `dia date`, `orden double precision not null default 0`, `dicho_desde int`, `dicho_hasta int`, `confirmada timestamptz`, `confirmada_por text`, `motivos jsonb not null default '[]'`, `sigue uuid`, `acompanan jsonb`, `deja jsonb`, y una que no está en el paquete: `tuvieron jsonb`, quiénes la tuvieron antes. Si la oficina se la pasa a otro mientras el técnico no tiene señal, lo que él marcó se sigue aceptando, sin abrirle la puerta a nadie más. Ya existían `tecnico_id`, `duracion_min` (es `minutos`), `cancelada` y `motivo_cancelada`.

**Tablas nuevas:** `hechos_visita (id uuid, visita_id, tecnico_id, que, cuando, resueltos jsonb, nota, recibido)`, con el `id` que pone el teléfono, `ausencias (id, tecnico_id, desde, hasta)` y `descartes (id text, sistema_id, cuando, quien, nota)`, donde `id` es el del motivo. De cada técnico, su base (latitud y longitud) y su semana, nulas mientras no se digan.

**`programada` deja de guardarse.** Era una hora puesta a mano; ahora es `instante(dia, parada.llega, zona)`. En el contrato sigue sin admitir nulo, para no tocar la app de antes: en una sin día dice cuándo empezó a hacer falta, y quien quiera saber si tiene día mira `dia`. La columna solo se lee en las de antes, para decir cuándo fueron.

**`estado` sigue siendo el del informe**, no el del día. «Empezar» anota además un `llegue`, y «enviar» un `termine` si no lo había. Al mover una visita se limpia lo que rellenó el monitoreo, como ahora.

**Motivos.** No tienen tabla: se leen de donde nacen, con un identificador fijo por necesidad.

| Motivo | Identificador | `desde` | `resuelto` |
|---|---|---|---|
| alerta que necesita ir | `alerta:<id>:<gravedad>:<reabierta>` | cuando empezó | tiene `hasta` |
| solicitud | `solicitud:<id>` | `creada` | cerrada |
| cotización aceptada | `cotizacion:<id>` | la fecha de su factura | hallazgo resuelto |
| avería abierta de una visita enviada, sin cotizar | `hallazgo:<id>` | cuando se envió | resuelto o descartado |
| mantenimiento, el próximo | `mantenimiento:<sistema>:<día>` | el día que toca | hay uno cerrado después |
| visita vieja sin origen | `visita:<id>` | su `programada` | cerrada |

Si una solicitud nació de una alerta que también está abierta, van las dos, y la solicitud con `minutos: 0`: es el mismo trabajo. Al descartar una, la app marca también la otra.

**Una alerta que empeora o vuelve a saltar tiene que ser otro motivo**, o lo que alguien descartó, dejó para después o dio por resuelto la taparía. Hoy `abrirAlerta` sube la gravedad y reabre en la misma fila, así que el identificador lleva la gravedad y una cuenta nueva, `alertas.reabierta int not null default 0`, que suma uno cada vez que `hasta` vuelve a nulo.

**Al descartar un motivo no se cierra nada más.** Deja de pedir visita; lo demás lo decide una persona, y se le enseña la nota donde le toque decidirlo:

| Motivo | Qué queda, y qué hace el servidor |
|---|---|
| alerta | Sigue abierta y a la vista hasta que se apague |
| solicitud | Sigue abierta, con la nota para la oficina, que contesta al cliente y la cierra |
| cotización aceptada | Sigue aceptada, y su factura igual. Cobrar, anular o devolver es aparte |
| avería | Sigue en la ficha y en la salud del sistema. Marcarla `descartado` es decir que no era una avería |
| mantenimiento | Se salta este. No cuenta como hecho, y el siguiente se calcula desde el día que tocaba este |
| visita vieja sin origen | No queda nada más que cerrar |

El próximo mantenimiento es, por tanto, uno: la frecuencia del contrato contada desde lo último que haya, el cierre del último hecho o el día que tocaba el último descartado. Como se calcula, al deshacer el descarte vuelve el que era. Para recuperar un descarte otro día: `aplicar(agenda, { visitas: [], ausencias: [], descartes: [{ antes: fila, despues: null }], visto: {} })`.

**Qué se carga:** todas las visitas abiertas, las terminadas o canceladas del último mes, sus hechos, los motivos sin resolver y los que nombre alguna visita abierta, con sus descartes. En `tecnicos` va también quien tenga visitas abiertas aunque ya no trabaje.

**Guardar una decisión:** en una transacción con el candado de la agenda (`pg_advisory_xact_lock(7002)`, el que ya usa `programarReparacion`), cargar, `aplicar` y escribir las filas de `despues`. Si `despues` es nulo (se deshizo una visita recién creada) no se borra: se cancela, por si llega un hecho atrasado, y no se carga mientras no lo haya.

**Una visita deshecha** es la única cancelada sin motivo (`motivo_cancelada` nulo). No sale en ninguna lista.

**Hechos:** se guardan siempre, aunque lleguen tarde. Si el teléfono va adelantado, `cuando` se recorta a la hora de llegada. Para corregir un toque se borra o se cambia ese hecho. Al validar, lo que resulte sin hacer se quita de `resueltos` y vuelve solo. Si el técnico no marcó «terminé», enviar el informe da por hecho aquello por lo que se decidió ir, no lo que se sumó después.

**Quien acompaña** cuenta con el que marca, salvo que ese día marque en otra casa.

**El cliente no manda decisiones**, que llevan datos de otras casas: manda la visita con el día y el tramo que vio, y el servidor comprueba que siguen iguales (para confirmar) o busca esa opción en `remedios` (para cambiar).

**Ya no están** `programarReparacion`, la preventiva que se creaba al cerrar otra ni `dominio/agenda.ts`. Ponían fecha sin que nadie lo decidiera.

## Pasar las visitas que ya existen

Lo hace la migración `0012`, sin borrar nada; `programada` se queda, sin usarse, hasta comprobar el cambio.

1. **Programadas:** `dia` es la fecha local de `programada`, y `orden` su minuto del día, que conserva el orden que tenían. Si dos coinciden no pasa nada. Sin técnico, el del sistema. `dicho` y `confirmada`, nulos: no consta qué se le dijo a nadie. Las que ya pasaron salen solas en `porAgendar`.
2. **Preventivas a más de 14 días:** las puso el sistema, no una persona. Su fecha pasa a ser la del próximo mantenimiento (`proxima` de la última cerrada), que sale por agendar a dos semanas, y ellas quedan deshechas. Dejarlas abiertas y sin día llenaría la lista con lo que toca dentro de meses, porque una visita abierta enseña siempre su motivo. Si alguien ya les puso algo (qué llevar, una nota, una solicitud), siguen abiertas, sin día.
3. **En curso y por validar:** un `llegue` en `empezada` y, las enviadas, un `termine` en `enviada` con todos sus motivos. Si esas columnas están vacías, `programada` y `programada` más lo previsto.
4. **`motivos`:** de `alerta_id`, `solicitud_id`, `hallazgo_id` y las solicitudes que apuntan a ella. Sin ninguno, `visita:<id>` con su texto.
5. **Dos abiertas en la misma casa:** no hay que hacer nada. Los motivos van a la primera, y la otra avisa de que ya no hay por qué ir.

## Pruebas

`pnpm test` vive ocho equipos de dos meses, además de los días contados a mano, y comprueba que todo lo que puede pasar ha pasado alguna vez. `pnpm meses`, 120 (`SEMILLA=500 pnpm meses` para otros). `pnpm romper` quita las reglas una a una y comprueba que el simulador lo nota.
