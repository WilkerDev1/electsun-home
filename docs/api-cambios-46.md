# Cambios de API 46: el Historial, en lista y en línea de tiempo

## Rutas

| Ruta | Para qué |
| --- | --- |
| `GET /sistemas/:id/eventos/dias?papeles` | Cuánto pasó cada día desde el principio, por carril y gravedad: `{primero, dias: [{dia, carril, gravedad, n, hasta}]}`. Con esto se sabe adónde ir sin bajarlo todo |
| `GET /sistemas/:id/eventos?desde&hasta&papeles` | Como antes. Con `papeles=true` trae también las cotizaciones y lo que está por vencer, en el carril nuevo `papeles` |

`Evento.dato` es nuevo: lo que lo explica en pocas letras («3 saltos, hasta 6.2 V», «bajó a 10 %», «Salud 96»). Es el de esa vez, no el de toda la alerta. Con «≈» si sale de medias; nulo si no hay de dónde sacarlo.

**Se publica primero el servidor y después la app**: uno viejo no conoce la ruta ni `papeles`, y el Historial diría que no se pudo cargar.

## Quién ve qué

El dato corto lo escribe la API para cada papel. Al cliente no le llegan notas de un cambio, códigos ni texto del fabricante, averías descartadas ni la inestabilidad de la red; tampoco en la cuenta por días. Su app no pide `papeles`. Las rutas nuevas están en `test/dinero`, `test/permisos` y `test/listas`.

## En la app (`apps/web/src/pantallas/alerta`)

- `Historia.tsx` lleva los filtros y el momento, los mismos en las dos vistas. Abre en lista; lo elegido se recuerda en el aparato.
- `Lista.tsx`: por días, de 30 en 30. Tras cuatro trozos seguidos espera a «Ver más»: debajo hay otras secciones. Las iguales y seguidas del mismo día van en una tarjeta.
- `Linea.tsx`, `useTira.ts` y `tira.ts`: una sola tira en milisegundos. Lo que va junto sale de casillas fijas que dependen solo de la escala, así que al arrastrar no cambia ningún número. Donde no ha llegado lo de un rato se pinta la cuenta por días, en pálido sobre rayas.
- Al arrastrar no trabaja React. La cabecera cambia el texto del nodo y no el nodo: lo otro hacía medir la página entera a cada paso.
- `ui/Elige.tsx` es el filtro de toda la app, sobre `ui/Despliega.tsx`: hoja en el teléfono, panel junto al botón con sitio.
- Con una hoja encima de otra, Escape cierra solo la de arriba.

Medido a 412 px con la CPU a un cuarto y 300 cosas, llevando la tira de lado a lado:

| | Antes | Ahora |
| --- | --- | --- |
| Cuadros por segundo | 25 a 28 | 52 a 59 |
| El 95 % de los cuadros, en menos de | 83 ms | 17 a 33 ms |
| Cuadros de más de 34 ms | 27 a 34 % | 0.1 a 1.8 % |

`recorrido:historial` lo prueba con toques de verdad.

## De dónde salen las ideas

No se copió código. [Grafana](https://grafana.com/blog/2024/09/09/better-root-cause-analysis-mastering-alert-insights-with-the-new-central-history-timeline): los mismos filtros para la línea y una lista cuyas filas se amplían. [Coram](https://help.coram.ai/en/articles/15360182-using-timeline-view-in-the-coram-mobile-app): pellizcar cambia la escala. [Frigate](https://www.github.com/blakeblackshear/frigate/issues/11398) y [Wyze](https://forums.wyze.com/t/wanted-playback-features/4957.md): sus usuarios se quejan de no poder agarrar la línea donde sea y piden anterior y siguiente. [Chrome](https://developer.chrome.com/blog/touch-action): `touch-action: pan-y`. [Ariya Hidayat](https://ariya.io/2013/11/javascript-kinetic-scrolling-part-2/): la inercia que se apaga con τ = 325 ms.
