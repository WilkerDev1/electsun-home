# Diseño

## La idea: el día es la gráfica

La pantalla de inicio es la casa del cliente bajo su cielo de verdad. El sol recorre la curva de lo que producen los paneles y de noche la luna recorre la carga de la batería. Se arrastra el astro y vuelve esa hora: la luz, las cifras y el flujo por los cables. Se suelta y regresa el presente.

Todo sale de un solo reloj (`apps/app/src/reloj`): la altura del sol en el lugar de la casa decide el tema, el cielo, la luz del render y la posición del astro. No hay un «modo oscuro» aparte. Quien quiera lo fija en Con el sol, Día o Noche.

## La primera vista

De arriba abajo, siempre igual: **qué pasa** (la frase), **qué hay que hacer** (el renglón de estado), la casa y las cifras de ahora. Cabe entera sin desplazarse desde 320×568. Lo que cede sitio es la casa, nunca las palabras: `planoDe` reparte el espacio según el edificio, el alto y la letra.

- **El renglón no repite la frase.** «Se fue la luz. Vas con la batería hasta las 3:10 am» lleva debajo «No tienes que hacer nada». Hay tres clases: *calmado* (sin caja), *aviso* (caja y algo que hacer) y *urgente* (caja y botón de WhatsApp, solo si la alerta trae `accion: contactar`). El rojo es para averías; una batería baja es ámbar. En una avería el renglón dice lo que manda el servidor en `alerta.detalle` (si hay luz y qué no tocar); si no viene, no se inventa.
- **El inversor dormido no es una falta de datos.** `tono: 'descanso'` lleva luna, sin caja y con la casa a todo color: «Vuelve solo cuando salga el sol».
- **Tocar una cifra acerca la casa** a esa parte y enciende su cable. Solo entonces se piden los equipos a 2,5× (`detalle` en `escena.json`), nunca en la primera carga. Tocar otra vez, o Esc, la suelta. Tocar la casa hace lo mismo.
- **«Hoy» es la misma curva, más abajo:** un río con el sol arriba y el gasto debajo, a la misma escala horizontal que el cielo. Se arrastra igual. Una raya marca los ratos sin luz de la calle.
- En el inicio solo hay cosas de ahora: otras alertas, la visita si es en menos de 30 días y pedir ayuda.

Hay dos disposiciones: *pila* (vertical) y *columna* (escritorio y teléfono acostado, con los destinos de pie).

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

**Figtree** (OFL), incluida en la app: geométrica como el logotipo, clara en pequeño y con cifras tabulares, que no bailan cuando cambian. Una familia, tres pesos. La frase de estado es lo más grande de la pantalla; después, las cifras. Mínimo, 13 px. En la web todo va en `rem`: usa `letra`, `rem` o `tamano`, nunca un número suelto, y respeta la letra grande hasta 200 %. En monitores de 1920 px o más, todo crece un escalón.

## Espacio y superficies

Escala de 4. Control 14, superficie 24, hoja 32: el radio dice qué es. Las superficies son vidrio sobre el cielo, sin bordes de color: lo elegido o en alerta se marca con fondo e icono. Lo que lleva texto pequeño sobre el cielo usa `Relleno`, opaco, para que se lea a cualquier hora. Lo que va sobre la casa no lleva caja. Toque mínimo, 44 px. Cortes: 744 y 1100; el menú estrecho de pie, desde 900 apaisado.

## Movimiento

Se mueve lo que en la realidad se mueve: la energía por el cable, en su dirección y más deprisa con más potencia. Sin lectura, quieto. Pulsar 120 ms, abrir 420, cambiar de fase 900, volver al presente 1100. Nada aparece «subiendo» al desplazarse. Con movimiento reducido se cambia de estado sin recorrido. En reposo, oculto o fuera de pantalla, no se dibuja.

## Palabras

- Como se habla aquí: «la calle», «se fue la luz», «tu casa va con la batería». Sin EPS, SOC ni DOD.
- El signo se dice: «comprando», «mandando», «cargando». Nunca `-1.6 kW`.
- kW es ahora; kWh es lo acumulado, siempre en kWh, también al año: es la unidad de la factura. No comparten bloque sin decirlo.
- Las potencias que se leen juntas llevan la misma unidad (`potencias`). Menos de 50 W es ruido: «0» y «sin uso».
- Sin lectura, «—». Lectura vieja: apagada y en pasado («gastaba»). Emulado: «Datos de demostración».
- Frases, balances, autonomía y salud vienen del servidor (`Situacion`). La pantalla no los recalcula ni lee textos: decide con `tono`, `casa`, `calle` y el `asunto` de la alerta.

## Qué no hacer

Fondos planos detrás de una pantalla principal, bordes de color, botones naranjas, tarjetas dentro de tarjetas, rejillas de cifras, títulos en mayúsculas, iconos de otra familia, texto que explique la pantalla, y animación que no responda a un dato o a un dedo.

## Cómo se construye otra pantalla

1. Piezas en `@/ui`, todas a la vista en `/muestrario`, de día y de noche. `Pagina` da márgenes, título, cielo y, con `volver`, el encabezado de detalle.
2. Lo que lleva a otra pantalla es un enlace: `href` en `Tocable`, `FilaEnlace`, `TarjetaInforme`… (Intro, clic medio y otra pestaña salen solos). `onPress` es para lo que actúa aquí.
3. Datos solo por `@/datos/consultas`. Colores con `useTema`, medidas con `e`, cifras con `@/formato` y `Cifra`.
4. Cubre cargando, vacío, error y lectura vieja con las piezas que ya existen. `useAviso()` para «Guardado»; `Confirmar` para lo que no se deshace.
5. Prueba con `?hora=18:20&estado=apagon&sistema=aislado` y míralo con `pnpm --filter @electsun/app capturas`. La demostración responde a todas las rutas del contrato y una prueba lo comprueba; el código del Link simulado es `123456`.
6. Al llegar un edificio nuevo a `packages/escenas/salida`: `pnpm --filter @electsun/app escenas`. Aparece solo en el selector.

### El lado del técnico

La misma familia, más apretada: una mano, guantes y sol. Campos de 48 a 56 px, lo que se toca con el pulgar abajo (`AccionesFijas`) y nada que obligue a esperar a la red.

Una visita es `useVisitaActiva(id)` más `CamposPaso`, `Faltantes` y `AccionesFijas`. `CamposPaso` recibe los huecos de `campos(...)` de un paso, enseña solo los que tocan y junta en rejilla lo que se repite por string o batería; las reglas son las de `@electsun/contratos/visita`, las mismas del servidor. Cada respuesta y cada foto se guarda en el teléfono al momento y sube cuando hay internet; `EstadoGuardado` lo dice. Al abrir la app sin señal se conserva la sesión.

En la web, la cámara en vivo del QR necesita https; sin él se ofrece tomar una foto del código o escribirlo.

### Arranque

`public/index.html` pinta el cielo de esa hora y el logo antes de que llegue la app. Se genera: si cambian los colores del cielo, las fuentes o el logo, `pnpm --filter @electsun/app arranque`; una prueba avisa si se olvidó. `node herramientas/red.mjs` mide la carga con mala señal y `node herramientas/recorrido.mjs` prueba los gestos, el teclado y el reposo.

Iconos: Phosphor (MIT), extraídos a `src/ui/trazos.ts` con `herramientas/iconos.mjs`.

### El lado del cliente

Todo cuelga de algo: nada es una pantalla suelta.

| Desde | Se llega a |
| --- | --- |
| Inicio | «Todo bien» → Salud; aviso → detalle de la alerta → Ayuda con la alerta puesta; «Hoy» → Energía |
| Mi sistema (`/sistema`) | cada equipo → su ficha → Ayuda con el equipo puesto; salud; monitoreo → `/vincular?sistema=` |
| Salud (`/sistema/salud`) | informe (`/sistema/visita/:id`), cotización, alertas, pagos |
| Alerta (`/sistema/alerta/:id`) | ese día en Energía, el equipo del que habla, Ayuda |

**Energía** es un paisaje: el sol sobre el horizonte, la casa reflejada debajo y teñida de dónde salió la luz (sol, batería, calle). `<Energia sistemaId>` e `<InformeVisita id>` (en `src/pantallas/comun`) las usan cliente y técnico. De dónde salió cada momento y cuánto faltó la luz vienen de la API (`Punto.origen`, `Punto.sinLuzMin`): la app no deduce nada.

**Hablar con Electsun** no depende de los datos: `useSoporte()` da lo que dijo `/soporte`, guardado en el dispositivo, y si nunca hubo, `EXPO_PUBLIC_WHATSAPP`. Sin ninguno se dice, sin inventar un número. **Salud** enseña primero lo que pide algo; lo demás va en `Plegado`. En un informe el cliente lee una línea por parte; las medidas son del equipo técnico.

Cada pantalla guarda en la dirección lo que hace falta para recargarla: periodo y fecha, sistema, alerta o equipo. Lo que la web todavía no hace (USB, Bluetooth) se dice y se ofrece el camino que sí funciona.

El sitio se nombra según su edificio (`sitio(escena)` en `formato.ts`, sobre `LUGAR` del contrato): «tu negocio», «gastó la fábrica», «Tu villa ya está conectada». El dueño lee la frase de tú; técnico y administrador leen la de campo (`fraseCampo`) y «dio el sol», «la luz». Las fotos de ejemplo de los informes salen del modelo de la casa con `herramientas/fotos-demo.py`.

### El lado del técnico, construido

| Desde | Se llega a |
| --- | --- |
| Visitas (`/visitas`) | a medias primero → la visita; llamar; llegar |
| Una visita (`/visitas/:id`) | según su estado: preparación, reporte paso a paso, validación o informe; la ficha del sistema |
| Sistemas (`/clientes`) | ficha (`/clientes/:id`), alta por pasos (`/clientes/nuevo`) |
| Ficha | crear visita desde un aviso, escaneo (`/clientes/:id/escaneo`), cotizar (`/visitas/:id/cotizar?h=`, solo administración), vincular |

El detalle vive junto a la lista en escritorio y en su propia pantalla en el teléfono. Con letra muy grande las filas se apilan y los botones que no caben bajan de línea. El técnico nunca ve dinero; hay prueba.
