# Auditoría interna 3

26 de diciembre de 2026, sobre `20af4db`. Alcance: `apps/api`, `packages/contracts` y `apps/web/src/fuentes/real`, en lo añadido desde la entrega 09. Hecha por un agente que no escribió el código.

**Recuento: 2 críticos, 9 importantes, 10 menores.** Tres menores están sin reproducir y se dice en su fila.

## Cómo se probó

- Copia limpia del commit con PGlite en memoria y datos de la demostración. No se tocó la demo en marcha ni ningún inversor.
- Guiones en `aud3/`. **Cada prueba pasa cuando el fallo existe**: al arreglarlo tiene que fallar, y entonces se le da la vuelta.
- Para repetirlos: copiar `aud3/api/*` a `apps/api/test/` y `aud3/web/*` a `apps/web/pruebas/`, y lanzar `vitest run --maxWorkers=1 <archivo> --silent=false`. `aud3/corre.sh` es el lanzador que usé, con la ruta de mi copia.
- Los tiempos son de la Legion con PGlite, que corre dentro del mismo proceso. Con PostgreSQL aparte cambiarán. Lo de 300 sistemas es una cuenta a partir de 1 o de 40, no una medida.

## Críticos

| # | Dónde | Qué pasa y con qué entrada | Cómo se reproduce | Arreglo más pequeño |
|---|---|---|---|---|
| C1 | `apps/api/src/consultas/sistemas.ts:23`, `apps/api/src/rutas/visitas.ts:42`; `apps/web/src/pantallas/visita/Guardado.tsx:9`, `apps/web/src/fuentes/real/subidas.ts:77` | **El trabajo hecho sin señal se puede perder entero.** El técnico trabaja sin señal y mientras la oficina cancela la visita o se la pasa a otro. Al volver la señal, empezar, hoja, foto, firma y envío dan 404 si solo veía la casa por esa visita. Si además la tiene asignada y se reasignó, la hoja entra y la firma no (403). La cola lo aparta y la app enseña «No entró». **Ese aviso es un botón: un toque, sin preguntar, borra lo apartado y las fotos del teléfono.** No hay forma de reintentarlo | `aud3-varios` «S-b», `aud3-visitas` «S-b» y `aud3-cola` «S-b». El borrado del archivo de la foto en IndexedDB está leído, no ejecutado | Dos cosas. En la web: que tocar el aviso enseñe la lista y pida confirmar, con «Reintentar». En el servidor: aceptar lo de quien está en `visitas.tuvieron`, como ya hacen `marcar` y soltar, y guardarlo aunque la visita sea de otro o esté cancelada |
| C2 | `apps/api/src/rutas/visitas.ts:271-277`; `apps/web/src/fuentes/real/subidas.ts:52`, `tienda.ts:49` | **«No quedó resuelto» se convierte en «resuelto».** Al enviar, el servidor anota su propio «terminé» con todos los motivos resueltos y luego llega el del técnico. Al cerrar gana el de hora más temprana. Con el reloj del teléfono 2 s adelantado gana el automático: la solicitud del cliente se cierra y la nota («Falta el fusible») no cuenta. La web no corrige desvíos de menos de 5 s. La pantalla de cierre de la oficina no manda `resueltos`, así que nadie lo ve | `aud3-visitas` «S-a»: a −1 s la solicitud sigue abierta; a +2 s queda `cerrada` | En `marcar`, un `termine` del técnico sustituye al automático de esa visita. O que `enviarVisita` reciba el `termine` y no invente otro |

## Importantes

| # | Dónde | Qué pasa y con qué entrada | Cómo se reproduce | Arreglo más pequeño |
|---|---|---|---|---|
| I1 | `apps/api/src/alertas.ts:310-315`, `consultas/suelto.ts:16` | **Un inversor suelto puede frenar la entrada de datos de todos.** Si el aviso se da por resuelto (cerrar la visita lo hace) y el inversor sigue suelto, cada lectura de los diez minutos siguientes relee todo el tramo suelto, hasta tres días. Medido: **1625 ms por lectura con 72 h, frente a 9 ms** (653 ms con 24 h). La cola del broker es una sola: mientras tanto esperan todos los Links | `aud3-costo` «dado por resuelto a mano», con `AUD3_HORAS=72` | Antes de la línea 313: si `antes.hasta` es de hace menos de `ESPERA_VOLVER_MS`, volver sin mirar atrás |
| I2 | `apps/api/src/consultas/historia.ts:63` y `:232`; lo esperan `historia.ts:363`, `analisis.ts:36` y `:294`, `ficha-sistema.ts:30`, `pronostico.ts:102`, `rendimiento-flota.ts:24` | **Quien abre su historia espera a que se sumen todas las casas.** Con 40 casas por sumar, de 36 ms a 1214 ms; a 300 serían unos 9 s. Además se repite cada 30 s: 33 ms por sistema y día son 10 s de cada 30 con 300 sistemas, y 20 s antes de las 2 pm, que también rehace ayer. Sumado a la ingesta (60 lecturas/s × 7 a 9 ms), **no cabe en un proceso con PGlite**. Con PostgreSQL falta medirlo | `aud3-varios` «C-a» y `aud3-costo` «sumar de nuevo un día» | Que esas rutas sumen solo su sistema, y que `consolidarDia` no traiga `medidas` de los días vecinos |
| I3 | `apps/api/src/alertas.ts:341` y `:119`, `:233` | **Un apagón de 30 min se guarda como 3 h.** Se va la luz, cae internet y la luz vuelve antes que internet. El Link manda primero la lectura de ahora, que cierra el apagón con la hora actual. Cuando llega de la cola el «volvió la luz» con su hora real, ya no hay nada abierto y se ignora. `/calle` y la historia dicen 180 min como medido | `aud3-apagon` | En `deEvento`, un fin con hora anterior al `hasta` del último apagón, y posterior a su `desde`, corrige ese `hasta` y su episodio |
| I4 | `apps/web/src/fuentes/real/cola.ts:78-84`, `subidas.ts:58` | **Dos pestañas abiertas se borran la cola.** Cada una guarda su lista entera encima de la otra. Lo anotado en la primera desaparece del teléfono al anotar algo en la segunda; se pierde si la primera se cierra antes de subir | `aud3-cola` «S-g» | `navigator.locks` para que solo una pestaña lleve la cola, o releer y mezclar antes de escribir |
| I5 | `apps/api/src/rutas/agenda.ts:192`, `consultas/motivos.ts:132` | **Lo «resuelto» no se comprueba.** Con `resueltos` de otra casa, al cerrar se cierran la solicitud y el aviso de esa otra casa. Hace falta conocer sus identificadores. Con `solicitud:abc`, cerrar la visita da 500 cada vez, y el técnico ya no puede quitar la marca | `aud3-visitas` «P-a», las dos | En `marcar`, quedarse solo con motivos de esa casa. En `darPorResueltos`, filtrar por sistema |
| I6 | `apps/api/src/rutas/visitas.ts:351, 450, 498, 535, 544, 563, 579, 589, 606` | **Otro técnico escribe en una visita que no es suya.** Con la casa asignada puede contestar, subir y borrar fotos, anotar averías, cambiar equipos, enviarla y cancelarla. El campo y corregir o quitar un hallazgo sí contestan 403 | `aud3-visitas` «P-b» (`quitarCambio`, leído) | `exigirQueVaya` en las que faltan, dejando pasar a `tuvieron` para no agravar C1 |
| I7 | `apps/api/src/consultas/visitas.ts:155` y `:163` | **El cliente lee notas del técnico.** En el informe cerrado le llegan la nota de cada cambio de equipo y las `:nota` de la hoja. El historial sí esconde la primera. La auditoría 02 de funciones ya lo señaló (M8) | `aud3-visitas` «P-c» | Para el cliente, quitar `nota` de `cambios` y las claves `:nota`, o avisar al técnico de que se publican |
| I8 | `apps/api/src/rutas/visitas.ts:365-389` | **La hoja se rellena con una lectura de otra hora.** «Empezar» sale de la cola cuando hay señal y toma la lectura de ese momento. Con una visita de mediodía que sube a las 9 pm: paneles 0 W y batería 33 %, marcados «del inversor». Lo que el técnico no contestó se queda así, y la llegada, si no la marcó, también queda a las 9 pm | `aud3-varios` «S-f» | Que `empezar` lleve su hora y, si es de hace más de unos minutos, no rellene o use el tramo de esa hora |
| I9 | `apps/api/src/rutas/visitas.ts:525`; `apps/web/src/fuentes/real/api.ts:65` | **La foto queda con la hora de la subida.** Hecha a las 7 am y subida a mediodía, dice mediodía. La web sabe la hora buena y no la manda | `aud3-visitas` «S-j» | Mandar `tomada`, aceptarla si no es futura y guardar aparte cuándo se recibió |

## Menores

| # | Dónde | Qué pasa y con qué entrada | Cómo se reproduce | Arreglo más pequeño |
|---|---|---|---|---|
| m1 | `apps/api/src/rutas/visitas.ts:535` y `:579` | Repetir `DELETE /fotos/:id` o `/cambios/:id` tras perder la respuesta da 404: la app dice «No entró» de algo que sí entró | `aud3-visitas` «S-c» | En la cola, dar por hecho un 404 al quitar |
| m2 | `apps/web/src/fuentes/real/subidas.ts:31` | Si se pierde la respuesta del envío y la oficina cierra antes del reintento, llega `bloqueada` en vez de `enviada`: rechazo falso, y el «terminé» del técnico no sale | `aud3-visitas` «S-d» (el código de error; el efecto en la cola, leído) | Tratar `bloqueada` igual, y seguir con `marcar` |
| m3 | `apps/api/src/rutas/visitas.ts:450` | Las respuestas no llevan hora: una vieja que sale tarde de otro aparato pisa la nueva. El campo sí la lleva | `aud3-visitas` «S-e» | Hora por respuesta, como en `campo` |
| m4 | `apps/web/src/fuentes/real/api.ts:50`, `cola.ts:98` | Los envíos no tienen tope de tiempo: con una conexión muda la cola se queda en «Subiendo» hasta que el navegador la corte | `aud3-cola` «S-i», con un envío que nunca contesta | `AbortSignal.timeout` de un minuto; más para fotos |
| m5 | `apps/api/src/alertas.ts:68`, `servidor.ts` (`/vivo`) | Al cliente le llega por el vivo el aviso con el detalle del técnico («Mira la tensión y la frecuencia…»). La web de ahora no lo usa | `aud3-varios` «P-d» | Armar el texto con el rol de quien escucha |
| m6 | `apps/api/src/consultas/numerar.ts:9` | Desde las 8 pm del 31 de diciembre numera con el año siguiente | `aud3-varios` «D-c» | El año de `diaLocal` |
| m7 | `apps/api/src/servidor.ts:225` y `:240` | Si falta el archivo en el disco, contesta 500 con un error interno en inglés. Probado con un documento; la foto usa el mismo código | `aud3-varios` «F-a» | Comprobar que existe y contestar 404 |
| m8 | `apps/api/src/consultas/historia.ts:410` y `:412` | Cada 6 h la limpieza busca solo por `ts`, y las claves empiezan por `sistema_id`: recorre las tablas enteras. A 300 sistemas, unos 15 millones de lecturas y 35 millones de tramos | **Sin reproducir**: sale del esquema | Limpiar sistema por sistema, que sí usa la clave |
| m9 | `apps/web/src/fuentes/real/subidas.ts:58` | Guarda primero la cola y después los rechazos: si la app muere entre las dos, o ya no cabe la segunda, lo rechazado no está en ninguna | **Sin reproducir** | Escribir antes los rechazos |
| m10 | `apps/api/src/consultas/analisis.ts:219` | El ahorro anual divide entre los días con datos y cuenta como enteros el de hoy y los que van a medias: sale algo bajo | **Sin reproducir** | Solo días cerrados y con cobertura de 0,8 |

## Parecía sospechoso y está bien

- **Sistema ajeno:** 178 peticiones a las rutas con `:id`, con un cliente y un técnico sin relación con la casa. Todas contestan 403 o 404 (`aud3-permisos`). Sin probar así: `/cambios/:id` y `/escaneos/:id`, que pasan por la misma comprobación.
- **Dinero:** recorridas las rutas de lectura generales, de sistema y de visita, al técnico no le llega ningún importe. Al cliente no le llegan teléfonos de técnicos, seguimiento, motivos de ajuste ni notas del campo.
- **Regla dura:** todo lo que sale por cable, TCP o Bluetooth pasa por `exigirLectura`, que solo deja 03 y 04. Las órdenes al Link son tres (identificar, escanear, ritmo) y ninguna escribe. Pasan las 74 pruebas de bloqueo y Bluetooth.
- **Migraciones 0010 a 0019:** pasan sobre datos anteriores sin perder filas. No existe la 0009: el diario salta de la 0008 a la 0010 y no afecta. No medí cuánto bloquean con una base grande.
- **Documentos:** el nombre con `../`, comillas o saltos de línea sale limpio; el tipo se mira por contenido; el tope es 15 MB; quien no lo ve recibe 404.
- **CSV:** las fórmulas se neutralizan, también tras `;` o salto de línea.
- **Repetidos:** soltar visita, «no puedo», los hechos, las fotos, los documentos y los hallazgos se pueden mandar dos veces sin duplicar.
- **Apagón entero sin internet:** entra por el evento que el Link guarda con su hora, aunque las lecturas atrasadas no abran avisos (leído).
- **Escaneo comparado:** no compara si cambiaron el inversor entre medias (leído).

## Lo que no se probó

PostgreSQL, un teléfono real, 300 sistemas de verdad y la batería completa, que ya pasó en GitHub. `migracion.test.ts` entera no acabó en 110 s en esta máquina, ni tampoco el grupo 0003 a 0008; una a una, o en grupos más pequeños, pasan las 16. No encontré la causa.
