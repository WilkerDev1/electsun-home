# API 18: lo que encontró la auditoría 4

Base `4d1d7ed`. Una migración (0023). Sin rutas nuevas. Los campos nuevos de las respuestas son opcionales; dos entradas se estrechan (al final).

## I1. Una visita vieja no devuelve la entrada

- Lo hecho sin señal en una visita que ya no es de uno entra hasta **7 días** después de la última vez que lo fue (`visitas.dejaron`). Después, 403 `no_es_tu_visita` y nada cambia: lo suyo sigue en el teléfono.
- Dentro del plazo, la visita recuperada o la aparte se deja **escribir y leer lo que él anotó**, y nada más. No da la casa, ni teléfono, ni series, ni lecturas del inversor, ni `/acceso`. Todo queda guardado y la oficina lo ve.
- Si la oficina se la vuelve a dar (día, técnico o acompañante), es suya como cualquier otra.
- La agenda del técnico sigue diciendo el nombre y el punto en el mapa de esa visita, sin contacto: ya los tenía.
- C1 sigue entero: `auditoria3-visitas` pasa sin tocarla.

De las visitas anteriores a la migración no se sabe el día en que se quitaron: vale el del envío, el cierre o la cancelación y, sin ninguno, el de la migración.

## I2. Anotar en la instalación después de irse

Solo quien empezó, llevó o acompañó la visita **y** tiene algo suyo que prueba que llegó: su «llegué» o «terminé», o algo anotado en la hoja. Vale de una hora antes a 24 después, durante 7 días. Mirar un paso no cuenta, ni un «llegué» que puso la oficina.

## I3. La energía que nadie dio

- Ninguna fuente pasa de lo que dio: los paneles, de lo producido; la calle, de lo comprado; la batería, de lo que entregó. Lo que falte va en `origenConsumo.sinOrigen`.
- `origenConsumo.generador` y `repartoEnergia.generador` (`casa`, `bateria`, `resto`) salen si el equipo mide la planta eléctrica: Deye y LuxPower LXP. Solo dan potencia, no un contador: el día se suma si hay lecturas de al menos el 90 %.
- La planta no es propia: no cuenta en la autonomía ni en el ahorro.
- Si falta por saber más de un 5 % de lo que gastó la casa, `autonomia` y `ahorroEstimado` van nulos con `totales.motivo: 'sin_origen'`. El mismo motivo, nuevo en `Motivo`, sale en `/ahorro`: autosuficiencia, ahorro, puntos, `propia` y todo `dinero`. En `porMes` no sale un mes del que no se sabe.
- **Quien pinte `origenConsumo` debe pintar también `sinOrigen` y `generador`**: sin ellos las partes ya no llegan al total.

**Los días guardados.** La migración les pone el tope del sol. Después, cada 30 segundos, se vuelven a repartir 150 con sus tramos, del más nuevo al más viejo. Sus totales no se tocan, salvo un consumo que se calculó sin contar la planta. Los tramos se guardan 400 días. **Los días más viejos no se pueden rehacer:** se quedan con el tope (`diarios.regla = 0`), lo que pasara del sol queda sin origen, y no se sabrá si fue la planta.

## I5. La ficha acaba igual en cualquier orden

- Lo quitado no vuelve por una corrección, sea de antes o de después.
- El tipo de lo añadido por aquí es lo último dicho. Lo que ya estaba desde el alta no cambia de tipo: esa corrección espera entera.
- Un panel no se quita ni deja de serlo mientras un string lo use. Si se quitó y después llega ese string, el panel vuelve como estaba y es el «quitar» el que espera.

Queda fuera `deshacer`: lo que ya entró en la ficha no se deshace, se corrige. Si el «deshacer» llega antes que su cambio, ese cambio no entra.

## Dos técnicos que terminan a horas distintas

Era un fallo: mandaba el primero en irse, y lo que hacía el segundo después del envío se rechazaba.

- Vale el «terminé» del **último en irse**. Lo que dijo cada uno de los demás va en `cierre.otros`.
- Que uno envíe no deja fuera al otro: puede seguir anotando hasta que diga que terminó.
- Si la oficina cerró sin esperarlo, lo suyo se guarda en una visita aparte. Si solo llega su «terminé» y fue el último, se vuelve a abrir lo que dejó pendiente, salvo que lo decidiera la oficina.

## Menores

- **m3.** En la foto de una pieza, `que` es obligatorio. `lecturaId` tiene que ser de una lectura de ese sistema: si no, 409 `falta_lectura`.
- **m4.** `PUT /sistemas/:id` ya no admite `strings`: no lo usaba nadie. Se cambian con `/instalacion/cambios`.
- **`/calle`.** Cada corte de `cortes[]` trae `cubrio`: `si`, `no` o nulo si no se sabe. Sin batería no viene. El `cubrio` del periodo se cuenta desde esa lista.

## Migración 0023

Columnas nuevas: `visitas.dejaron`, `diarios.generador`, `diarios.origen_generador`, `diarios.regla` y `cambios_instalacion.quitado`. Rellena `dejaron` y pone el tope del sol. No borra nada.
