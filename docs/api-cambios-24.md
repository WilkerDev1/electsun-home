# API 24: el día de cada inversor y de cada string

Sin migración: sale de los tramos de 5 minutos que ya se guardaban (`cubos_inversor`; con un solo inversor, `cubos`).

`GET /sistemas/:id/historia/inversores?fecha=&inversor=&strings=true`. Los tres roles, como `historia`.

```
{ fecha, origen, ts: [288 instantes],
  inversores: [{ id, nombre, pv: [W], salida?: [W],
                 strings?: [{ mppt, stringIds, nombre, potenciaW: [], tensionV: [], corrienteA: [] }] }] }
```

- `ts` son los mismos instantes que `historia?periodo=dia&fecha=`: la curva y el punto van al mismo índice. Para «a esa hora», se
  mira el índice.
- Lo que no se leyó es `null`; un cero leído es `0`. Lo que aún no ha pasado, `null`. Un día sin nada llega con `origen: null`.
- `strings` es una entrada por MPPT, como en `/strings`: dos strings en la misma salen juntos, con sus `stringIds`. Un string sin
  inversor anotado en una planta de varios no sale bajo ninguno.
- `salida` falta si ese día no la dio. `fecha` es hoy si no se dice.
- El detalle (tensión, corriente, salida) se borra antes que la potencia: en un día viejo quedan `pv` y huecos en lo demás.
- Con un solo inversor contesta igual, con uno en la lista.

## Lo que pesa (planta de la demo: 5 inversores, 45 strings en 35 entradas, un día)

| Consulta | Bytes | Comprimido con gzip |
| --- | --- | --- |
| Solo inversores | 19 KB | 3 KB |
| `strings=true` | 131 KB | 15 KB |
| `strings=true&inversor=` | 32 KB | 7 KB |

La API no comprime: el tamaño de la primera columna es el que viaja si no hay un proxy delante que lo haga. Para una planta, pide
los inversores al abrir y los strings de uno (o todos) solo al mirar una hora pasada.

## No cubierto

Batería, calle y temperatura por inversor: `series?inversor=` las tiene, hasta 8 claves por petición.
