# API 19a: varios inversores, quién es quién

Base `5cc152d` (`refs/electsun/i3`). Una migración (0024). Sin rutas nuevas. Primera de cuatro: aquí se sabe **cuáles** son los inversores y qué es de cada uno. Leer varios a la vez y sumarlos llega con la 19b.

## Con un solo inversor, nada cambia

Ningún campo nuevo sale en sus respuestas. Sus tablas de lecturas no se tocan.

## Un inversor, un equipo

- Ya no hay «5 × Huawei» en una línea: son cinco equipos con `cantidad: 1`, cada uno con su serie. El alta y las visitas aceptan `cantidad: 5` y los separan; la serie dada es la del primero.
- En la instalación se añaden de uno en uno. `cantidad` mayor que 1 en un inversor vuelve en `rechazados` con `uno_por_uno`.
- Los identificadores de los que nacen de una línea se calculan del primero: repetir el alta no los duplica.

## Campos nuevos, solo con dos inversores o más

| Dónde | Campo |
|---|---|
| `strings[]` de `/sistemas/:id` y de la visita | `inversorId`: de cuál es. Nulo: no se sabe |
| `/instalacion` → `como` | `pinzaDe`: el inversor con la pinza en la entrada |
| `/monitoreo` y al vincular | `inversorId`: el que lee ese Link |
| `Escaneo` | `inversorId`: el que contestó |

Entradas, todas opcionales: `strings[].inversorId` en el alta, `datos.inversorId` en el cambio `string`, `datos.pinzaDe` en el cambio `como`, `inversorId` al vincular.

Los strings de `/instalacion` **todavía no** llevan `inversorId`: `packages/instalacion` comprueba que su `StringPV` sea igual al contrato. Se añade cuando el paquete lo tenga.

## Qué inversor lee el Link

El que se diga al vincular; si no, el único; si no, el que tenga la serie que contesta. Si no se sabe, nulo. Al añadir un segundo inversor se recuerda cuál leía.

- La ficha del sistema y la del equipo dan lecturas solo en el inversor que se lee, y en sus strings. En los demás van ausentes.
- «Aplicar escaneo» corrige el inversor que contestó. Si no se sabe cuál fue, o ya no está, 409 `equipo_cambiado`.
- Errores nuevos al vincular: 400 `inversor_desconocido`, 409 `inversor_con_link`. Un segundo Link en el mismo sistema sigue siendo 409 `sistema_con_link` hasta la 19b.

## Visitas

El que sustituye a otro hereda sus strings, su Link y su pinza. Retirado sin sustituto, lo suyo queda sin dueño: no pasa a otro.

## Compatibilidad y topes

- Los avisos de tensión, de entradas y de strings en paralelo se miran por inversor.
- Caben 400 strings y 100 líneas de equipos en el alta, y 1200 piezas y 2400 cables en el dibujo.

## La migración

- Separa las líneas con varios inversores. Lo anotado en el dibujo, los cambios y las fotos de «el tercero» sigue siendo del tercero.
- Con un solo inversor, apunta que los strings y el Link son suyos. Con varios, lo deja sin saber.
- No tiene vuelta automática: se vuelve con la copia de antes de publicar.

## Lo que falta para la 19b

`/ahora`, `/strings`, `/series` y las alertas siguen leyendo un solo inversor. En un sistema con varios, `/strings` y las alertas aún juntan por número de entrada los strings de todos, como hoy.
