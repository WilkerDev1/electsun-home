# API 21: golpe en la calle

Sobre la API 20. Una migración (0028: dos columnas que nacen vacías). Sin rutas nuevas. **La app no tiene que hacer nada** para enseñarlo: es un aviso más, ya cerrado.

## Qué es

La tensión de la calle salta de una lectura a la siguiente sin que la casa haya cambiado lo que gasta o produce.

- Es para Electsun. Al cliente no le llega, no cambia la frase del sistema ni la salud, y nunca cuenta como aviso activo.
- Sale en `/alertas?activas=false`, en el historial y en la actividad de la flota, con `codigo: "red.golpe"` y `titulo: "Golpe en la calle"`.
- `desde` y `hasta`: el rato. `golpe`: `{ saltos, mayorV, soltado? }`. `soltado`: `{ ts, sinLuz }`, si al poco el inversor se soltó de la calle (`sinLuz`: porque se fue la luz).
- Los saltos seguidos alargan el mismo hecho.

## Cuándo se cuenta

Los umbrales están juntos, en `GOLPE` (`apps/api/src/dominio/golpe.ts`). **Son de partida: solo se ha visto un caso.**

| Umbral | Valor | Qué es |
|---|---|---|
| `saltoV` | 0,8 V | Cambio entre dos lecturas que ya es un salto (lo normal es 0,1) |
| `saltos` y `mayorV` | 2 saltos y alguno de 2 V | Lo mínimo para anotarlo. Si después el inversor se suelta, basta una de las dos |
| `huecoMs` | 15 s | Lecturas más separadas no dicen si fue de golpe |
| `juntosMs` | 12 s | La ida y la vuelta son un salto |
| `potenciaW`, `potenciaParte` | 300 W o el 10 % | Si la casa, la entrada, los paneles o la batería cambiaron tanto, no cuenta |
| `ratoMs` | 10 min | Sin saltos ese rato, el siguiente empieza otro hecho |
| `soltadoMs` | 10 min | Soltarse hasta ese rato después va unido |

## Límites

- **Solo con lecturas cada 15 s o menos.** Con el Link a un ritmo más lento, o por Bluetooth sin lectura seguida (una por minuto), no se juzga.
- Sin saber lo que gasta la casa o lo que pasa por la entrada, no se juzga.
- Con varios inversores habla solo el que tiene la pinza. Sin pinza anotada, nadie.
- La tensión y la potencia se leen con un momento de diferencia: no se ha comprobado en un inversor real que un arranque caiga siempre en la misma lectura.
- El texto de `detalle` es el del último salto contado.
