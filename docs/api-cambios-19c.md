# API 19c: lo de cada inversor

Base `6d9f3d6` (instalación-6 sobre `origin/main`): usa su `conAparente`. Una migración (0026: dos columnas que nacen vacías). Tercera de cuatro.

## Con un solo inversor, nada cambia

Comparadas 1.313 respuestas con las de antes de la 19a: en los sistemas de siempre solo aparece `corrientesCalculadas.alMenos`. Lo demás que cambia es la nave de Haina, la planta nueva y los límites del Huawei de 80 kW. Los avisos de esos sistemas no llevan `afectados`, y `/sistemas/:id` no trae `inversores`.

## Lo nuevo

| Dónde | Qué |
|---|---|
| `GET /sistemas/:id` | Con dos o más, `inversores[]`: nombre, `seLee`, `vatios`, `hoyKwh`, `strings`, `sinCorriente`, `flojos`, `conPinza` |
| `GET /sistemas/:id/inversores/:inversor?fecha=` | Lo mismo más su última lectura, su día de cinco en cinco minutos, sus strings y sus avisos |
| `/strings`, `/series`, `/series/detalle` | Admiten `?inversor=`. Los strings se comparan con los iguales de toda la planta |
| `Alerta.afectados` | A qué inversores, qué strings, desde cuándo y hasta cuándo |
| `diasIncompletos` | También en rendimiento, balance, ahorro y resumen de la flota. Con alguno no hay kWh por kWp |

- Si hoy no se leyó entero a un inversor, `hoyKwh` es nulo y `hoyVan` dice lo que se le leyó.
- Un inversor de otro sistema da 404, como un sistema ajeno.
- `Sistema.strings` sigue viniendo entero.
- En `/strings`, con varios inversores hay una entrada por inversor y MPPT, con su `inversorId`. Antes se juntaba el MPPT 1 de todos.

## Un solo corte para «callado»

Se veía «4 de 5» arriba y los cinco sumando en el diagrama. Pasaba con la hora de las lecturas algo adelantada a la del servidor (las horas simuladas), y con un inversor que manda lecturas de otro origen: el total no lo contaba y `porInversor` lo daba por bueno. Ahora `porInversor[id].antigua` es `true` para todo el que el total no cuenta. **Las pantallas tienen que descartar los antiguos.**

## Potencia aparente y amperios

- Donde el equipo da VA por línea, la lectura (ahora y «a esa hora») lleva `crudo.respaldo.N.potenciaAparente` solo mientras `conAparente` lo dé por bueno, con `…aparente.potencia` y `…aparente.haceS`. Antes se juntaban VA de hace minutos con los W de ahora. Las casas sin VA no pagan nada.
- `corrientesCalculadas.alMenos: true`: son W entre V con factor de potencia 1.

## Los avisos

Varios con la misma causa a la vez son **un aviso con la lista**. El título dice cuáles si son pocos y cuántos si son muchos. Se cierra cuando se arregla el último.

El plan pedía una columna `inversor_id`. No sirve para un aviso de tres inversores, así que es una lista, `afectados`.

| Aviso | Cuándo | Quién lo ve |
|---|---|---|
| `string_sin_corriente` | Como hasta ahora, dentro de su inversor | Todos |
| `string_flojo` | Da un 15 % menos que los iguales; se cierra al 10 % | Electsun |
| `inversor_flojo` | Lo mismo de medio inversor o más, o del inversor entero | Electsun |
| `inversor_sin_lectura` | No contesta y los demás sí | Todos |
| Temperatura y fallas del equipo | Como hasta ahora, por inversor | Todos |

Para que algo sea flojo hacen falta tres horas de sol a la vez en los últimos tres días, al menos dos iguales con los que compararlo, y **saber hacia dónde mira cada string**. Sin orientación anotada no se juzga. Los límites están juntos, en `FLOJO` (`consultas/iguales.ts`).

## Los tres fallos que vio el paquete

Los tres se daban. Cada uno tiene su prueba, que fallaba antes.

1. **Falta la clave de una entrada:** se cuentan las entradas anotadas además de las leídas. Lo declarado vale como estimado y no se toma por el total del grupo.
2. **De noche, el que declara lo de todos:** si saca más de lo que dan sus paneles y su batería (20 % y 150 W de margen), su salida no vale. La casa sale por balance.
3. **Transferencia puesta en la planta eléctrica:** no hay casa, con `planta_electrica`. Tampoco si la planta llega a un inversor que no dice cuánto le da, con `falta_lectura`. Si nadie anotó en qué lado está puesta, se supone la calle, como el paquete.

En el tercero el paquete dice `falta_pinza`, que despistaría: la pinza está. Conviene que use `planta_electrica`.

## Batería de varios inversores

El mismo criterio que el paquete: es la misma si coinciden tensión, carga y corriente, y si en el banco uno da otra corriente, cada uno mide la suya. Sin alguna de las tres cifras, ausente con `bateria_compartida`. La compartida cuenta una vez y lleva `bateriaEstimada`.

**La diferencia:** el paquete mira un instante y la API las últimas seis horas, o el día entero al cerrarlo. Dos inversores pueden coincidir un momento por azar, o leerse con segundos de diferencia. Por eso la corriente tiene aquí más margen (2 %), entre el 2 y el 10 % no se decide nada y gana lo que más veces se vio. Así puede pasar que el paquete diga ausente un rato y la API ya lo sepa.

## La pinza

- Sin ninguna anotada: `falta_pinza`, como el paquete.
- Dibujada, sin decir qué inversor la lee: `falta_pinza_de`.

## La casa por balance

No se marca de otra forma. `cargaCalculada: true` ya dice lo mismo que el `estimado` con `sin_perdidas` del paquete: sale de sumar y restar, sin contar lo que se pierde en el inversor.

## El tope físico

Crece con el inversor: su potencia más la mitad, y nunca menos de los 100 kW de siempre. Lo que pasa por la entrada (calle, casa, comprado y entregado) admite la suma de todos. El que no se sabe de qué tamaño es cuenta con 100 kW. **En una casa no cambia nada.**

El Link tiene el mismo filtro y va aparte, en `api-19c-link.patch` (`packages/modbus`). Usa la potencia que dice el propio equipo. **Sin ese parche, un inversor de más de 100 kW, o la calle de una planta, siguen llegando ausentes a esas horas.** Desde el cable no se sabe cuántos inversores hay, así que en los de 20 kW o más deja pasar lo de la entrada con holgura y la API decide.

De los perfiles que hay, solo Huawei, Deye y Senergy leen su potencia. En los demás sigue el tope de 100 kW.

## La demo

- **Parque Industrial Norte:** 630 paneles de 610 W en 45 strings de 14, nueve por inversor. Con 18 en serie pasaba de los 750 V que admite el inversor. Ahora son unos 700 V en frío y 557 V trabajando. El string 14, del segundo inversor, da el 62 %.
- **Nave Industrial Haina:** tenía el mismo problema (unos 857 V). Ahora son siete strings de 13, unos 700 V en frío.
- Una prueba compara todos los sitios de la demostración con la ficha de su inversor: tensión a 10 °C, trabajo entre 10 y 70 °C, y corriente por entrada.
- La ficha del Huawei de 80 kW no tenía tensión ni corriente máximas. Salen de su hoja oficial: 750 V, 48 A y 66 A.

## Lo que queda fuera

- El paquete deja la calle ausente si algo cuelga antes de la pinza (`cuelga_antes`). La API aún no lo mira.
- Un Link que lee varios por el mismo cable: 19d.
- Las baterías completas no se han corrido aquí (van en GitHub Actions).
- Los amperios calculados no usan los VA, aunque los haya.

Coste en la base de pruebas, mediana: guardar una lectura de un inversor de la planta, 12 ms (una casa, 4); `GET /sistemas/:id`, 29 ms (casa, 12).

## Para quien siga (golpe en la calle, `usoBateria`, 19d)

- **Sumar varios:** `consultas/planta.ts` (`plantaDe`, `sumarAhora`, el día) y `dominio/planta.ts` (puro). Lo de cada uno, en las tablas `*_inversor` por `puesto`; lo de la planta, en las de siempre. Con un inversor no se escribe nada nuevo, y hay que mantenerlo así.
- **Avisos:** `alertas.ts`. Uno abierto por código, con `afectados`; `abrirDeUno`/`cerrarDeUno` van con cerrojo. `DE_CAMPO` (`dominio/entradas.ts`) es lo que no ve el cliente ni cambia la frase del sistema: el hecho del golpe en la calle para el técnico va ahí. Los de la calle son `red.*` y `SUELTO`, y no se llevan por inversor.
- **Batería llena y quieta:** reglas en `alertas.ts` y salud en `consultas/salud.ts`.
- **19d:** `link_inversores.canal` ya existe (número en el cable, 0 = el único). Faltan el `id` Modbus en el contrato del Link y el emulador con varios.
- **Migraciones:** la siguiente es la 0027. `drizzle-kit generate` pisa la instantánea anterior: hay que recuperarla de git y comprobar que su `id` es el `prevId` de la nueva.
- El paquete de la instalación deja la calle ausente con `cuelga_antes`; la API no.
