# Pantallas sin saturar y sistemas grandes

Pedido del dueño, 26-dic-2026: una interfaz demasiado cargada pierde la vista; el diagrama sale demasiado grande en escritorio; hay que saber qué pasa con cientos de paneles, en la pantalla y en los datos.

## Lo que se vio

Probado en el navegador sobre `d8e794fa`, agrandando los datos de la nave de ejemplo (1440 × 900). La API no se tocó.

| Paneles | Strings | Inversores | Alto del diagrama | Elementos | Qué pasa |
|---|---|---|---|---|---|
| 96 | 6 | 1 | 624 px | 314 | Ocupa toda la pantalla que deja la cabecera |
| 216 | 12 | 2 o 3 | 633 a 641 px | unos 505 | La barra del día se corta por abajo; un cable por string |
| 630 | 35 | 5 | 804 px | 1.177 | La casa y el tablero quedan fuera; 35 rótulos, casi todos «—»; cables ilegibles; se dibujan 3 inversores de 5 sin decirlo |

En teléfono, 630 paneles salen como «35 strings» en una sola tarjeta: se lee, pero no se puede llegar a uno.

En los datos, leído en el código:

- `links` tiene un índice único por sistema: **un Link por sistema**, y cada Link lee un inversor.
- `strings` no dice de qué inversor es. Las lecturas van como `pv.1`, `pv.2`…: con dos inversores, las dos «entrada 1» serían la misma.
- `crudo`, `cubos` y `ultimos` van por sistema y hora: dos inversores a la misma hora chocan.
- Topes del contrato: 36 strings y 50 líneas de equipos por sistema.

## Reglas de pantalla

Valen para todas las pantallas, no solo el diagrama.

1. **El diagrama no crece con el sistema.** Cabecera, diagrama y barra del día caben enteros a 1440 × 900 y a 1366 × 768, y asoma lo siguiente. En pantallas mayores no se estira. Los equipos grandes siguen siendo el dibujo; el tamaño de hoy queda en «ampliar».
2. **El detalle depende de cuánto hay:**

   | Sistema | Se dibuja | Se rotula |
   |---|---|---|
   | Hasta 4 strings | Cada panel | Cada string |
   | De 5 a 12 strings | Cada string, en un bloque por inversor | El total del inversor y lo que se sale de lo normal |
   | Más de 12 strings, o más de 3 inversores | Un bloque por inversor, con un solo cable «× 7» | Inversor, total y cuántos fallan |
   | Más de 8 inversores | Bloques en cuadrícula, los que fallan primero | Total de la planta y los que fallan |

3. **Se entra por partes:** planta, inversor, string. Tocar un bloque abre el suyo, y siempre se ve cómo volver.
4. **Siete cifras a la vez como mucho** en el diagrama. De noche no se repite «0.0 kW» en cada string, y un «—» repetido se dice una vez.
5. **Lo normal va callado.** Color y rótulo son para lo que se sale.
6. **Nunca se dibuja menos sin decirlo:** si hay cinco y se ven tres, pone «× 5». El total exacto está siempre a la vista.
7. **Gráficas con muchas líneas:** la franja de todos, la media, los tres peores y el que se elija. El mapa de calor va por inversor y no pasa de 12 filas sin desplegar.
8. **Trazos** solo para lo que no se sabe si existe.
9. **Un elemento por string, no por panel.** Menos de 800 elementos en el diagrama, con cualquier tamaño.

Se prueba con 12, 96, 216, 630 y 1.080 paneles, y con 1, 2, 5, 12 y 20 inversores; a 390, 1024, 1366, 1440 y 1920; de día y de noche; con todo bien, con uno mal y con uno sin leer.

## Reglas de datos

1. Cada inversor es un equipo con su identidad, también si se compraron cinco iguales. Cada string dice de qué inversor es.
2. Un sistema admite varios Links, y cada lectura dice de qué inversor viene. Lo ya guardado pasa al único inversor que había, sin perder nada.
3. **Paneles y batería se suman** entre inversores. La potencia de la calle **no**: vale la de quien tenga la pinza en la entrada, y con ella se calcula la casa. Qué inversor la tiene se anota; si no se sabe, no se da la cifra.
4. **Si falta uno, el total lo dice** («4 de 5 leídos»). No cuenta como cero, y ese día no se compara con lo esperado como si estuviera completo.
5. Avisos por inversor y por string, comparando cada uno con sus iguales. Cinco avisos con la misma causa salen como uno.
6. Lo que se manda a la pantalla no crece con cada panel: resumen por inversor, y los strings cuando se abre el suyo.
7. Topes nuevos: 400 strings y 100 líneas de equipos por sistema.

El caso de prueba es una planta ficticia de 630 paneles y 5 inversores en la demo y en el emulador. Con un inversor real solo se ha probado uno.
