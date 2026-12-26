# API: la agenda del equipo

Una migración, que se aplica sola al arrancar: `0012_agenda`. **No se borra nada.** Las visitas que ya había pasan con su día, su orden, sus motivos y lo que ya había ocurrido; `visitas.programada` se queda y ya no se escribe. Cómo pasa cada una, en el [LEEME del paquete](../packages/agenda/LEEME.md#pasar-las-visitas-que-ya-existen).

Las reglas están en [`agenda.md`](agenda.md) y el cálculo en `@electsun/agenda`. Aquí, qué manda y qué devuelve cada ruta. El esquema está en `packages/contracts/src/agenda.ts`.

Los ejemplos son respuestas reales sobre la demostración recién sembrada (todo ficticio), un lunes a las 8:30, recortadas: `…` marca lo quitado.

## Qué cambia

| Ruta | Quién | |
|---|---|---|
| `GET /agenda?desde` | admin | siete días de todos, lo que está por agendar y lo que pide una decisión |
| `POST /agenda/propuestas` | admin | hasta tres sitios donde cabe una casa |
| `POST /agenda/remedios` | admin | qué hacer cuando el día se tuerce |
| `POST /agenda/poner` | admin | arrastrar: dónde caería y cómo queda ese día |
| `POST /agenda/descartar` | admin | ya no hace falta ir por esto |
| `POST /agenda/decisiones` | admin | **la única que guarda** lo de arriba, y la que lo deshace |
| `PUT /agenda/visitas/:visita` | admin | qué se le dijo al cliente, si confirmó, cuánto tardará, quién más va |
| `PUT /agenda/tecnicos/:tecnico` | admin | de dónde sale y qué horas trabaja |
| `GET /agenda/textos/tecnico?tecnico&dia`, `/textos/cliente?visita` | admin | redactados para WhatsApp |
| `GET /agenda/mia` | técnico | su día y los seis siguientes, y con qué rehacerlos sin señal |
| `POST /agenda/hechos`, `DELETE /agenda/hechos/:hecho` | admin y técnico | salgo, llegué, no había nadie, terminé; y quitar un toque equivocado |
| `POST /agenda/no-puedo` | técnico | hoy no puede seguir, o no podrá unos días |
| `GET /sistemas/:id/visita` | cliente | su próxima visita |
| `POST /visitas/:id/confirmar`, `GET /visitas/:id/otros-dias`, `POST /visitas/:id/otro-dia` | cliente | confirma, o elige entre los días que caben |

Lo ajeno, 404. Todas están en `POR_ADOPTAR`: quien las llame desde `apps/web` las tipa con `NombreApi`.

| En lo de antes | |
|---|---|
| `VisitaResumen` | `dia`, `dicho`, `confirmada`. `programada` se sigue mandando, **calculada**: la hora a la que se llegaría, o a la que se llegó. Se mueve sola si el día se corre |
| Aceptar una cotización | ya no pone fecha: queda por agendar y `Cotizacion.visita` es nula hasta que alguien la ponga |
| `POST /visitas/:id/cerrar` | ya no crea la siguiente preventiva. Admite `resueltos`, si no son los que dijo el técnico |
| `mantenimientoVence`, y `proxima` del informe | salen del mismo sitio que la agenda |
| `POST /visitas/:id/empezar` y `/enviar` | anotan además el «llegué» y el «terminé», si no los había marcado |
| `POST /sistemas/:id/visitas`, `PUT /visitas/:id`, `POST /visitas/:id/cancelar` | siguen para la app de antes: ponen, mueven y cancelan sin pasar por una propuesta |

## La oficina

`GET /agenda`. Sin `desde`, desde el lunes de esta semana. Claves: `ahora, hoy, zona, semana, dias, tecnicos, jornadas, porAgendar, avisos, visitas, casas, ausencias, descartes`.

Las horas son **minutos del día** (510 son las 8:30). Lo que marcó el técnico lleva `real: true`; lo demás es estimado y se escribe con «≈».

```json
{ "hoy": "2027-01-11", "dias": [{"dia": "2027-01-11", "feriado": null}, "…"],
  "tecnicos": [{"id": "e205bc46-…", "nombre": "Rafael Demo", "base": null, "semana": null, "trabaja": true}, "…"],
  "jornadas": [
    {"tecnico": "e205bc46-…", "dia": "2027-01-11", "turno": {"desde": 480, "hasta": 1080}, "km": 0, "estimado": true, "camino": 0, "trabajo": 240, "avisos": [],
     "paradas": [
       {"visita": "944c2c32-…", "casa": "c5207d4d-…", "estado": "puesta", "llega": 510, "termina": 750, "real": {"llega": false, "termina": false}, "km": null, "dicho": null, "tarde": 0,
        "motivos": [
          {"id": "alerta:a1443cff-…:critica:0", "tipo": "alerta", "texto": "El inversor reporta una falla", "grave": true, "minutos": 120, "techo": false, "…": "…"},
          {"id": "solicitud:01d4c239-…", "tipo": "solicitud", "texto": "La nave no está produciendo", "grave": false, "minutos": 120, "…": "…"} ],
        "sumados": [{"id": "solicitud:01d4c239-…", "…": "…"}], "sobran": [], "luego": []} ]}, "…" ],
  "porAgendar": [
    {"casa": "ec3c7f7f-…", "visita": null, "grave": false, "desde": 1795492800000, "minutos": 210, "vuelve": null,
     "motivos": [{"tipo": "mantenimiento", "texto": "Mantenimiento", "…": "…"}, {"tipo": "cotizacion", "texto": "Limpieza y ajuste de estructura", "…": "…"}]}, "…" ],
  "visitas": [{"id": "085b4cd4-…", "casa": "4f57f8b8-…", "tecnico": "e205bc46-…", "dia": "2027-01-16", "orden": 540, "dicho": null, "confirmada": null, "motivos": ["mantenimiento:4f57f8b8-…:2027-01-16"], "tipo": "preventiva", "informe": "programada", "…": "…"}, "…"],
  "casas": [{"id": "c97a42fa-…", "nombre": "Villa Naco", "cliente": "Ana Demo Pérez", "telefono": "809-555-0101", "sector": "Naco", "provincia": "Distrito Nacional", "lugar": {"latitud": 18.486, "longitud": -69.931}, "instalo": "e205bc46-…"}, "…"],
  "avisos": [], "ausencias": [], "descartes": [] }
```

- `avisos` son **todos** los de hoy en adelante, sean o no de esta semana, con su `tecnico` y su `dia`. Vacío es que no hay nada que decidir.
- `km` nulo: no se sabe de dónde sale. Mientras un técnico no tenga `base`, el camino a su primera casa no se cuenta.
- `vuelve`: `{visita, dia, porque, nota?}`. `nota` es lo que dijo el técnico: «Falta un fusible de 200 A».
- `descartes`: lo que alguien descartó y sigue abierto donde nació, para contestarlo o cerrarlo allí.
- `trabaja: false`: ya no es técnico y le quedan visitas. No se le propone nada.

### Proponer, aceptar y deshacer

`POST /agenda/propuestas` con `{"casa": "c97a42fa-…"}`. La primera es la recomendada:

```json
[ {"razon": "Rafael Demo pasa cerca el miércoles, +6 km. Es quien la instaló", "visita": "9e4ddb8c-…", "llega": 480,
   "consecuencia": {"texto": "A 2 se les llega a otra hora", "mueve": [], "corre": [{"visita": "4d3d16fa-…", "de": 480, "a": 612}, "…"], "avisos": [], "km": 5.97},
   "decision": {"visitas": [{"antes": null, "despues": {"id": "9e4ddb8c-…", "dia": "2027-01-13", "…": "…"}}], "ausencias": [], "descartes": [], "visto": {"casa|c97a42fa-…": "", "…": "…"}}},
  {"razon": "Lo antes posible: Rafael Demo, mañana. Es quien la instaló", "consecuencia": {"texto": "A 1 se le llega a otra hora", "…": "…"}, "…": "…"} ]
```

Se acepta mandando `decision` **tal como llegó** a `POST /agenda/decisiones`, que contesta `{"deshacer": {…}}`. Deshacer es mandar eso a la misma ruta, y su respuesta sirve para rehacer. `remedios` y `descartar` devuelven lo mismo; `poner`, además, la `jornada` como quedaría.

Si no puede ser, 409 y no se guarda nada: hay que volver a pedir `/agenda` y enseñar cómo quedó.

```json
{"codigo": "cambio", "mensaje": "Alguien lo cambió mientras tanto. Mira cómo quedó."}
```

`empezada`: el técnico ya está allí. `tarde`: ese día ya no puede ser.

Los `remedios` piden `que`: `aviso` y `otro_dia` (con `visita`), `cancela` (`visita`, `porque`), `urgencia` (`casa`) y `no_viene` (`ausencia: {id, tecnico, desde, hasta}`, con un `id` nuevo). Quitar una ausencia o recuperar un descarte es una decisión con esa fila en `antes` y `despues: null`:

```json
{"visitas": [], "ausencias": [{"antes": {"id": "88c67d4d-…", "tecnico": "e205bc46-…", "desde": "2027-01-13", "hasta": "2027-01-13"}, "despues": null}], "descartes": [], "visto": {}}
```

`PUT /agenda/visitas/:visita` no mueve a nadie, así que se guarda sin preguntar, y también contesta `deshacer`. Solo cambia lo que se manda. Cambiar `dicho` quita la confirmación: era a otra hora.

### WhatsApp

```json
{"texto": "Hola, Ana. El miércoles 13 de enero pasa Rafael Demo, de Electsun, por Villa Naco: Se apaga por las noches. ¿Le viene bien?", "whatsapp": "https://wa.me/18095550101?text=…"}
{"texto": "*Miércoles 13 de enero* · Rafael Demo\n\n*1. ≈ 8 am · Villa Naco*\nSe apaga por las noches\nLlevar: Multímetro, Pinza amperimétrica DC, …", "whatsapp": "https://wa.me/?text=…"}
```

El del técnico abre WhatsApp y pregunta a quién: no guardamos su teléfono.

## El técnico

`GET /agenda/mia`: `dias` son jornadas como las de arriba, ya calculadas; `visitas`, lo que hace falta para pintarlas; `agenda`, lo mismo sin calcular, para seguir sin señal.

```json
{ "hoy": "2027-01-11", "dias": [{"dia": "2027-01-11", "paradas": ["…"], "…": "…"}, "…"],
  "visitas": [{"id": "085b4cd4-…", "tipo": "preventiva", "informe": "programada", "avance": 0, "sistema": "Residencial Los Jardines", "sector": "Los Jardines", "con": [], "confirmada": false,
    "contacto": {"nombre": "Pedro Demo Martínez", "telefono": "809-555-0201", "direccion": "Calle de Ejemplo 4, Los Jardines (dirección ficticia)", "latitud": 19.462, "longitud": -70.684},
    "llevar": [{"id": "multimetro", "nombre": "Multímetro", "cantidad": 1, "listo": false, "…": "…"}, "…"]}, "…"],
  "agenda": {"ahora": 1799670600000, "zona": "America/Santo_Domingo", "hechos": [], "motivos": ["…"], "…": "…"} }
```

Sin señal, el teléfono añade lo que marcó a `agenda.hechos`, pone la hora en `ahora` y llama a `jornada(agenda, yo, dia)` de `@electsun/agenda`. Hay una prueba de que da lo mismo que el servidor al volver.

```json
{"id": "5f0c…", "visita": "9e4ddb8c-…", "que": "termine", "cuando": "2027-01-13T14:10:00.000Z", "resueltos": ["solicitud:16afb1b8-…"], "nota": "Falta un fusible de 200 A"}
```

- El `id` lo pone el teléfono. Repetido, atrasado o en desorden, 200 igual. `cuando` es la hora a la que pasó; si va adelantada, vale la de llegada.
- `resueltos` va en `termine`, y solo ahí. Lo que no esté vuelve a estar por agendar.
- Si la oficina se la pasó a otro mientras no tenía señal, lo que hizo cuenta y la visita vuelve a ser suya ese día.

| «Tengo un problema» | |
|---|---|
| No hay nadie | hecho `nadie`. La visita vuelve a la oficina con lo anotado |
| Falta una pieza | hecho `termine`, con lo que sí quedó en `resueltos` y qué falta en `nota` |
| No me da tiempo | `PUT /visitas/:id/preparacion` con `duracionMin`, el total. Las demás se corren solas, y si una se sale de lo que se le dijo, la oficina recibe el aviso |
| No puedo seguir hoy | `POST /agenda/no-puedo` con `{id, desde, hasta}`. Lo que no ha empezado vuelve a por agendar. Si está dentro de una, antes `termine`. Una vez enviado, lo deshace la oficina |

## El cliente

```json
{"visita": {"id": "9e4ddb8c-…", "dia": "2027-01-13", "dicho": null, "estado": "puesta", "tecnico": "Rafael Demo", "con": [], "motivos": ["Se apaga por las noches"], "confirmada": false, "llega": null}, "toca": null}
{"visita": null, "toca": "2027-02-12"}
```

- `llega` solo viene cuando el técnico ya salió hacia allá. Antes sería una hora que se mueve sola.
- `toca`: el próximo mantenimiento, si no hay visita puesta. Nulo si no se sabe.
- `POST /visitas/:id/confirmar` manda lo que estaba viendo, `{"dia": "2027-01-13", "dicho": null}`. Si ya no es eso, 409 `cambio`.
- `GET /visitas/:id/otros-dias` da los que de verdad caben, por la mañana o por la tarde, y nada de por qué: `[{"dia": "2027-01-14", "dicho": {"desde": 0, "hasta": 720}}, "…"]`. Vacío si el técnico ya va de camino o ya terminó.
- `POST /visitas/:id/otro-dia` con `{"de": {…}, "a": {…}}`, uno de esos. Queda confirmada. Si se ocupó entretanto, 409 `ocupado`.

## De dónde sale cada motivo

| Motivo | Cuándo pide ir |
|---|---|
| `alerta` | la que pide contactar con nosotros, o crítica. Nunca las de la calle ni las de garantía. Sin conexión, a las 24 h: un corte de internet suele volver solo |
| `solicitud` | mientras no se cierre. Si nació de una alerta que también espera, no suma tiempo |
| `cotizacion` | aceptada, hasta que su hallazgo se resuelva |
| `averia` | anotada en una visita ya enviada y sin cotizar: `averia`, `danio_fisico`, `inversor`, `bateria` o `monitoreo`. Una mejora, solo cuando se acepta su cotización |
| `mantenimiento` | el próximo, dos semanas antes de que toque |

Duración mientras nadie diga otra: mantenimiento 90 min, reparación 120, puesta en marcha 240. Horario mientras un técnico no tenga el suyo: lunes a sábado, de 8 a 6.

La lluvia fuerte es de 10 mm o más entre las 7 am y las 7 pm, y solo se mira en el pronóstico ya guardado: la agenda no espera a nadie de fuera.

## Dos a la vez

Todo lo que cambia la agenda pasa por un candado de PostgreSQL: se carga, se comprueba y se escribe de una vez. Probado con dos servidores sobre la misma base (`test/dos-oficinas.test.ts`, con `pnpm test:pg`). Quitando el candado, treinta decisiones a la vez dejaron diez visitas en tres casas; con él, nunca más de una por casa.

## Tiempos

En la Legion Go, con PostgreSQL 18 en Docker: 14 técnicos, 100 casas, 485 visitas cerradas, 57 puestas esta semana y 15 filas por agendar. Mediana de once, y la peor.

| | Mediana | Peor | |
|---|---|---|---|
| `GET /agenda` | 22 ms | 23 ms | 105 KB; 15 ms son de leer la base |
| propuestas | 22 ms | 35 ms | |
| remedios, urgencia | 38 ms | 52 ms | |
| remedios, un técnico no viene en toda la semana | 31 ms | 36 ms | |
| guardar una decisión | 19 ms | 21 ms | |
| `GET /agenda/mia` | 129 ms | 145 ms | lo lento es la lista de qué llevar, que lee cada casa aparte |
| `GET /sistemas/:id/visita` | 20 ms | 23 ms | |
