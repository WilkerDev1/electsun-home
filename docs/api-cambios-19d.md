# API 19d: varios inversores en el mismo cable

Sobre la API 21. Una migración (0029: la tabla `link_canales`, que nace vacía). Con un Link que lee un solo inversor no cambia nada.

## Qué hace

Un Electsun Link arrancado con `--ids 1,2,3` lee por turnos varios inversores del mismo RS485. Solo lee (funciones 03 y 04).

## Para la app

- **`monitoreo.links`** trae una fila por inversor leído. Con un Link de varios, **`linkId` se repite** y cada fila lleva `idModbus`. La clave de una fila es `linkId` + `idModbus`: hoy `linksDe` (`datos/ficha.ts`) usa solo `linkId`.
- **Vincular** (`POST /sistemas/:id/vinculo`) acepta `canales: [{ idModbus, inversorId }]`, que sustituye lo dicho antes. Sin él, cada uno se reconoce por su serie; `inversorId` a secas es el de la primera dirección. El que no se sepa sale con `inversorId: null`: conviene preguntarlo.
- **Quitar el Link** quita todos los suyos.
- **Escanear** acepta `?idModbus=2` (con `link`, si hay varios Links). Sin él, el primero.
- Errores nuevos: `un_solo_inversor`, `direccion_desconocida`, `repetido` (400).
- **QR:** ahora es `/vincular?l=…#c=…`. La app ya lee las dos formas.

## Contrato del Link

`idModbus` opcional en `equipo`, `telemetria`, `evento`, `respuesta` y en la orden `escaneo_profundo`; `inversores: [1,2,3]` en `estado`. Solo se mandan cuando lee varios. **Primero el servidor, después los Links:** un servidor anterior descarta los mensajes con campos que no conoce.

## Cómo se comporta

- Uno que calla tres vueltas sale del turno y se le pregunta cada 30 s, uno por vuelta. A los 10 minutos sin leerlo, con los demás leyéndose, el aviso de siempre: «Inversor 2 no contesta».
- Al reasignar con `canales`, lo leído hasta entonces se queda con quien se dijo entonces.
- Si en la ficha hay menos inversores que en el cable, solo cuentan los que tienen uno asignado.
- Al volver a arrancar con uno solo (o al pasar de uno a varios), se conserva de qué inversor era.
- Emulador: `modbus.otros: [2, 3]` en `plantas.json` pone más inversores iguales en el cable.

## Límites y supuestos

- **Sin probar con dos inversores de verdad**: ni el cableado en cadena, ni las resistencias de terminación, ni si algún modelo con varios en paralelo contesta por el maestro.
- Las direcciones se dicen a mano; no se buscan solas.
- Todos a la misma velocidad, paridad y Modbus estándar (la trama propia de Luxpower no sirve aquí).
- Los 30 s entre preguntas al callado son de partida.
- La ventana local del Link enseña uno solo.
