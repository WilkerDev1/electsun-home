# WeCo XTS: sacar el RS485 con la tapa cerrada

Hoja para el técnico que lo cablee. Los pasos y las páginas son del [manual XTS para Latinoamérica, 2026-07-10](https://wecobatteries.com/wp-content/uploads/weco-docs/4323/5a2ee239f396f9fd66436a4b19884560.pdf). Lo marcado con ◇ es nuestro, no del manual: decide el técnico.

**Para qué:** leer los datos del inversor. El programa solo lee; no puede cambiar ajustes.

## Qué se conecta

| Borne verde «RS485», en la placa del centro (p. 30) | Cable |
|---|---|
| 1 · RS485 A | un hilo del par |
| 2 · RS485 B | el otro hilo del mismo par |
| 3 y 4 | repiten A y B: libres |

- El borne es enchufable, de 4 polos. Tornillos M2 a 0,2 N·m. Si no está puesto: con el inversor vienen 3 conectores verdes de 4 polos (p. 13).
- El cable sale por el prensaestopas central, COM2 (p. 30). La tapa cierra normal. **Si por ahí ya pasa otro cable, como el de la batería, hay que compartirlo sin perder el sello:** míralo antes de comprar.
- ◇ Par trenzado, mejor apantallado, con aislamiento apto para ir dentro del inversor y separado de los cables de potencia.
- No usar: BMS, PARAL, RSD, DRMS ni COM1.

## Antes de abrir la cubierta interior (p. 8, 37 y 38)

Ni con lluvia ni con humedad, y con pulsera antiestática (p. 8).

1. Orden de apagado desde la app. **Sin ella, al abrir la red el inversor pasa a modo aislado y sigue dando tensión** (p. 37).
2. Abrir el breaker de la red.
3. Abrir el corte de los paneles. ◇ También el «PV SWITCH», a la izquierda del inversor.
4. Abrir el breaker de la batería.
5. **Esperar 15 minutos.** La etiqueta del equipo dice 5 y el manual 15: vale la más larga.
6. Medir y comprobar 0 V en los bornes: GRID, **BACKUP**, GEN, paneles y batería.

◇ **Si la casa tiene bypass**, se puede quedar con luz de la calle mientras tanto. Según cómo esté hecho, la calle puede llegar también a la salida del inversor: por eso se mide BACKUP con el bypass ya puesto. Si marca tensión, no se abre.

Siguen con tensión aunque todo esté abierto: los cables de los paneles hasta su corte mientras haya luz, la batería hasta su breaker y la red hasta el suyo.

## Después

1. ◇ Con el cable puesto y el otro extremo suelto, comprobar que A y B no tocan masa ni entre sí.
2. Cubierta interior con sus 4 tornillos M4 (p. 20) y su cable de tierra, el verde y amarillo.
3. Encender: batería, red, paneles y, al final, el «PV SWITCH» (p. 38). Antes de cerrar cada uno, medir que su tensión está en rango.
4. ◇ Medir entre A y B en continua, en la punta de fuera: como mucho unos pocos voltios. Si hay más, no se enchufa nada.
5. ◇ Portátil con su batería, sin el cargador. Primero solo escuchar; se pregunta al inversor únicamente si en ese cable no habla nadie más.

## Sin confirmar

- Que ese borne conteste a lecturas. El manual solo dice que es para «un módulo de control RS485».
- Que comparta línea con el módulo Wi-Fi. Por eso se escucha primero.
- La garantía: el manual prevé quitar esa cubierta para conectar (p. 20), pero pide personal cualificado.
