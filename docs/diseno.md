# Diseño

## La idea: el día es la gráfica

La pantalla de inicio es la casa del cliente bajo su cielo de verdad. El sol recorre la curva de lo que producen los paneles y de noche la luna recorre la carga de la batería. Se arrastra el astro y vuelve esa hora: la luz, las cifras y el flujo por los cables. Se suelta y regresa el presente.

Todo sale de un solo reloj (`apps/app/src/reloj`): la altura del sol en el lugar de la casa decide el tema, el cielo, la luz del render y la posición del astro. No hay un «modo oscuro» aparte. Quien quiera lo fija en Automático, Día o Noche.

## Color

Base de marca: **los colores del logo que ya circula** (marino `#0F2C64`, celeste `#31B6EF`, sol `#F7A230`), no los del manual. Es lo que el cliente ve en la camioneta y en el uniforme, y los tres ya significan algo aquí:

| Color | Significa | Nunca |
| --- | --- | --- |
| Marino | La tinta de día y el cielo de noche; la acción principal | Un fondo plano decorativo |
| Celeste | La batería | Enlaces o adornos |
| Naranja | El sol y lo que produce | Botones, avisos o marca suelta |
| Neutro | La calle | Un dato bueno o malo |

Verde, ámbar y rojo son solo para salud y alertas, siempre con icono y palabra. Hay cuatro fases (`dia`, `dorada`, `crepusculo`, `noche`) con los mismos nombres de color: usa el nombre, nunca el hexadecimal. Una prueba comprueba el contraste AA a cualquier altura del sol. Batería y calle se distinguen también con daltonismo, y siempre llevan su nombre.

## Letra

**Figtree** (OFL), incluida en la app: geométrica como el logotipo, clara en pequeño y con cifras tabulares, que no bailan cuando cambian. Una familia, tres pesos. La frase de estado es lo más grande de la pantalla; después, las cifras. Mínimo, 13 px.

## Espacio y superficies

Escala de 4. Control 14, superficie 24, hoja 32: el radio dice qué es. Las superficies son vidrio sobre el cielo, sin bordes de color. Lo que va sobre la casa no lleva caja. Toque mínimo, 44 px. Cortes: 744 y 1100.

## Movimiento

Se mueve lo que en la realidad se mueve: la energía por el cable, en su dirección y más deprisa con más potencia. Sin lectura, quieto. Pulsar 120 ms, abrir 420, cambiar de fase 900, volver al presente 1100. Nada aparece «subiendo» al desplazarse. Con movimiento reducido se cambia de estado sin recorrido. En reposo, oculto o fuera de pantalla, no se dibuja.

## Palabras

- Como se habla aquí: «la calle», «se fue la luz», «tu casa va con la batería». Sin EPS, SOC ni DOD.
- El signo se dice: «comprando», «exportando», «cargando». Nunca `-1.6 kW`.
- kW es ahora; kWh es lo acumulado. No comparten bloque sin decirlo.
- Sin lectura, «—». Lectura vieja: apagada y con «antes». Emulado: «Datos de demostración».
- Frases, balances y salud vienen del servidor. La pantalla no los recalcula.

## Qué no hacer

Fondos planos detrás de una pantalla principal, bordes de color, botones naranjas, tarjetas dentro de tarjetas, rejillas de cifras, títulos en mayúsculas, iconos de otra familia, texto que explique la pantalla, y animación que no responda a un dato o a un dedo.

## Cómo se construye otra pantalla

1. Piezas en `@/ui`, todas a la vista en `/muestrario`, de día y de noche. `Pagina` da márgenes, título y cielo.
2. Datos solo por `@/datos/consultas`. Colores con `useTema`, medidas con `e`, cifras con `@/formato` y `Cifra`.
3. Cubre cargando, vacío, error y lectura vieja con las piezas que ya existen.
4. Prueba con `?hora=18:20&estado=apagon&sistema=aislado` y míralo con `pnpm --filter @electsun/app capturas`.
5. Al llegar un edificio nuevo a `packages/escenas/salida`: `pnpm --filter @electsun/app escenas`.

Iconos: Phosphor (MIT), extraídos a `src/ui/trazos.ts` con `herramientas/iconos.mjs`.
