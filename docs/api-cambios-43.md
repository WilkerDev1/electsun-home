# Cambios de la API, 43: la energía desde siempre y los hitos

Dos rutas nuevas y dos marcas más en los puntos de `/historia`. Nada de lo que había cambia.

## `GET /sistemas/:id/total`

Todos los roles que ven el sistema. Lo producido, consumido, comprado, vendido y lo de la batería desde la primera lectura.

- `puntos`: por meses; con más de 36, por años (`cada`). Van seguidos: lo que no se leyó sale nulo, nunca cero.
- `contador`: lo que lleva contado el propio inversor (`energia.total.*`), también lo de antes de que se le leyera. Nulo si no lo dice.
- `huella`: CO₂, carbón y árboles de todo lo producido. Sale del contador o, si es menor, de lo sumado: un contador puede haber empezado de cero al cambiar el equipo.
- `pvEstimado` y `bateriaEstimada` en cada punto: con varios inversores no se pudo saber cuánto es de cada uno. Van con «≈». `/historia` también los trae ahora en los puntos por día y por mes; antes solo en `totales`.
- Lo emulado no se suma a lo real.

## `GET /flota/hitos`

Administradores y oficina. La suma de todos los sistemas en una sola consulta: de cuántos sale (`sistemas`), de cuántos no se sabe nada (`sinDato`), la huella y lo que dan al día entre todos (`porDiaKwh`), con lo que la pantalla estima cuándo llega el próximo hito. Es la media de cada sistema en sus días enteros leídos de los últimos 30: un día sin leer no cuenta como cero. Hacen falta 7 días leídos por sistema y saber el ritmo del 80 % de los que cuentan; si no, va nulo y no se dice fecha. Un sistema emulado cuenta: en el servidor de pruebas el total sale inflado hasta que se borren los de la demo.

## Equivalencias

Están en `apps/api/src/dominio/huella.ts`, con su fuente en `docs/investigacion/licencias.md`. La pantalla las enseña siempre con «≈».
