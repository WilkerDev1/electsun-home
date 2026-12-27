# API 19b: leer varios inversores y sumarlos

Base `00f3adc` (`refs/electsun/i4`). Una migración (0025). Segunda de cuatro.

## Con un solo inversor, nada cambia

Ni un campo nuevo en sus respuestas ni una fila en las tablas nuevas. Guardar una lectura le cuesta las mismas consultas que antes.

## Cómo se guarda

- Lo de cada inversor va en `crudo_inversor`, `ultimos_inversor`, `cubos_inversor` y `diarios_inversor`. Lo de la planta sigue en las tablas de siempre y sale de ahí.
- Lo que se guardó habiendo uno solo se queda donde está, y se apunta de quién era. Las lecturas atrasadas de aquella época van a su sitio.
- El que sustituye a otro continúa su historia.

## Qué dice el total

| Dato | De dónde sale |
|---|---|
| Paneles, batería | La suma de todos |
| Calle | Solo del que tiene la pinza de la entrada. Nunca se suma |
| Casa | Lo que saca cada inversor más la calle. Si alguno no da una salida que valga, paneles más batería más calle, con `cargaCalculada: true` |
| Carga de la batería | La media si se parecen (5 puntos). Si no, no hay |
| Temperaturas | La peor |

Si falta uno, el total **no está**. En su lugar, con los mismos nombres que el paquete:

```json
"inversores": { "leidos": 4, "de": 5 },
"ausentes": { "pv.potencia": { "porque": "faltan_inversores", "van": { "valor": 201300, "leidos": 4, "de": 5 } } }
```

- `porque`: `faltan_inversores`, `falta_pinza_de`, `falta_lectura`, `distintas` (baterías con cargas distintas) o `del_grupo` (su contador lleva lo de todos).
- Un inversor cuenta como leído si contesta **y** se saben sus paneles. Con un string sin inversor, al que no lea esa entrada ni dé un total le falta algo: no sale «5 de 5».
- `porInversor`: por `equipos.id`, lo de cada uno. Es lo que espera `lecturasDe` del paquete. Hay que descartar los que traen `antigua: true`.

## Contar doble en paralelo

Se compara lo que declara cada inversor con la suma de sus entradas.

1. Se parecen (hasta un 20 % y 150 W de más): vale lo declarado.
2. Declara bastante más: es el total del grupo. Vale lo de sus entradas, y va en `porInversor[id].pvPropio`. Su contador del día tampoco cuenta.
3. No da sus entradas: vale lo declarado, y el total lleva `pvEstimado: true`.

## Historia

- El día de la planta es la suma del día de cada uno. Uno que calla a media mañana no parte el día si se le oye al final, porque su contador siguió.
- Un tramo o un día al que le falta alguno lleva `pv: null` y `van`. No entra en comparaciones, récord, salud ni pronóstico.
- **En varios días juntos** (semana, mes, año) sí se suma lo que se supo, y `diasIncompletos` dice cuántos días son así.
- `Dato` lleva `van` cuando el motivo es `incompleto`: `produccionW`, `hoyKwh`, `generacionKwh`.
- En la flota, el total de todos suma lo que se sabe de cada sistema y `resumen.incompletos` dice de cuántos no es entero.

## Varios Links

- Uno por inversor. El que sobre, 409 `sistema_con_link`.
- `/monitoreo` lleva `links[]` con todos. Hay conexión si la tiene uno, y no se avisa de «sin conexión» mientras se oiga a otro.
- Desvincular, escanear, identificar y cambiar el ritmo piden `?link=` si hay más de uno. Sin él, 400 `cual_link`. Uno de otro sistema, 404.
- Un Link que no se sabe a cuál lee cuenta igual. Al saberse, lo suyo pasa a ese inversor.

## La demo

«Parque Industrial Norte», ficticia: 630 paneles, 35 strings, 5 inversores, un Link en cada uno. El string 17 da el 62 % y el cuarto inversor no contesta en uno de cada siete ratos de media hora. Ningún sistema que ya estaba tiene dos inversores, así que **ninguno pasa a «1 de 2»**.

## El tope de 100 kW

Estaba pensado para una vivienda, y por la pinza de una planta pasa lo de todos los inversores.

- **Arreglado:** el contador de lo comprado y lo entregado ya no se da por roto si sube más deprisa que 100 kW, sino que 100 kW por cada inversor.
- **Pendiente:** `METRICAS` descarta `red.potencia` por encima de 100 kW y `energia.hoy.*` por encima de 2.000 kWh, tanto en el Link como al recibir. En una planta real la calle saldría ausente (`falta_lectura`) a esas horas. No se cambia aquí porque afecta al Link y afloja el filtro de las casas.

## Lo que cuesta

Una lectura de uno de los cinco inversores son 19 consultas y unos 7 ms en la base de pruebas.

## Lo que falta

- `/strings` y las alertas por string no dicen nada con varios inversores, y `/series` da solo lo de la planta: 19c.
- Un Link que lee varios por el mismo cable: 19d.

## La migración

Crea cuatro tablas y añade columnas nulas. Quita la unicidad de `links.sistema_id`. No toca ninguna fila. Volver al código anterior exige que ningún sistema tenga dos Links.
