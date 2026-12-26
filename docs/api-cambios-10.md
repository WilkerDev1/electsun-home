# API, entrega 10: contra qué se juzga lo producido

Sin migración. Los campos nuevos son opcionales en el contrato.

## Lo esperado, en el plano del panel

`esperadoDia` pasa la irradiancia horizontal de cada mes al plano de cada string, con su inclinación, su azimut y los vatios de su propio panel (`packages/sol`, hora a hora). Cambia `/rendimiento`, `/flota`, `/ficha` y la salud.

| Panel a 15° al sur, frente al suelo | dic | jun |
|---|---|---|
| API | 1,17 | 0,93 |
| PVWatts v8.5 (NREL, NSRDB) | 1,22 | 0,93 |

Con cinco orientaciones, cada mes queda a menos del 7 % de PVWatts y el año a menos del 4 %; con la inclinación de la latitud, a menos del 2 % de NASA POWER. Las cifras de referencia están en `test/dominio.test.ts`, para un punto genérico de Santo Domingo. PVGIS estaba fuera de servicio. La irradiancia horizontal sigue siendo la de Santo Domingo para todo el país.

- `supuesto: ['inclinacion' | 'orientacion']` en `/rendimiento`, en `hoy` de la ficha y en cada sistema de `/flota`. Sin inclinación se supone horizontal; con inclinación y sin azimut, al sur. Vacío: está todo anotado. La salud también lo dice.
- Si de un string no se sabe la potencia del panel, no hay `esperado` (`sin_potencia`): sumar solo los demás daría de menos.
- Dos strings distintos en una misma entrada: la tensión límite es la mayor de las dos y la corriente, la suma, cada una con su ficha. Lo perdido por un string caído se reparte por vatios, no por número de paneles.

## Batería llena

Un día cuenta como lleno si entre las 10 y las 16 la batería pasó dos horas al 98 % o más, sin ayudar a la casa y sin entregar a la calle (o el sistema es aislado). Esos días no se comparan con lo esperado. Si sus tramos de cinco minutos ya no se guardan (400 días), basta con que llegara al 98 % sin haber entregado.

- Motivo nuevo de dato ausente: `bateria_llena`, en `rendimiento` de `/flota` y en `frenteALoEsperado` y `frenteADespejado` de `/rendimiento`, cuando quedan menos de cuatro días que comparar.
- `diasLlenos` en `/rendimiento` y en cada uno de sus puntos.
- No abre caso `produccion_baja`. La salud explica: «La batería se llena casi a diario y los paneles se frenan: no se puede saber cuánto más darían.»
- Un híbrido del que no se lee la potencia de la calle no se da por lleno: no se sabe si entrega.

## Por dónde lee el Link

`estado.via` (Link → servidor) y `diagnostico.via`: `bluetooth`, `rs485` o `red`. Nulo si el Link es anterior y no lo dice; no se deduce del puerto. **El servidor se actualiza antes que los Link**: uno anterior rechaza el campo.

## Un grupo de paneles que nunca ha dado nada

Aviso `grupo_sin_ver`, solo para técnicos y administradores:

```json
{ "codigo": "grupo_sin_ver", "gravedad": "aviso", "titulo": "Hay 18 paneles anotados y solo se ven dos grupos de tres",
  "detalle": "String 3 (entrada 3): sin tensión ni corriente desde la primera lectura. Comprueba si está conectado o corrige lo anotado.",
  "tecnico": "Entrada 3 con 0 V y 0 A" }
```

- Sale tras media hora de sol en que otra entrada sí da. Se cierra en cuanto se corrige lo anotado, o al llegar corriente o tensión.
- No es un string caído. Si el grupo dio algo alguna vez, o tiene tensión sin corriente, sí lo es.
- Una entrada sin string anotado no avisa. Una medida que el equipo no da, tampoco.
- En la ficha es un caso `aviso_equipo` con `grupos {paneles, anotados, vistos}`. No he añadido una clave de caso porque `apps/web` las lista todas y dejaría de compilar.
- Mientras siga abierto, lo esperado no cuenta ese grupo. No cambia la situación ni la salud.
- Al cliente no le llega por ningún lado: ni avisos, ficha, `/flota`, historial o vivo, ni puede marcarlo o pedir ayuda con él.
