# La factura de la luz y la medición neta

Consultado el 28 de diciembre de 2026. Los números viven en `apps/api/src/datos/tarifas.json`, cada uno con su resolución; la cuenta, en `apps/api/src/dominio/factura.ts`.

## De dónde sale cada número

| Qué | Fuente |
| --- | --- |
| Tramos y cargos fijos de Edesur, Edenorte y Edeeste, oct-dic 2026 | [SIE-121-2026-TF](https://sie.gob.do/wp-content/uploads/2026/10/SIE-121-2026-TF.pdf), art. 2 |
| Los de jul-sep 2026, solo BTS-1 | SIE-079-2026-TF, por [El Caribe](https://www.elcaribe.com.do/panorama/dinero/cuanto-paga-kwh-factura-electrica-rd/): dice que no cambiaron, y sus totales de 700 y 701 kWh cuadran en las tres |
| Cargo por uso de la red: 3.78 Edesur, 4.02 Edenorte, 3.88 Edeeste | SIE-121-2026-TF, art. 9: 25 % de la tarifa sin subsidio |
| CEPM: 22.90 la RBT-1 y 5.73 el uso de la red, septiembre 2026 | [SIE-147-2026-TF](https://sie.gob.do/wp-content/uploads/2026/11/SIE-147-2026-TF.pdf), arts. 1 y 2. No publica cargo fijo: sale «—» y no suma |
| Neteo, crédito al mes siguiente y cierre en diciembre | Reglamento SIE-007-2026-REG, art. 19 |
| Desde cuándo cobra Edesur el uso de la red a contratos viejos | [El Brifin](https://elbrifin.com/2026/10/19/paneles-solares-cargo-uso-red-edesur/): 1-nov-2026 a los de más de cinco años |
| Pago del crédito de diciembre en contratos de antes | Reglamento de medición neta de la CNE, art. 11.3.c: 75 % del primer rango de la BTS-1. Citado por SolarSim; no se ha leído el original |

## Confirmado con facturas reales

Son tres, sin nada que identifique a nadie, y están en `apps/api/test/factura.test.ts`: 373 kWh en Edesur (3,138.56), 1,150 kWh en Edenorte (16,272.81) y una de Edesur con inyección, 1,089 comprados y 692 mandados (6,063.68). La tercera confirma que los tramos van sobre el neto, que el cargo va sobre todo lo mandado y que su base es la tarifa sin subsidio.

## Sin confirmar

- **El precio de la CNE para el crédito de diciembre** en los contratos con el reglamento nuevo. No está publicado: sale «—».
- **Qué consumo elige el rango del cargo fijo.** Se usa lo comprado, que da la factura más alta. La diferencia es de RD$ 86.49 al mes como mucho.
- **Si a los contratos de antes les quitaban el 25 % cada mes o solo a fin de año.** El Brifin dice que solo al crédito que sobra en diciembre, y así se cuenta. SolarSim se lo quita a cada kWh mandado y dice que coincide con facturas, pero no enseña ninguna. Si tuviera razón, el ahorro de esos meses saldría alto. Lo resuelve una factura de antes del cargo.
- **Si Edenorte y Edeeste ya cobran el uso de la red.** No han dado fecha; el PLD denuncia que [las tres lo cobran](https://elnacional.com.do/nacionales/denuncian-cobro-irregular-25-usuarios-paneles-solares_575837.html). A los contratos viejos no se les cuenta, y la cuenta lo dice.
- **La fecha del contrato.** Se usa la de instalación.
- **Antes de julio de 2026** no hay cuadro: se usa el primero, y la cuenta lo dice.

## Lo que se decidió

- La factura va por mes de calendario. El rango lo pone el mes entero, proyectado si faltan días, y solo se suma lo leído.
- Sin saber si hay medición neta, lo que se manda a la red no cuenta y se pregunta.
- El pago de enero se enseña aparte: no suma al ahorro ni a la recuperación.
- La recuperación da un margen de años: 25 % con menos de 90 días leídos, 15 % con menos de 180, 10 % con menos de un año. Es criterio propio.
- La RMT-1 de CEPM va en dólares y no se ofrece.

## Lo tomado y lo descartado

- **Diferencia entre dos facturas** en vez de kWh por precio: es lo que recomienda la literatura de tarifas (LBNL) y lo que ya hace el régimen nuevo de SolarSim.
- **Cuadros con fecha de inicio y fin**, como [OpenEI](https://openei.org/services/doc/rest/util_rates/?version=7) y [Octopus](https://docs.octopus.energy/rest/guides/endpoints/): un mes viejo sigue con sus precios.
- **Home Assistant**, descartado como modelo: [no admite tramos ni cargo fijo](https://home-assistant.io/docs/energy/faq).
- **SolarSim**: se tomaron los números y las pruebas, no el código. Aquí el consumo es medido y no supuesto, cada mes usa su cuadro, el cargo depende de la edad del contrato y un mes sin leer borra el crédito en vez de inventarlo.

## Poner el cuadro siguiente

La oficina lo ve en «Por vencer» diez días antes. Se añaden filas a `tarifas.json` con su resolución y se actualiza el servidor; no hace falta publicar la app. Si dos cuadros se pisan, el servidor no arranca. Mientras falte, se usa el último y la cuenta lo dice.

## Para después (parte B, sin hacer)

Guardar las facturas del cliente, usar sus fechas de corte en vez del mes de calendario, comparar lo calculado con lo cobrado y avisar si no cuadra.
