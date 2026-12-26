# Rediseño de Electsun Home

Encargo común para quien diseña, modela, prepara datos o construye. Sustituye a `docs/diseno.md`, que describe la interfaz vieja y se reescribe al final.

## Lo que dijo el dueño

> la demo de la app como cliente me parece súper simple […] parece un app barata, el modelo 3d es decente, las interfaces y el flujo no. Preferiría que las opciones extras estuvieran en un menú lateral y en la misma pantalla de inicio saliera info de energía, y que explorando entre el inicio pudieras ver info de tu sistema con fotos de cada componente, no solamente info básica, y scrolleando más hacia abajo info que podemos sacar de datos del clima, de generación. Quiero que las gráficas también estén más trabajadas, pon más tipos de datos, trabaja en una interfaz más profesional.

> la interfaz del técnico es súper pocha también […] pensaba que los técnicos tendrían un home con un discover de varias opciones donde salen los sistemas agregados de los clientes junto a otras vistas útiles, información general y acciones.

> ¿por qué la interfaz de técnico y administrador es necesariamente más fea, sin ninguna preview visual del sistema, y los diagramas son todos básicos sin ningún detalle o iconos SVG? ¿No te guiaste de las imágenes de referencia? […] las animaciones y feedback visual de la app es totalmente nulo.

> el rediseño hazlo inspirándote en Material 3 Expressive de Google.

> con mínimo texto me refería a evitar el texto slop; en realidad veo bastante texto slop porque intentaste reemplazar gráficas y rejillas por descripciones.

> no le limites al cliente tanta info: está bien que tenga acceso a info detallada; obviamente no a un montón de registros confusos, pero sí a info de su sistema de una forma visual, atractiva y dinámica.

> la versión web debe sentirse, para el cliente, los técnicos y los administradores, como un administrador más profesional que aproveche las ventajas de desktop y el tamaño de la pantalla […] casi como un dashboard/SaaS del sistema y otros servicios.

## Reglas

1. **Si se puede ver, no se escribe.** Un dato va en una cifra, un medidor, una gráfica, un icono o un diagrama. Una frase solo aparece cuando hay que explicar una falla o pedir una acción. Fuera: subtítulos que repiten el título, saludos con moraleja, «Guarda en la batería y tiene la calle de respaldo», «Todavía nada.», tarjetas cuyo contenido es una oración.
2. **Densidad con jerarquía.** Cada pantalla tiene una pieza protagonista grande y tarjetas de distinto tamaño alrededor. Ni un vacío enorme con cuatro cifras, ni una pared de tarjetas iguales.
3. **El técnico y el administrador merecen lo mismo** que el cliente: escena 3D del sistema, imágenes de equipos, diagramas detallados, movimiento.
4. **Todo responde.** Cada toque tiene respuesta visible (forma, color, escala, onda), cada dato que cambia se anima, cada carga tiene su forma. Con «reducir movimiento», sin desplazamientos.
5. **Nada inventado.** Un valor sin leer se ve como ausente, con su diseño propio; nunca cero. Lo estimado (irradiancia, pronóstico) se distingue a la vista de lo medido.
6. **Día y noche** con el mismo cuidado; móvil 390×844 y escritorio 1440×900.
7. **El escritorio es otro producto, no el móvil estirado**: un panel de trabajo tipo SaaS para los tres papeles (ver «En escritorio»).
8. **El cliente ve su sistema a fondo.** Voltajes, corrientes, strings, temperaturas, celdas, ciclos, rendimiento, históricos y comparaciones están a su alcance, explorables y bien dibujados. Lo único que no ve son registros crudos, códigos sin traducir y herramientas de campo. Primero lo claro; el detalle, a un toque.
9. Español dominicano natural, tuteo. «La calle» es la red eléctrica; «se fue la luz», un apagón. Dinero en RD$. Hora de 12 h.
10. Texto que se lea: 4,5:1 en texto normal, 3:1 en grande e iconos; toque de 44 px; foco visible; teclado completo en web.

## Referencias

En `~/Proyectos/electsun-home-material/referencias-diseno/`: `ref-01.png` … `ref-13.png` (láminas juntas en `refs-a/b/c.jpg`) y una segunda tanda, `ref-14.png` … `ref-22.png`. La demo vieja está en `demo-vieja/`, para ver de qué nos alejamos. Las capturas de `~/Descargas/electsun home references` (LuxCloud y Noor) son competidores con **datos reales de clientes**: se pueden mirar para saber qué datos enseñan, pero no salen de la máquina ni se copia nada de ellas.

Lo que tienen y nos falta:

- La casa o el equipo grande, con etiquetas flotantes ancladas a cada parte (kW, ahorro, avisos).
- Tarjetas de varios tamaños con icono, cifra grande, unidad pequeña, minigráfica y flecha para abrir.
- Medidores de arco, baterías por segmentos, barras de puntos, mapas de calor, barras dobles, área con pronóstico punteado y zona rayada, producción contra objetivo.
- Clima con condición ilustrada, irradiancia, humedad, viento, nubes y los próximos días.
- Flujo de energía con nodos, iconos y líneas vivas; isométrico de la casa con llamadas a cada equipo.
- Ficha de cada equipo con su foto y sus lecturas.
- Flota: mapa, total de sistemas, reparto por estado, lista con minigráfica por sistema, alertas.
- Menú lateral con cuenta, sistemas y secciones; barra compacta en escritorio.

De la segunda tanda: la casa en corte como centro del panel con tarjetas alrededor (17); el flujo de energía dibujado sobre la casa y el cable vivo que baja del techo (18); reglas para recorrer el tiempo con el dedo y clima cruzado con generación (19); tarifa elegida con un dial, ahorro, retorno de la inversión y años para recuperarla (20); menú por secciones de datos: producción, rendimiento, ambiente, dinero, consumo (21); tabla de mantenimientos con filtros y estados (22); y el panel de flota con mapa isométrico (15).

El dueño pidió además creatividad: «sorpréndeme, no te estanques en los diseños de ejemplo». Son el listón de acabado y de riqueza, no una plantilla.

## Marca

Marino `#0F2C64`, celeste `#31B6EF`, sol `#F7A230`. Logo en `packages/tokens` y el manual en `~/Proyectos/electsun-home-material/documentos`. Los seis edificios 3D (`packages/escenas/salida/`) se conservan: es lo único que le parece bien, y cambian de luz con la hora.

## Qué hay para enseñar

Lo que ya mide o sabe el servidor (`packages/contracts/src/{metricas,api}.ts`): potencia de paneles, casa, batería y calle; carga y salud de batería, tensión, corriente, temperatura, ciclos, celda más alta y más baja; cada string (V, A, W); tensión y frecuencia de la calle por fase; respaldo; generador; temperatura del inversor y su disipador; energía de hoy y total; historia; salud y sus descuentos; alertas; equipos con ficha técnica y garantía; visitas, hallazgos, fotos, cotizaciones, facturas, cobertura y contrato.

Lo que se está añadiendo (el nombre exacto de los campos lo fija `packages/contracts`):

- **Clima del sector**: ahora, por horas (48 h) y por días (7): condición, temperatura, sensación, humedad, viento, nubes, lluvia, UV, irradiancia estimada, salida y puesta del sol.
- **Pronóstico de generación**: por horas hoy y mañana, por días la semana, con margen; hoy contra lo esperado.
- **Rendimiento**: kWh por kWp, rendimiento contra lo posible, horas de sol equivalentes, pico del día y su hora, récord.
- **Independencia y ahorro**: autoconsumo, autosuficiencia, RD$ ahorrados (con la tarifa del sistema), CO₂ evitado, y comparación con ayer, la semana, el mes y el año anteriores.
- **Dinero**: tarifa del sistema, ahorro acumulado, retorno de la inversión y tiempo para recuperarla, solo si se conoce lo que costó.
- **Batería**: energía cargada y usada, ciclos del día, eficiencia, autonomía al consumo actual, hora estimada de llena o vacía, diferencia entre celdas.
- **La calle**: horas sin luz, número de apagones y su línea de tiempo, tensión mínima y máxima, frecuencia.
- **Mapa de calor**: energía por hora y día.
- **Cualquier parámetro en gráfica**: varias series a la vez, con eje propio, intervalo y pantalla completa.
- **Por equipo**: lecturas vivas con su límite de ficha, serie, garantía, historial e imagen.
- **Flota** (técnico y administrador): potencia y energía de todos, reparto por estado, cada sistema con escena, minigráfica de 24 h, carga y rendimiento, agenda, alertas abiertas, garantías y mantenimientos por vencer, cotizaciones pendientes, actividad reciente, reparto por provincia.

Si a una pantalla le hace falta un dato que no está aquí, se anota en la entrega con nombre, unidad y de dónde saldría; no se inventa en silencio.

## Recorrido

**Cliente.** Inicio largo que se explora: la casa viva con sus llamadas; energía de ahora y de hoy; tus equipos con su imagen; clima y pronóstico; generación, ahorro, independencia; la calle y los apagones; salud y próxima visita. Cada bloque abre su detalle. El resto (servicio, visitas e informes, cotizaciones y facturas, garantías y documentos, avisos, cambiar de sistema, ajustes, ayuda, cuenta) en el menú lateral. Un apagón, una falla y «sin datos» cambian la portada.

**Técnico.** Inicio para descubrir: lo de hoy (próxima visita con la escena del sistema, ruta y qué llevar), sistemas de clientes con vista previa viva, los que piden atención, resumen de la flota, mapa, acciones (nuevo sistema, vincular, escanear, visita, diagnóstico), garantías y mantenimientos por vencer, actividad. Ficha del sistema tan rica como la del cliente, más el diagrama eléctrico animado y las lecturas. Formularios nuevos: por pasos cortos, con tarjetas que se eligen, imágenes de equipos, cámara, medidas con su rango a la vista y avance; funcionan con una mano y sin señal.

**Administrador.** Todo lo del técnico más el negocio: equipo de técnicos y su carga de trabajo, cotizaciones y facturas, contratos por vencer, rendimiento de todos los sistemas, solicitudes sin atender.

## En escritorio

- Barra lateral fija que se recoge a iconos, con secciones y contador de pendientes; barra superior con buscador global (`Ctrl K`) para sistemas, clientes, equipos, visitas y acciones; cambio de sistema, periodo, avisos y cuenta.
- Rejilla de panel que llena el ancho (1280, 1440, 1920), con la casa 3D como pieza central o lateral siempre viva. Varias cosas a la vista a la vez: ni una columna centrada ni desplazarse para lo esencial.
- Lista y detalle a la vez, panel lateral para mirar sin perder el sitio, tablas de verdad (ordenar, filtrar, columnas, selección múltiple, exportar CSV), comparar sistemas o periodos en paralelo.
- Gráficas grandes con varias series, acercar arrastrando, cursor común entre gráficas, descargar datos e imagen.
- Ratón y teclado: estados al pasar por encima, ayudas emergentes, atajos, menús contextuales.
- Cliente: panel de su casa más servicios (visitas, informes, cotizaciones, facturas, garantías, documentos). Técnico: centro de operaciones con mapa, agenda y diagnóstico. Administrador: el negocio entero.

## Técnica

- La app es Expo SDK 58, React Native Web, `react-native-svg` y Reanimated 4; mañana sale nativa para Android y iOS. Todo lo que se diseñe tiene que poder hacerse ahí: SVG, muelles, gestos. Nada que solo exista en CSS y sea esencial.
- La Legion tiene 14 GB compartidos entre todos los agentes: cerrar navegadores y servidores al terminar; medidas y guiones pesados con tope (`systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 …`).
- Iconos e imágenes propios o con licencia permisiva, anotada en `docs/investigacion/licencias.md`.
- Sin datos reales de clientes. Sin `git stash`, sin commit: los hace el hilo principal.
- No tocar los puertos 8090, 8091, 8097, 8390-8392, 1993, 1994 ni 9881-9884, ni procesos ajenos.
