# API, tanda 42: lo esperado, con el sol que hubo

Antes, lo esperado era el sol promedio del mes en Santo Domingo para todo el país. Ahora:

| Qué | Con qué sol |
|---|---|
| Días pasados de un sistema con lecturas `real`: salud, caso «produce menos», rendimiento (también el de la flota y el semanal de la lista) y análisis | El de ese día (NASA POWER). Sin él todavía, el promedio de su mes en su sitio |
| Hoy y lo que viene | El promedio del mes en su sitio, como antes |
| Lo emulado y lo grabado | Siempre el promedio: tienen su propio cielo |

El sitio sale de interpolar entre los cuatro puntos de 1° que lo rodean; fuera de la rejilla vale el borde. El promedio son datos en `apps/api/src/dominio/irradiancia.ts` (2001–2025).

## Qué se trae y cuándo

- `apps/api/src/clima/nasa.ts`, al arrancar y una vez al día: los últimos 45 días (o desde donde se quedó); con la tabla vacía, 400, en dos peticiones porque NASA no admite más de 366.
- La caja es fija (17–20 N, 72,5–68 O): no se manda la posición de nadie, y el agente es genérico.
- Los días salen con unos cinco de atraso. El `-999` («no se sabe») y lo que no es de 0 a 10 kWh/m² no se guarda.
- Si falla o tarda más de 20 s no pasa nada: se prueba a las 6 horas. `SOL_REAL=0` deja de pedirlo (lo guardado se sigue usando).
- Tabla `sol_dias` (migración 0037). Al llegar días nuevos se rehace la salud de hoy; las notas de otros días no se tocan.

## Qué cambia en las respuestas

- Salud: con 20 días o más de sol real, la explicación de producción dice «Produce el 92 % de lo que daba el sol de estos días». La ficha la enseña al tocar la nota, con lo que pesa cada parte.
- `/rendimiento?periodo=anio`: el mes en curso y el del primer día con lecturas traen `esperadoAlDiaKwh`, lo esperado de los días que cuentan. Con el sol real ya no vale repartir el mes a partes iguales.

Como el sol llega con unos cinco días de atraso, de los «últimos 7 días» solo dos o así se miden con el sol real: una semana lluviosa todavía baja ese número.
