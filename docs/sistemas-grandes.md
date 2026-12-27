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

1. **El diagrama tiene el tamaño que pide la pantalla, no el que pide el sistema.** Ni muy grande ni muy pequeño: los equipos se reconocen de un vistazo y las cifras se leen sin acercarse. La cabecera, el diagrama y la barra del día caben enteros, y asoma lo siguiente. «Ampliar» lo pone a pantalla completa.

   | Pantalla | Alto del diagrama | Alto del inversor dibujado |
   |---|---|---|
   | 1366 × 768 | 340 a 400 px | unos 130 px |
   | 1440 × 900 | 420 a 480 px | unos 155 px |
   | 1920 × 1080 | 520 a 600 px | unos 190 px |
   | 2560 × 1440 | 640 a 720 px, y ahí se queda | unos 220 px |

   Son puntos de partida: se ajustan mirando capturas. Los rótulos no crecen con el dibujo ni bajan de 13 px.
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

Se prueba con 12, 96, 216, 630 y 1.080 paneles, y con 1, 2, 5, 12 y 20 inversores; a 390, 1024, 1366, 1440, 1920 y 2560; de día y de noche; con todo bien, con uno mal y con uno sin leer.

### En escritorio

Pedido del dueño, 26-dic-2026: cada regla se adapta a escritorio a su manera, y las pantallas grandes se aprovechan.

- **El espacio de más enseña más cosas a la vez; no agranda las mismas.** A 1920 cabe al lado lo que a 1366 va debajo: el diagrama con el inspector y la curva del día, o la lista de inversores con el detalle del elegido.
- **Entrar por partes** en escritorio es lista a un lado y detalle al otro, sin cambiar de pantalla. En teléfono, una pantalla tras otra.
- **Las filas de texto no se estiran** de un borde al otro: pasan a columnas.
- **Aprovechar no es llenar.** Aire entre bloques, una sola cifra principal, y si no hay nada más que contar, no se inventa una tarjeta.
- No es el teléfono estirado: se usa el ratón (pasar por encima, clic derecho, teclado) y las tablas se ordenan.

## Reglas de datos

1. Cada inversor es un equipo con su identidad, también si se compraron cinco iguales. Cada string dice de qué inversor es.
2. Un sistema admite varios Links, y cada lectura dice de qué inversor viene. Lo ya guardado pasa al único inversor que había, sin perder nada.
3. **Paneles y batería se suman** entre inversores. La potencia de la calle **no**: vale la de quien tenga la pinza en la entrada, y con ella se calcula la casa. Qué inversor la tiene se anota; si no se sabe, no se da la cifra.
4. **Si falta uno, el total lo dice** («4 de 5 leídos»). No cuenta como cero, y ese día no se compara con lo esperado como si estuviera completo.
5. Avisos por inversor y por string, comparando cada uno con sus iguales. Cinco avisos con la misma causa salen como uno.
6. Lo que se manda a la pantalla no crece con cada panel: resumen por inversor, y los strings cuando se abre el suyo.
7. Topes nuevos: 400 strings y 100 líneas de equipos por sistema.

El caso de prueba es una planta ficticia de 630 paneles y 5 inversores en la demo y en el emulador. Con un inversor real solo se ha probado uno.
