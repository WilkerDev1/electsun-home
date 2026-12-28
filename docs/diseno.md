# Diseño

El sistema visual está en [rediseno/sistema.md](rediseno/sistema.md): la idea, el color, la letra, las piezas, cada pantalla y qué no hacer. Las pantallas nacieron en un prototipo, retirado el 28-dic-2026 (en el historial, commit `48f6067f`); ahora se diseñan en `apps/web`. Cómo está hecha, en [apps/web/LEEME.md](../apps/web/LEEME.md).

El diseño de la app anterior (`apps/app`) se retiró con ella; queda en el historial de git (ver [ESTADO.md](ESTADO.md)).

## Logotipo

«Tres celdas», elegido por el dueño el 27 de diciembre de 2026: el sol, la casa y la batería forman una «e». Es de la app; el de Electsun queda para donde habla la empresa. Está en `apps/web/marca/app-*.svg` y `src/ui/Marca.tsx`, y los iconos en `apps/web/public/marca*`.

- Lienzo de 108, botón de 72, módulo de 6. El dibujo mide 60, con margen de 6, huecos de 5 y esquinas de 3. El sol va cortado a 12°.
- Naranja `#F7A230`, azul marino `#0F2C64` (blanco de noche) y celeste `#31B6EF`. El botón es blanco.
- A 24 px o menos va `marca.svg`, con los huecos más anchos.
- Al abrir la app sube la casa, sale el sol y se llena la batería. Con el movimiento reducido se queda quieto.
- Sin búsqueda de marcas registradas: hace falta antes de registrarlo.

## Palabras

- Como se habla aquí: «la calle», «se fue la luz», «tu casa va con la batería». Sin EPS, SOC ni DOD.
- El signo se dice: «comprando», «mandando», «cargando». Nunca `-1.6 kW`.
- kW es ahora; kWh es lo acumulado. No comparten bloque sin decirlo.
- Sin lectura, «—». Lo calculado lleva «≈».
- Las frases de situación, los balances, la autonomía y la salud vienen del servidor. La pantalla no los recalcula ni lee textos.
- El sitio se nombra según su edificio («tu negocio», «la fábrica»). El dueño lee de tú; en el campo se nombra el sitio.
