# Auditoría 02: interfaz

26 de diciembre de 2026, sobre `0d678cc`. Hecha por un agente que no diseñó ni programó la app.

**Recuento: 3 críticos, 15 importantes, 13 menores.**

**Veredicto:** el inicio y los seis edificios están a la altura del encargo y no parecen de plantilla. Lo que falla está detrás: el teclado no abre nada, la ficha del técnico corta cifras y dos pantallas del mismo equipo se contradicen.

## Cómo se probó

- **Demo real** (`:8090`): los tres roles, alrededor de las 6:50 am. No se cambió ningún dato. **Consola** (`:8091`): solo mirarla y abrir sus paneles.
- **Demostración en memoria** (exportación propia, ya borrada): horas, estados y edificios concretos. En la tabla, «memoria» indica que el fallo solo se vio ahí.
- Chromium sin ventana. El inicio se vio en los seis tamaños pedidos; las demás pantallas, en una selección de ellos.
- Capturas en `~/Proyectos/electsun-home-material/capturas/auditoria-2/`. Abajo solo se da el nombre.
- **Sin probar:** teléfono real, sol real, guantes, lector de pantalla con voz, app nativa y una falla provocada en la demo real.

En las rutas, `…0591` abrevia `00000000-0000-4000-8000-000000000591`, y así con los demás.

## Críticos

| # | Dónde | Qué pasa | Cómo verlo | Captura | Qué haría |
| --- | --- | --- | --- | --- | --- |
| C1 | Toda la app | **Los enlaces del contenido no se abren con el teclado.** Reciben el foco, pero Intro no hace nada; con el ratón sí. Falló en las 38 pruebas que hice en ocho pantallas: «Todo bien», el aviso de falla, los equipos, las cuatro opciones de Ayuda, las visitas y los sistemas. El menú y los botones sí responden. | `/inicio?hora=12:00&estado=falla`, 1440×900: tabulador hasta «Empezó hace 25 min» e Intro. Igual en `/ayuda` y `/visitas` | `c1-teclado-inicio` | Que sean enlaces de verdad, con `href`. Arregla también abrir en otra pestaña. Añadir Intro a `recorrido.mjs` |
| C2 | Ficha del sistema, «En vivo» | **Las cifras salen cortadas.** Con batería, casa, calle y generador se lee «61…» por 610 W, «68…» por 680 W, «La …», «Ge…» y «SOH …». «Gastando» se parte en «gastand / o». También a 1440: «610 …». | Demo real, técnico, Sistemas, Villa Naco. 360×640, 390×844, 412×915 y 1440×900; a 1024 cabe | `c2-ficha-villa-360`, `c2-ficha-villa-1440` | Dos filas de dos cuando son cuatro. Una cifra nunca lleva puntos suspensivos. Probar con tres strings y generador |
| C3 | Ficha y escaneo del mismo equipo (memoria) | **Se contradicen en una falla.** El inversor sale «En falla» y el aviso dice E08, pero «Todas las lecturas» dice «Fallas y alarmas: Ninguna». A la misma hora, el string 2 marca 10.0 A y 270 V en la ficha, y 5.2 A y 309.8 V, fuera de lo normal, en el escaneo. Además, 14 paneles repartidos en strings de 8 y 7. | `/clientes/…0107?hora=12:00`, «Todas las lecturas»; luego `/clientes/…0107/escaneo` | `c3-lecturas-ninguna`, `c3-escaneo-e08` | Una sola lectura para las tres vistas. Comprobarlo en la demo real provocando una falla |

## Importantes

| # | Dónde | Qué pasa | Cómo verlo | Captura | Qué haría |
| --- | --- | --- | --- | --- | --- |
| I1 | Ayuda (memoria) | Si fallan los datos, Ayuda y «Tengo un problema» solo ofrecen «Reintentar». El cliente se queda sin forma de escribir cuando más la necesita. En la demo real, si se corta la red con la app ya abierta, Ayuda sí funciona. | `/ayuda?estado=error` y `/ayuda/problema?estado=error`, 390×844 | `i1-ayuda-error`, `i1-problema-error` | WhatsApp y teléfono siempre a la vista, sin depender de los datos |
| I2 | Falla vista por el cliente | «El inversor reporta una falla. Escríbenos», y nada más. Ni el inicio ni el detalle dicen si la casa sigue con luz, si hay peligro o si debe tocar algo. Debajo, las cifras parecen normales. | `/inicio?hora=12:00&estado=falla` y `/sistema/alerta/…9004?estado=falla` | `i2-falla-inicio`, `i2-falla-detalle` | Una línea del servidor: «Tu casa sigue con luz. No toques el inversor» |
| I3 | Informe del cliente, «Todo lo que se revisó» | Se abren más de 40 renglones técnicos: L1-N, SOC, BMS, «Al abrir la red, deja de exportar». Entre ellos, «Voltaje en operación: 0 V» en tres strings que dan 11.1 A, algo imposible. En memoria, varias medidas valen 50. | Demo real, cliente: Salud, Ver el informe, Todo lo que se revisó | `i3-informe-0v` | Al cliente, una línea por parte: «Batería: bien». La tabla, para el técnico. Una medida sin tomar va con «—» |
| I4 | Sistemas, de noche | Casa Gazcue dice «Es de noche. El inversor descansa», «Sin datos» y, en su ficha, «en línea». Cuenta entre los que «necesitan atención». Un inversor de inyección se apaga cada noche, así que la alarma sería diaria y falsa. | Demo real, técnico o administrador, de noche | `i4-sin-datos-de-noche`, `i4-ficha-gazcue` | De noche, «Descansa», sin color ni conteo. «Sin datos» solo si sigue callado con sol |
| I5 | Visita y ficha del técnico (memoria) | El motivo sale en inglés: «E08: Isolation fault». Es una falla de aislamiento, con riesgo de descarga, y va en letra secundaria. La simulación de esa misma ficha sí la llama «Falla de aislamiento». | `/visitas/…0590?hora=12:00` | `i5-isolation-fault` | «Falla de aislamiento (E08)» como título, con la precaución al lado |
| I6 | Visitas (memoria) | A mediodía, la reparación de las 9:00 am sigue bajo «Hoy», sin decir que va tres horas tarde. La tarjeta grande es para un mantenimiento a medias de la 1:30 pm. | `/visitas?hora=12:00`, 360×640 | `i6-visitas-atrasada` | Marcar «Atrasada» y poner la avería urgente arriba |
| I7 | Reporte, respuestas Sí / No | La opción elegida es blanca sobre gris muy claro, con el mismo peso de letra y sin icono: al sol apenas se distinguirá. Además, «Sin calentamiento ni marcas: No» obliga a pensar una doble negación en una pregunta de seguridad. | `/visitas/…0591?hora=12:00`, 390×844 | `i7-si-no` | «Bien» y «Mal» con icono y relleno marino en lo elegido |
| I8 | Entrada en el teléfono | Los botones para ver la demostración quedan bajo el borde: a 390×844 asoma el rótulo y a 360×640 no se ve nada. Es lo primero que tocará el dueño. | `/` o `/entrar`, 390×844 y 360×640 | `i8-entrar-390`, `i8-entrar-360` | Encoger la casa como en el inicio, o poner la demostración antes del formulario |
| I9 | Salud del cliente | Mide unos 2250 px en el teléfono: el último mantenimiento sale dos veces y la factura, entera. La gráfica falla: con salud constante **desaparece la línea**, los meses se repiten («nov nov dic dic») y, en memoria, una falla de hace 26 minutos deja el historial en 55 desde julio. | Demo real, Salud, 390×844. `/sistema/salud?estado=falla` | `i9-salud-larga`, `i9-salud-100-sin-linea`, `i9-salud-falla-historico` | Dejar estado, lo que espera respuesta, próxima visita y último informe; lo demás, plegado. Corregir o quitar la gráfica |
| I10 | 1024×768, todas | No hay menú lateral. La barra flota en el centro y tapa contenido: «Instalado» queda en «…lado». En la ficha cubre «Todas las lecturas». | `/sistema?hora=18:20` y `/clientes/…0107`, 1024×768 | `i10-1024-barra`, `i10-1024-salud` | El menú lateral estrecho que ya existe para el teléfono acostado |
| I11 | Inicio en escritorio | Entre las cifras y «Hoy» queda un hueco de unos 300 px a 1440 y más a 1920. Las cuatro cifras parecen pequeñas y sueltas junto a una casa enorme. | `/inicio?hora=12:00`, 1440×900 y 1920×1080 | `i11-1440-hueco`, `i11-1920-letra` | Cifras más grandes y repartidas en el alto de la casa |
| I12 | Energía, semana y año | Sale «16.2 MWh» junto a una escala en kWh. «Te dio el sol» 16.2 y «gastó tu casa» 10.4: nadie explica dónde quedó el resto, y además un 23 % vino de la calle. | `/energia?periodo=anio` y `?periodo=semana`, 390×844 | `i12-anio-mwh`, `i12-semana` | Siempre kWh. Añadir «mandaste a la calle» o «no se aprovechó» |
| I13 | Consola | El mismo inversor está «Trabajando» en la tarjeta y «En espera» en el tráfico y en la ficha. A la vez, sin sol y con la batería en reposo. | `:8091`, 1440×900, abrir la barra de abajo | `i13-consola-trabajando`, `i13-consola-en-espera` | Un solo estado, el que publica el inversor |
| I14 | Cotizar | Se envía sin ver el total: aparece RD$8,500 y «Más ITBIS; el total lo calcula el sistema». El cliente ve otra cifra. | Administrador, `/visitas/…0511/cotizar?h=…0515`, con concepto y precio | `i14-cotizar-total` | Subtotal, ITBIS y total antes de «Enviar al cliente» |
| I15 | Nuevo cliente | El teléfono de ejemplo «809 000 0000» se pinta como un dato escrito, en el mismo color. Parece lleno. | `/clientes/nuevo`, 390×844 | `i15-telefono-ejemplo` | Quitarlo o ponerlo como ayuda bajo el campo |

## Menores

| # | Dónde | Qué pasa | Cómo verlo | Captura | Qué haría |
| --- | --- | --- | --- | --- | --- |
| M1 | Contraste | Bajo 4,5:1, medido en píxeles: «Reparación» 3,58 a mediodía; pestañas de Conectar 3,71 a 4,12 y «Llamar» y «Llegar» 4,31 a las 6:20 pm; «20 kWh» 2,84 sobre su barra de noche. | 390×844, `/visitas/…0590`, `/vincular?estado=sin_monitoreo`, `/clientes/…0107`, `/energia?periodo=semana` | `i5-isolation-fault`, `m-raya-sin-luz` | Fondo más opaco en esas pastillas y rótulo del eje fuera de las barras |
| M2 | Reporte con el teléfono acostado | Solo cabe una pregunta: la barra de abajo ocupa casi un tercio del alto. | `/visitas/…0591`, 844×390 | `m-acostado-reporte` | «Todo guardado» en la misma fila que los botones |
| M3 | Un hecho, varias frases | «Reporta una falla» y «avisa de una falla» en la misma pantalla. En la demo real, «Todo en orden.» con punto y «98 %» con espacio; en memoria, sin ellos. | `/visitas/…0590`; Salud en las dos demos | `i5-isolation-fault`, `i9-salud-100-sin-linea` | Un solo catálogo de frases |
| M4 | Mi sistema | «La calle: De respaldo, cuando falte» se entiende al revés, como si faltara la calle. | `/sistema`, 390×844 | `m-mi-sistema` | «Entra cuando no alcanza el sol» |
| M5 | Sin conexión | La frase «Sin datos desde las 11:40 am» lleva debajo «No nos llegan datos». | `/inicio?hora=15:00&estado=sin_conexion` | `m-sin-datos-repite` | Dejar solo «Revisa el internet de la casa» |
| M6 | Energía | Una raya blanca marca los ratos sin luz de la calle y nada lo explica. | `/energia?hora=22:00&periodo=semana&estado=apagon` | `m-raya-sin-luz` | Nombrarla en la leyenda solo cuando aparece |
| M7 | Bordes marcados | El inversor en falla lleva borde rojo, y el edificio y la gravedad elegidos, borde marino. El encargo pedía lo contrario. | `/clientes/…0107`; `/sistema` | `c3-lecturas-ninguna`, `m-mi-sistema` | Fondo e icono, como en el resto |
| M8 | Inicio en el teléfono | Bajo la barra asoman cifras cortadas, y el título «Hoy» queda tapado. | `/inicio?hora=12:00`, 390×844 | `m-hoy-bajo-barra` | Que asome «Hoy», o nada |
| M9 | «Arrastra la luna» | La línea de la batería cruza el rótulo en fábrica y finca. | `/inicio?hora=22:00&escena=fabrica`, 390×844 | `m-rotulo-luna` | Rótulo al otro lado de la línea |
| M10 | Salud al cargar | El contenido salta cuando llegan los datos: 0,13 en total. En inicio, Energía y Mi sistema, casi cero. | `/sistema/salud`, 390×844 | `i9-salud-larga` | Que el hueco de carga tenga la forma final |
| M11 | Teléfono acostado | En Energía, Mi sistema y Ayuda desaparece el nombre del sistema y no se puede cambiar. | `/ayuda` y `/energia`, 844×390 | `m-acostado-reporte` (misma disposición) | El selector junto al título |
| M12 | Letra al 200 % | Los nombres de la barra inferior quedan recortados por abajo. | `/inicio` con letra al 200 %, 390×844 | `m-letra-200-barra` | Que la barra crezca con la letra |
| M13 | Consola en pantallas pequeñas | En el teléfono, el cable de la casa pasa por encima de «Batería» y parece salir de ella. A 1024 se lee «Trabajan…». Acostado no se ve la casa. «En reposo» queda sobre la línea del agua. | `:8091`, 390×844, 1024×768 y 844×390 | `m-consola-movil`, `m-consola-1024`, `m-consola-acostado` | Rodear la tarjeta con el cable y subir el texto del nivel del agua |

## Lo corregido de la auditoría 01

**Sigue corregido** en lo que volví a mirar: C1 y C2 (la falla y la batería baja salen arriba), I1 (la casa se apaga sin luz), I2 (al retroceder, el apagón sigue), I3, I5, I7, I8, I11 («Batería 22%»), I12, M1, M6 y M9.

**A medias:** I9, porque la letra grande funciona salvo en la barra (M12), e I6, porque el rótulo de la luna choca con su línea (M9). I10 no se repitió con mala señal. El resto no lo comprobé.

## Lo que está mejor de lo esperado y no hay que tocar

1. Arrastrar el sol: luz, cifras y cables cambian juntos, a 60 cuadros por segundo en esta máquina.
2. Los seis edificios, de día y de noche, y que las frases cambien con ellos: «tu negocio», «tu finca».
3. La frase grande y el renglón de debajo: «Se fue la luz. Vas con la batería hasta las 4:50 am. No tienes que hacer nada».
4. El reporte sin señal: guarda cada respuesta, lo dice, y un «No» crea el hallazgo y pide la foto.
5. La base cuidada: sin controles sin nombre en 11 pantallas, movimiento reducido quieto de verdad y la consola en escritorio, que es una pieza propia.
