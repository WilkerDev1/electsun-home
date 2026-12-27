# API 20: para qué está la batería

Base `f90589a` (`refs/electsun/cola`). Una migración (0027: una columna que nace vacía). Sin rutas nuevas.

## El dato

`usoBateria`: `respaldo` (está para los apagones) o `diario` (se carga y se gasta cada día). Nadie lo supone: si falta, no se sabe.

| Dónde | Qué |
|---|---|
| `GET /sistemas/:id` | `usoBateria`. **No viene** mientras nadie lo diga. Lo ve también el cliente |
| `PUT /sistemas/:id` | Lo ponen el técnico y la oficina. `null` lo borra |
| `POST /sistemas` | Opcional en el alta |
| `GET /sistemas/:id/bateria` | `ahora.siSeVaLaLuz` |
| Escaneo | `deducido[]` con campo `Uso de la batería`; se confirma con `aplicar`, como el modelo |

## Cuánto aguantaría

```json
"siSeVaLaLuz": { "horas": { "valor": 12.4, "tipo": "estimado" }, "supuesto": true }
```

- Lo que hay sobre la reserva entre lo que se gasta ahora. **Sin contar el sol ni la planta.** Sale también con la batería quieta.
- `supuesto`: la reserva no la anotó nadie.
- Sin saber lo que se gasta, la carga o la capacidad, `horas` viene nulo con su motivo. Sin batería y en un aislado, no viene.
- `autonomiaMin` sigue como estaba.

## Lo que propone el escaneo

Sale del modo que tenga puesto el inversor, según `usoBateria` del registro en el perfil. Nunca se pone solo.

| Perfil | Modo | Propone |
|---|---|---|
| Senergy y WeCo XTS | Prioridad a la batería | `respaldo` |
| Senergy y WeCo XTS | Autoconsumo | `diario` |
| LuxPower (SNA y LXP) | AC primero | `respaldo` |
| LuxPower (SNA y LXP) | Batería primero | `diario` |

Los demás modos y perfiles (Deye, Huawei, Solis, WeCo XT) no proponen nada. En el XTS, «Prioridad a la batería» se confirmó en una sola casa; lo de LuxPower sale de una sola fuente y no se ha visto en un equipo.

## Llena y quieta

Ningún aviso ni la salud miran si la batería se mueve, así que con `respaldo` no pasaba nada de eso antes ni ahora. Queda una prueba que lo fija.
