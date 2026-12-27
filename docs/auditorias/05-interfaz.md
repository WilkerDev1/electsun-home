# Interfaz: repaso de las tres vistas

27 dic 2026, sobre `7bbc886`. Demo ficticia, 390, 820 y 1440, de día y de noche. El texto al 130 % se miró como un teléfono de 300 px, que es lo que queda de 390. Los retoques de estilo están juntos en `apps/web/src/repaso.css`, que se carga el último.

## Cambiado, de más a menos efecto

1. **Técnico, inicio en el teléfono.** «Salgo», «Llegué» y «Seguir la visita» caían debajo de la barra de abajo. Ahora van tras el nombre y la hora.
2. **Mapa de la oficina.** Los rótulos de sistemas sin Link tapaban la falla. Se rotulan los seis más graves, la falla primero, y ninguno pisa un punto con problema. Con una provincia elegida salen todos los que quepan.
3. **Cuota del contrato.** Al editarla queda solo la cuota: sin foto, pagos ni «Renovar un año».
4. **Nombres largos.** Ficha, taller, agenda, inicio del técnico y listas: se achican, se parten o acaban en «…». Ya no pasan por detrás de nada.
5. **Ahorro del cliente.** Los importes deducidos llevan «≈» también en Inicio y en el mes.
6. **Rendimiento.** Los sistemas sin lecturas en 14 días se pliegan en un botón con la cuenta.
7. **Pesos y dólares.** Cada moneda en su renglón, sin montarse.
8. **Solicitudes y técnicos.** Las cuatro pestañas se ven a la vez y las tarjetas miden lo que cuentan.
9. **Cotizar.** Las listas desplegables muestran su flecha y el pie con el total no se va de la vista en escritorio.
10. **Links.** «Quitar» y «Asignar inversores» en fila y en columnas, probado con cinco direcciones en un Link.
11. **Qué medir.** La misma medida en varios strings sale una vez.
12. **Letra, toque y foco.** Nada bajo 12 px, los botones chicos del teléfono a 48 px, foco visible en los puntos del mapa, y los días pasados de la agenda se leen.
13. **Texto al 130 %.** Barra, agenda, cobros, inicio, contratos y meses caben sin tocarse.

## Queda

**Alta**

- Si el servidor falla, las listas de la oficina (Cobros, Cotizaciones y demás) se quedan cargando sin decirlo. Hace falta que `src/datos` exponga el fallo.
- Sin señal, «Cotizar» abre una hoja que carga sin fin.

**Media**

- «-38 % en 303 tramos con sol de los últimos 3 días» es un título del servidor y no se entiende. Mejor «Rinde 38 % menos, 3 días».
- «Qué medir» avisa de la corriente continua («sigue viva con el breaker abierto»). Ya estaba y no se tocó: que lo lea quien revise los textos de seguridad.
- Si el técnico abre un sistema que no es suyo, vuelve al inicio con un aviso breve.

**Baja**

- Contratos sin cuota: «RD$ —» repetido en la lista.
- Rendimiento al 130 %: los 14 días quedan muy finos.
- Los puntos del mapa miden 30 px al toque. Al elegir una provincia se separan.

## Sin comprobar

- Lector de pantalla y teléfonos reales: solo navegador de escritorio con tamaño de teléfono.
- El tamaño de letra del sistema, porque la app usa píxeles: el 130 % es emulado.
- «Asignar inversores» se miró con datos puestos en la respuesta; no se guardó nada.
