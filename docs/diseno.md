# Diseño

El sistema visual está en [rediseno/sistema.md](rediseno/sistema.md): la idea, el color, la letra, las piezas, cada pantalla y qué no hacer. Las pantallas se diseñan en el prototipo (`docs/rediseno/prototipo`) y de él sale `apps/web`; cómo se construye y cómo se trae un cambio, en [apps/web/LEEME.md](../apps/web/LEEME.md).

El diseño de la app anterior (`apps/app`) se retiró con ella; queda en el historial de git (ver [ESTADO.md](ESTADO.md)).

## Palabras

- Como se habla aquí: «la calle», «se fue la luz», «tu casa va con la batería». Sin EPS, SOC ni DOD.
- El signo se dice: «comprando», «mandando», «cargando». Nunca `-1.6 kW`.
- kW es ahora; kWh es lo acumulado. No comparten bloque sin decirlo.
- Sin lectura, «—». Lo calculado lleva «≈».
- Las frases de situación, los balances, la autonomía y la salud vienen del servidor. La pantalla no los recalcula ni lee textos.
- El sitio se nombra según su edificio («tu negocio», «la fábrica»). El dueño lee de tú; en el campo se nombra el sitio.
