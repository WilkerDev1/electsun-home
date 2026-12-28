# Cambios de API 45: alertas que se entienden

## Rutas

| Ruta | Para qué |
| --- | --- |
| `POST /yo/avisos/ocultos` `{ids, ocultas}` | Quitar o devolver alertas de lo que se ve de un vistazo. Es de cada persona, en todos sus aparatos |
| `GET /sistemas/:id/alertas/:alerta` | La ficha: qué fue, qué significa con sus números, qué hacer y quién, la curva que lo prueba y las otras veces en doce meses |
| `GET /sistemas/:id/eventos?desde&hasta` | Lo que pasó entre dos fechas, por carriles. Hasta 2.000, y `faltan` dice cuántos no caben |

`Alerta.oculta` viene en `/flota` y en `/sistemas/:id/alertas`. En `/series/detalle`, `guardado.lecturas.ratos` dice de qué ratos viejos quedan lecturas. El `destino` de una falla o un corte es ahora `{pantalla: 'alerta'}`.

## Ocultar

- No cierra la alerta ni la quita de Alertas, del historial ni de lo que ven los demás. La da por vista en la campana; leerla en la campana no la oculta.
- Se guarda con las veces, la gravedad y a cuántos les pasaba. Si algo de eso sube, vuelve a salir.
- El estado del sistema y «Qué pasa» no miran si está oculta.

## Explicaciones

Viven juntas en `apps/api/src/dominio/explica.ts`, con huecos que se llenan con lo leído. Lo que no se sabe se calla o se dice que no se sabe. `test/explica.test.ts` falla si nace un código sin la suya. El código, la regla y los valores exactos no van al cliente.

## Lo que se conserva

Las lecturas tal como llegaron se borran a los tres días, menos las de alrededor de cada alerta (`apps/api/src/dominio/ratos.ts`): 15 minutos antes y después; de una larga, su primera y su última media hora; 3 horas por alerta y 24 por sistema, primero lo más grave y lo más reciente. Las que ya se habían borrado no vuelven: de ellas la ficha enseña medias, y lo dice.

Medido con PGlite, 20 sistemas y un día vencido de 17.280 lecturas cada uno:

| | Por sistema | Lecturas que quedan |
| --- | --- | --- |
| Sin alertas | 16 ms | 0 |
| 200 alertas al mes | 21 a 28 ms | unas 2.400 más cada día, hasta 17.280 |
| Sin nada que borrar | 15 ms | |

La limpieza va cada seis horas y de sistema en sistema: con 300, menos de 10 segundos.

## Migración

`0039_ocultas` añade una columna que puede ser nula a `avisos_leidos`.
