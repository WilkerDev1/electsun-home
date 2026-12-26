# Auditoría 01: interfaz

26 de diciembre de 2026, sobre `859a559` (`apps/app`, `packages/tokens`). Hecha por un agente que no diseñó ni programó la app.

**Recuento: 2 críticos, 12 importantes, 14 menores.**

**Veredicto:** sorprende. El cielo real, la casa como protagonista y el sol que se arrastra no salen de una plantilla. Debajo del primer pliegue vuelve a ser una app correcta y conocida: tarjetas blancas y lista con flechas. Lo que falla no es el gusto. Es que la pantalla puede decir «todo va bien» cuando no va bien.

## Cómo se probó

- Exportación web en una carpeta temporal, Chromium 1255 sin ventana, zona horaria de Santo Domingo y datos de la demostración.
- Tamaños: 320×568, 360×640, 360×800, 390×844, 412×915, 768×1024, 1024×768, 844×390, 800×360, 1280×720, 1440×900, 1920×1080 y 2560×1440.
- Capturas en `~/Proyectos/electsun-home-material/capturas/auditoria-1/` (abajo solo se da el nombre).
- **Sin probar:** teléfono real, app nativa, lector de pantalla con voz (se revisó el árbol de accesibilidad) y la API real. La GPU es la de la Legion: limitar la CPU a 4x no la frena.
- Dos pruebas usan una copia modificada de la exportación, no la app tal cual: la alerta urgente (C1) y los edificios definitivos (I12).

Tamaño del arreglo: **S** pequeño, **M** mediano, **L** grande.

## Críticos

### C1. En el teléfono, una falla urgente no se ve · M

- **Qué pasa:** con la alerta «Urgente: El inversor reporta una falla», la primera vista dice «El sol cubre tu casa y sobra». La alerta empieza en y = 854 y la pantalla mide 844. No hay punto, color ni aviso arriba.
- Pasa igual con las alertas que la demo ya trae: «No nos llegan datos» en y = 854 y «Se fue la luz. No tienes que hacer nada» en y = 1116. En escritorio sí se ven.
- **Por qué importa:** de las tres preguntas (qué pasa, si está bien, si hay que hacer algo) solo se contesta la primera.
- **Reproducir:** `/inicio?hora=15:00&estado=sin_conexion` a 390×844. La urgente se inyectó en la copia. Capturas `e-casa-1200-movil.png`, `m-hibrido-sin_conexion-1500.png`, `m-hibrido-apagon-2040.png`.
- **Arreglo:** un renglón de estado bajo la frase, siempre en el mismo sitio y tomado del servidor: «Todo bien», «No tienes que hacer nada» o «Hay algo que revisar», con su icono, que lleva a la alerta. Con una alerta crítica, la frase grande es la alerta.

### C2. La batería se agota y nadie avisa · M

- **Qué pasa:** casa aislada, sin calle, con 12 % a las 6:30 am. Se lee «Tu casa va con la batería», «12% en uso», «Salud: bien. Todo trabaja como debe». La luna, que marca esa carga, queda medio tapada por el techo justo cuando importa.
- La pieza que lo resuelve existe (`MedidorBateria` dice «Queda poca carga» desde el 15 %), pero el inicio no la usa.
- **Reproducir:** `/inicio?hora=06:30&sistema=aislado`. Captura `m-aislado-0630.png`.
- **Arreglo:** el mismo umbral en la cifra del inicio, con icono y «queda poca», y frase del servidor. La luna nunca baja del borde visible del techo. En apagón y en aislado falta además «te alcanza hasta las…», calculado en el servidor: es la pregunta real del cliente.

## Importantes

### I1. Apagón sin batería: la casa sigue iluminada · M

- «Se fue la luz» sobre una casa con las luces encendidas, y «Casa: 0 W, sin consumo». A las 8:40 pm añade «Los paneles esperan a que vuelva» y «arrancan solos cuando vuelva», falso de noche.
- `/inicio?hora=20:40&estado=apagon&sistema=inyeccion`. Captura `m-inyeccion-apagon-2040.png`.
- **Arreglo:** `luces: 0` en ese caso (el parámetro ya existe en `pesosDe`), casa «Sin luz» y frase propia de noche: «Se fue la luz. Tu casa está sin energía». Si el inversor está apagado, la lectura es ausente, no cero.

### I2. Al retroceder dentro del apagón, el apagón desaparece · M

- Empezó a las 7:53 pm. Arrastrando a las 8:30 pm, la calle dice «0 W, sin uso».
- `/inicio?hora=20:40&estado=apagon`, arrastrar la luna 6 px a la izquierda. Captura `a-apagon-arrastre.png`.
- **Arreglo:** el punto de la historia necesita decir si había calle (contrato y servidor). La pantalla muestra «Sin luz» y la curva marca ese tramo.

### I3. De día, la frase y la alerta del apagón se contradicen · S

- Arriba: «Tu casa sigue con el sol», batería «cargando». Abajo: «La batería mantiene la casa».
- `/inicio?hora=11:20&estado=apagon`. Captura `m-hibrido-apagon-1120.png`.
- **Arreglo:** frase y alerta salen de la misma decisión. «Tu casa tiene luz. No tienes que hacer nada» vale siempre.

### I4. Sin conexión se afirma más de lo que se sabe · M

- Lleva 3 h sin datos y dice «Salud: bien, 94. Todo trabaja como debe».
- «La calle 3.2 kW, antes» pierde el dato principal: si compraba o exportaba.
- El lector de pantalla oye «La calle: 0 W, sin uso», sin saber que la lectura es vieja.
- `/inicio?hora=15:00&estado=sin_conexion&sistema=inyeccion`. Captura `m-inyeccion-sin_conexion-1500.png`.
- **Arreglo:** salud apagada con «hasta las 11:40 am»; «exportaba» en vez de «antes»; la antigüedad también en la etiqueta accesible.

### I5. W y kW en la misma fila · S

- «4.6 kW» junto a «690 W», y «1.4 kW» junto a «410 W». Quien no conoce las unidades lee que 690 es más que 4.6.
- Capturas `m-hibrido-apagon-1120.png`, `m-hibrido-1700.png`.
- **Arreglo:** una sola unidad por fila: 4.6, 0.7, 0.0 kW. W solo si toda la fila baja de 1 kW.

### I6. «Arrastra el sol» cae encima de otras cosas · S

- A las 5:00 pm queda sobre el techo: contraste medido 1,11:1. En 360×640 y 320×568 tapa «Datos de demostración». En horizontal, el título.
- Es la única explicación del gesto y desaparece para siempre tras el primer arrastre. Tocar el sol no hace nada.
- Capturas `m-hibrido-1700.png`, `v-360x640-1200.png`, `l-320x568.png`, `v-horiz844x390-1200.png`.
- **Arreglo:** el rótulo busca hueco entre el texto y el techo y, si no hay, se quita. Al tocar el astro, un vaivén corto enseña que se mueve.

### I7. En un teléfono bajo, la barra tapa las cifras · M

- 360×640, parecido a un 360×800 con las barras del navegador: cifras de y = 498 a 578, barra desde 564. Tapa «usando», «cargando», «antes». «produciendo» se corta a 360 px de ancho.
- Capturas `v-360x640-1200.png`, `v-360x640-sinconexion.png`, `v-360x800-1200.png`, `l-320x568.png`.
- **Arreglo:** quitar el mínimo de 590 en `usePlano` y encoger la casa. «dando» o «0.0» caben donde «produciendo» no.

### I8. En horizontal no se ve ninguna cifra · M

- 844×390: las cifras empiezan en y = 577. La barra tapa la casa y la frase choca con el rótulo. Un portátil con 200 % de ampliación tiene un alto parecido.
- Capturas `v-horiz844x390-1200.png`, `v-horiz800x360-2200.png`.
- **Arreglo:** plano propio para alto menor de 500: frase y cifras a la izquierda, casa a la derecha.

### I9. La letra grande no funciona · M

- En la web, doblar la letra del navegador no cambia nada: todo está en px.
- Simulando la escala del sistema: con 130 % la curva pisa el aviso; con 200 % la frase tapa luna y curva, y las cifras quedan «1....» y «Si...».
- Capturas `l-letra-130.png`, `l-letra-200.png`. Falta confirmarlo en nativo.
- **Arreglo:** rem en la web; el bloque de la frase se mide y empuja a la curva; las cifras pasan a 2×2 desde 130 %.

### I10. Seis segundos de pantalla vacía en un teléfono modesto · M

- 1,6 Mbps, 150 ms de latencia, CPU a 4x, con gzip: primer contenido a los 5,5 s, frase a los 6,3 s, casa a los 7,6 s. Total 0,99 MB. El JavaScript pesa 3,06 MB (0,71 MB comprimido). Hasta entonces, un color plano.
- Las capas de la casa definitiva suman 1,6 MB frente a 0,33 MB de la provisional: irá a peor.
- Captura `p-carga-3s.png`.
- **Arreglo:** cielo y logotipo en el HTML inicial, precarga de la letra, primero la imagen de respaldo y luego solo las capas de la hora actual, servicio con brotli y revisión de qué ocupa el paquete común.

### I11. La curva no dice qué mide · S

- El sol sube con la producción y la luna con la carga de la batería. En la misma vista quedan una curva naranja en kW y una línea celeste en %, sin nombre. Al arrastrar se lee «22%» o «3.6 kW», sin decir de qué.
- Alguien sin contexto puede entender que el sol está bajo porque es temprano, no porque produce poco.
- Capturas `a-arrastre-2200-a-madrugada.png`, `a-arrastre-2200-a-tarde.png`.
- **Arreglo:** el rótulo con su nombre, «Batería 22%» y «Paneles 3.6 kW», y su cifra de abajo resaltada mientras se arrastra.

### I12. Los edificios definitivos no entran sin ajustes · M

Se puso la casa definitiva en la copia (proporción 1,2, alero 0,42) y se superpusieron dos maquetas. La casa queda magnífica: `e-casa-2040-movil.png`. Hay que ajustar:

- **Importador:** `herramientas/escenas.mjs` falla con el paquete nuevo. Busca `dia.webp` y el paquete trae `respaldo-dia.webp`.
- **Recorte:** a 390 px la imagen mide 456 px y corta 33 por cada lado. Se pierden el alero derecho, la palma y, en la fábrica, el camión. Los paquetes deben traer la caja del edificio sin jardín, y el ancho se calcula con ella.
- **Alero:** el 0,17 fijo no sirve. Hace falta un valor por edificio dentro de `escena.json`.
- **Equipos muy pequeños:** el tramo de la batería mide 10 × 18 px en el teléfono; en la provisional, los equipos llenaban la pared. El flujo de energía deja de leerse. Propuesta: tocar una cifra acerca la casa a los equipos, y el pulso es más grueso en móvil.
- **Edificio alto** (`e-edificio-1200-movil.png`): el techo llega cerca de la curva. Limitar por alto y nacer la curva detrás de la pérgola.
- **Edificio ancho** (`e-fabrica-1200-movil.png`): sobra cielo arriba y falta ancho. Limitar por ancho y bajar la escena; el aire que queda sirve para la frase o la curva.
- **Trazos sueltos:** en la casa definitiva un pulso cruza los paneles en diagonal y otro sale por el césped (`e-casa-1200-movil.png`). Ocultar esos tramos o llevarlos por el borde.
- **Variantes:** hoy el sistema de inyección muestra dos baterías y el aislado, el medidor de la calle. El paquete nuevo ya trae las variantes.

## Menores

| # | Qué | Dónde se ve | Arreglo | Tamaño |
| --- | --- | --- | --- | --- |
| M1 | En error dice «Tu sistema sigue trabajando», sin poder saberlo | `m-hibrido-error-1600.png` | «Esto no apaga tu sistema», o el «puede seguir trabajando» que ya usa la alerta | S |
| M2 | Al cruzar el atardecer arrastrando, el cielo salta en un cuadro y la tinta tarda 900 ms: el título pasa unos 350 ms bajo 4,5:1 y llega a 1,07 | `f-cambio-de-fase.png` | Tinta en 150 ms mientras se arrastra, o fundir también el cielo | S |
| M3 | «Datos de demostración» baja a 4,12:1 a las 7:05 am. La prueba no mide esa pastilla puesta sobre el cielo | `/inicio?hora=07:05` | Fondo algo más opaco en `crepusculo` y añadir el caso a la prueba | S |
| M4 | El menú va al final del orden del tabulador. Los grupos de opciones no responden a las flechas y cada opción es una parada (Edificio: 6) | `/muestrario`, teclado | Menú primero o enlace para saltar; una parada por grupo con flechas | S |
| M5 | `Pasos` distingue «falta algo» solo por color | `s-muestrario-movil.png` | Un icono o una muesca en el tramo | S |
| M6 | La barra inferior usa 12 px; la guía fija un mínimo de 13 | Todas en móvil | 13 px | S |
| M7 | Los textos de error y de «Conéctalo» empiezan en x = 16 y el título en x = 20 | `m-hibrido-sin_monitoreo-1030.png` | Un solo margen | S |
| M8 | Sin monitoreo el sol se arrastra igual: «Sin datos a esta hora» y un aro de puntos vacío sobre el techo | `a-sinmonitoreo-arrastre.png` | Sin historia no hay mando | S |
| M9 | Tocar una cifra casi no se nota. De noche, tocar «Batería» cambió 98 píxeles y ninguno en la propia cifra | `z-cables-noche-bateria.png` | Estado elegido en la cifra y apagar más el resto; o el acercamiento de I12 | S |
| M10 | «10 W, sin uso»; «0.0 kWh» a las 7:20 y «0 kWh» a las 6:30 | `m-hibrido-1820.png`, `m-hibrido-0720.png` | Bajo el umbral, mostrar 0; un solo formato del cero | S |
| M11 | Con el tema fijo hay un sol brillante en cielo de noche y una luna que parece una mancha en cielo de día | `t-fijo-noche-1200.png`, `t-fijo-dia-2200.png` | Dibujar el astro del tema elegido | S |
| M12 | Al arrastrar desaparece «Datos de demostración» | `a-arrastre-1200-manana.png` | Dejarlo fijo | S |
| M13 | Entrada: no hay «Olvidé mi clave», no es un formulario para los gestores de claves, tras un error el foco se queda en el botón y a mediodía el sol toca el logotipo | `l-entrar-error.png`, `l-entrar-1200.png` | Enlace de recuperación, `<form>`, foco al primer error y más aire | M |
| M14 | «Garantía por vencer» usa un escudo con visto bueno; «Toca limpiar los paneles» sale en rojo | `l-pie-2.png`, `s-muestrario-movil.png` | Icono de aviso; el rojo, solo para averías | S |

## Palabras

Suenan naturales: «se fue la luz», «la calle», «tu casa va con la batería», «Pedir ayuda». Cambios propuestos:

| Ahora | Mejor | Por qué |
| --- | --- | --- |
| Batería «en uso» | «dando luz» | `MedidorBateria` ya dice «alimentando la casa»: dos formas para lo mismo |
| «exportando» | «mandando a la calle» o «le sobra» | Es la palabra más técnica de la pantalla |
| Paneles «en reposo» de noche | «de noche» | «En reposo» suena a equipo parado |
| «Paneles» arriba, «Sol» en el reparto | Uno de los dos | Es la misma energía |
| «De dónde salió lo consumido» | «De dónde salió tu luz» | Más corto y hablado |
| «Lo último que supimos» | «Así estaba a las 11:40 am» | Dice la hora |

## Piezas que faltan en el muestrario

Lo que hay está bien resuelto y alcanza para la mayor parte de Energía, Mi sistema y Salud. El lado del técnico no se puede construir todavía sin inventar.

| Pantalla | Falta |
| --- | --- |
| Todas | Encabezado con volver, aviso breve de «Guardado», confirmación para acciones que no se deshacen, etiqueta de estado |
| Energía | Moverse entre periodos (anterior, hoy, siguiente), cifra comparada con el mes pasado, dinero ahorrado |
| Salud | Evolución del puntaje: el contrato trae `historial` y no hay pieza que lo muestre |
| Ayuda | Resumen de lo que se enviará por WhatsApp (alerta y equipo) y seguimiento de la solicitud |
| Cotización y factura | Líneas con total, estado, «cubierto por tu contrato», aceptar o rechazar |
| Vincular | Lector de QR con cámara, búsqueda de equipos cercanos con señal, progreso por etapas, confirmar lo detectado frente a lo cargado |
| Técnico: listas | Buscador, filtros, fila de cliente con salud y alerta, visita del día con llamar y cómo llegar |
| Técnico: formulario | Foto obligatoria con antes y después, repetir y borrar; medidas repetidas por string; lectura tomada del inversor; hallazgo con gravedad; acciones fijas abajo; guardado sin internet y cola de subida; resumen de lo que falta; firma o cierre |
| Técnico: inversor | Tabla densa de lecturas con nivel, y visor de fotos |
| Perfil del sistema | Selector con búsqueda en el catálogo, fecha y casilla |

## Lo que no se debe tocar

- **El gesto.** Arrastrar el sol y que cambien luz, cifras y cables a la vez es lo mejor de la app. Los puntos alrededor del astro recogen el logotipo sin repetirlo.
- **El cielo** y sus cuatro fases. El atardecer (`m-hibrido-1820.png`) es la mejor pantalla.
- **La frase como titular**, por encima de cualquier número.
- **La contención:** sin bordes de color, sin botones naranjas, sin rejillas de tarjetas, cifras sin caja.
- **El contraste.** Medido en píxeles a 24 horas del día y en 3 estados más, todo el texto pasa de 4,5:1 salvo I6 y M3.
- **El rendimiento al usarla:** 60 cuadros por segundo; con la CPU a 4x, 57,7 al arrastrar. Con la pestaña oculta o la casa fuera de la vista, ningún dibujo. Saltos de diseño: 0,010.
- **Accesibilidad de base:** foco visible, Esc devuelve el foco, el sol se maneja con flechas y dice su valor, movimiento reducido respetado, ningún toque menor de 44 px. Con daltonismo, los colores se distinguen o llevan nombre.
- **Los huecos honestos:** «—» donde no hay lectura, y la curva cortada donde faltan datos.

## Opinión del auditor

No son fallos medidos.

- La primera vista es memorable; las tarjetas de abajo podrían ser de cualquier app. La misma idea del día puede seguir ahí: por ejemplo, «Hoy» como continuación de la curva y no como otra caja.
- La lista mezcla lo urgente con lo archivado. «Último informe» puede vivir en Mi sistema.
- El 94 de salud no dice nada sin escala. «Bien» basta en el inicio.
- En un monitor grande la escena crece y la letra no (`v-mon2560x1440-1200.png`): la frase y las cifras se ven pequeñas.
- La casa definitiva sube mucho el nivel. Conviene integrarla antes de enseñar la app al dueño.

## Orden sugerido

1. C1, C2, I3, I5, I6 e I11: los textos y avisos que cambian lo que entiende el cliente.
2. I12, porque cambia el plano de la pantalla. Resolver con él I7, I8 e I9.
3. I1, I2 e I4, que tocan también servidor y contrato.
4. I10 antes de abrir la demo por teléfono.
5. Las piezas del técnico, antes de empezar sus pantallas.
