# apps/web

La app de Electsun Home. Las pantallas son las del prototipo aprobado (`docs/rediseno/prototipo`, commit `40cc7d0`): mismo árbol, mismos
nombres de archivo. Aquí solo cambia de dónde salen los datos.

```
pnpm --filter @electsun/web dev          # http://127.0.0.1:8141, contra la API de API_URL (por defecto http://127.0.0.1:8150)
pnpm --filter @electsun/web dev:ficticia # las mismas pantallas con los datos del prototipo
pnpm --filter @electsun/web build        # dist/, lo que sirve la API con WEB_DIR (`pnpm demo` la construye y la sirve sola)
pnpm --filter @electsun/web test         # adaptadores, sesión, cola, frontera y lo que se publica
pnpm --filter @electsun/web tipos
CLAVE=… pnpm --filter @electsun/web recorrido http://127.0.0.1:8150 http://127.0.0.1:8151  # de punta a punta, con la demo en marcha
CLAVE=… pnpm --filter @electsun/web grabar http://127.0.0.1:8150                           # respuestas para las pruebas, solo de la demo
```

## Las tres capas

**La frontera es la carpeta `src/datos/`.** Las vistas importan de ahí funciones y tipos (`vivoDe`, `casoDe`, `lecturas`, `FLOTA`…) y no
saben de dónde vienen. Hay dos carpetas con los mismos nombres de archivo y las mismas funciones:

| | Dónde | Qué hace |
| --- | --- | --- |
| Modelo de pantalla | `src/datos/*.ts` | Lee lo que ya está calculado en el modelo. No pide nada y no conoce la API. |
| Fuente real | `src/fuentes/real/` | Pide, escucha el vivo, guarda copia y convierte. `adaptar/` son funciones puras: respuesta de la API → modelo. |
| Fuente ficticia | `src/fuentes/ficticia/datos/` | Los `datos/` del prototipo, tal cual. |

Cinco archivos son nuestros y tienen un gemelo ficticio, así que lo que se añada a uno va también en el otro:

- `src/fuentes/motor.ts`: la hora, quién está dentro, la red y cuándo hay algo nuevo que pintar.
- `src/datos/camara.ts`: la cámara y el lector de series; el ficticio dibuja una foto de ejemplo.
- `src/datos/instalacion.ts`: las piezas y los cables de cada sistema, lo anotado, el medidor y el dibujo (`GET /sistemas/:id/instalacion`); el ficticio
  es el `instalacion/perfil.ts` del prototipo. Lo que nadie anotó llega ausente: aquí no se pone ningún calibre ni breaker de tabla. Con `EDITA` en falso
  se mira y no se cambia.
- `src/datos/secciones.ts`: Energía, La calle y Clima del cliente, cada una en un solo objeto; junto a cada campo va la ruta de la que sale. Las vistas de
  `pantallas/cliente/` no calculan nada. `faltaEnergia`, `faltaCalle` y `faltaClima` dicen por qué no hay nada: aún llega, sin red, falló o no lo tiene.
- `src/datos/app.ts`: lo que las vistas necesitan y los datos del prototipo no tienen (a quién llamar, cómo va un escaneo, si ya llegó la
  ficha). Así el resto de `src/datos/` conserva los nombres del prototipo y sus parches entran sin mirar los nuestros.

`src/entrada/` es lo que hay antes y alrededor de las pantallas: entrar, sesión vencida, cuenta, sin conexión, cargar. No existe en el
prototipo.

- `pnpm dev:ficticia` cambia una carpeta por la otra al resolver las importaciones (`vite.config.ts`). No hay ningún `if` en las vistas.
- El paquete publicado no puede llevar la ficticia: `pruebas/publicado.test.ts` falla si algún módulo de `dist` viene de ahí.
- `pruebas/frontera.test.ts` comprueba que todo lo que las vistas importan de `datos/` existe en las dos.

**Cómo se repinta.** `FLOTA`, `JORNADA`, `SALE` y compañía son enlaces vivos (`export let`). El motor los cambia todos a la vez y avisa a
`contexto.tsx`; `usar()` es el gancho que suscribe a cada vista. `ahora` crece en cada publicación, así que un `useMemo` que dependa de
`ahora` se rehace solo. Uno que lea `FLOTA` sin depender de `ahora` se queda viejo: es un error. `pnpm lint` ve ahí
una dependencia de más: se deja, con su `// eslint-disable-line react/exhaustive-deps`.

## Red, sesión y cola

- Cada dato se pide al leerlo y se vuelve a pedir cuando caduca (`tienda.ts`). `leer()` nunca espera: devuelve lo último o nada.
- El sistema abierto se escucha por `/sistemas/:id/vivo`. Si calla un minuto o vuelve la red, se reconecta.
- **Sin señal** la app se abre igual (`public/sw.js` guarda la página, el código, la letra y los dibujos vistos) y enseña la última copia
  con su hora. La flota, las fichas abiertas, la historia y el historial quedan en el teléfono; al salir se borran.
- Lo que se escribe sin señal espera en `cola.ts`, a nombre de quien lo hizo, y sale en orden. En cuanto se vuelve a hablar con el servidor se
  vacía. Lo que el servidor no acepta se aparta y se dice («No entró»), no se pierde en silencio.

## La visita

Es un modo aparte: `App.tsx` la pone a pantalla completa, sin la navegación. Las vistas (`pantallas/visita/`) reciben un objeto con todo
(`DatosVisita`) y otro con lo que se puede hacer (`AccionesVisita`); los arma `datos/visitaActiva.ts`.

- **Todo se ve antes de subir.** `datos/trabajos.ts` pone lo pendiente encima de lo que dijo el servidor: visita, agenda y qué llevar.
- **Cada cambio va a su sitio** (`reparte`) y sale por la cola en cuanto hay señal. Lo anotado fuera de la hoja (notas, letra, lo marcado en las
  fotos, piezas, propuestas, firma, corte y por dónde iba) va a `PUT /visitas/:id/campo`, un dato por clave (`fuentes/real/campo.ts`): gana lo
  último de cada dato y se puede seguir desde otro aparato. Una propuesta sube además como hallazgo, que es lo que se cotiza.
- **En el aparato solo queda** lo que la API no guarda (`fuentes/real/libreta.ts`): las averías que no salen de una pregunta, con sus fotos, y un
  cambio por un modelo fuera del catálogo. Suben al enviar; mientras, arriba pone «Sube al enviar», no «Subido».
- **Volver a ver una visita** (`abreInforme(id)`, desde cualquier sitio): `datos/cerrada.ts` lee la visita y `campo` y arma el mismo `Informe` que ve
  el cliente, con lo demás debajo. Lo que la API no manda a un rol, no sale; lo descartado no entra en el informe.
- **«No se pudo»** contesta con un porqué lo que no se pudo mirar o tocar. No impide enviar, y el informe del cliente dice «No se pudo revisar».
- **El día se calcula en el aparato** con `@electsun/agenda`, las mismas reglas del servidor. Las horas marcadas son las de cuando se tocó, no las
  de cuando hubo señal.
- **Lo que no tiene vuelta atrás espera** a que pase su «Deshacer» (`desde`): devolver el día y quitar una foto que ya subió.
- **Cambiar de día y poner una visita** funcionan sin señal (`mover` y `agendar` en la cola). El cambio de día sube con `era`, cómo se veía: si la
  oficina la cambió, la canceló, se la quitó o habló con el cliente, el servidor no la toca. La visita nueva sube con `clienteId`, así que repetir el
  envío no la duplica; antes de crearla se mira que la casa no tenga otra que no se conocía. Lo que no entra se dice en «No entró», con solo
  «Entendido».
- **La hora que se ofrece al agendar o mover** es la de `GET /sistemas/:id/huecos` (`huecosPara`, y `diasPara` en `trabajos.ts`): ahí se llega a esa
  hora. Sin señal, el técnico ve los suyos calculados en el aparato con `@electsun/agenda` y la oficina ninguno.
- **Para usarla sin señal** hay que haber abierto la app con señal ese día: trae las visitas de hoy y del próximo día, sus fichas, la visita
  anterior, el catálogo y los dibujos (`preve`, unos 5 MB una vez).
- **El corte no sale** hasta que un técnico de Electsun lo revise (`REVISADO` en `datos/corte.ts`), y tampoco viaja en lo publicado: al compilar entra
  `src/cerrado/` en lugar de `datos/corte.ts` y de su hoja (`vite.config.ts`). Con `REVISADO` puesto vuelven solos. Mientras, lo que toca bornes se pregunta
  como siempre, con su aviso, y en ningún sitio se dice que algo esté cortado.
- **La cámara** pide https. Sin él, o sin permiso, el disparador abre el selector de archivos. El lector de series necesita `BarcodeDetector`
  (Chrome en Android lo trae); donde no está, se escribe.

```sh
pnpm --filter @electsun/web recorrido:visita http://127.0.0.1:8150   # ANCHO=390 ALTO=844; la hace entera sin señal y mira el servidor; INSEGURO=1, como sin https
```

## Vincular un Link

`pantallas/vincular/` sobre `datos/vinculo.ts`. Se abre con `ponPedido` o sola al llegar a `/vincular?l=…#c=…` (o `&c=…`). El código vive en memoria
(`fuentes/real/vinculo.ts`): sale de la dirección al cargar, va en el cuerpo del `POST` y no pasa por la cola, así que sin señal no se vincula. La
cámara de dentro pide https y `BarcodeDetector`; sin eso se escribe, o se abre el QR con la del teléfono. Quién puede, y si el Link ya es de otro,
lo decide el servidor.

Un Link puede leer varios inversores del mismo cable (API 19d): su `linkId` se repite en `monitoreo.links` y la fila es `linkId` + `idModbus`
(`clave` en `linksDe`). Escanear manda esa dirección; quitarlo quita todos. En «Monitoreo» se dice qué inversor es cada una (API 32,
`PUT …/vinculo/canales`, la lista entera).

## El dibujo de la instalación

`src/instalacion/` es el del prototipo. El cálculo (qué pasa por cada cable, qué falta, qué no aguanta) es de `@electsun/instalacion`, el mismo paquete que usa
el servidor. Si la guardada no se puede leer y no hay copia, sale la de partida con lo que dice la ficha (`deLaFicha`), sin nada anotado.

En el escritorio el tamaño lo pide la pantalla, no el sistema (regla 1 de `docs/sistemas-grandes.md`): el alto está en `.cabina` (`sistema.css`) y el tope de
los equipos en `TECHO` (`Dibujo.tsx`). A pantalla completa crece hasta donde quepa. Los rótulos miden siempre lo mismo, 13 px o más.

| Ventana | Alto de la caja | Inversor |
| --- | --- | --- |
| 1366×768 | 442 px | 119 px |
| 1440×900 | 492 px | 148 px |
| 1920×1080 | 560 px | 198 px |
| 2560×1440 | 640 px | 221 px |

Con más de 12 strings no va un rótulo por string, y los trazos quedan para lo que no se sabe si existe. Lo que falta por anotar se enciende con «Faltan N».

**Por partes** (`planta.ts`, del diseño 11). Hasta cuatro strings se ve cada panel; hasta doce, un bloque por string; con varios inversores, un bloque por
inversor, y con más de cinco, en cuadrícula. Tocar uno entra en él y tocar un string, en el string (`Partes.tsx`). La selección se llama `i0…` y `s0…`; el
puesto sale del orden de la ficha (`inversoresDe`), nunca del nombre de la pieza. Si no está anotado a qué inversor llega cada string, van todos juntos y no se
entra. Los strings se comparan entre todos los de la planta (`datos/plantas.ts`): por debajo del 78 % de lo normal, en ámbar.

Los pasos del corte no salen, ni en «Qué revisar» ni en el dibujo, mientras `REVISADO` y `PASOS_REVISADOS` sigan vacíos (`pruebas/instalacion.test.ts`).

```sh
CLAVE=… pnpm --filter @electsun/web recorrido:instalacion http://127.0.0.1:8150   # solo mira; teléfono y escritorio, tres casas
```

Con varios inversores y uno callado, la cifra es lo que suman los demás y lleva siempre su «4 de 5» (`Van` en `modelo.ts`, `Faltan` y `Cifra van` en `ui/base.tsx`, las frases en `ui/van.ts`). Quien pinte `m.pv` o `b.sol` pinta también `m.van?.pv` o `b.van`.
La curva deja el hueco y lo parcial va a trazos (`dia.van`). Con algo parcial no hay comparación con ayer ni previsión. En varios días juntos se suma lo que se supo y se dice «2 días incompletos».
**A una hora pasada** `porInversor` no sirve: lo de cada uno sale de `/sistemas/:id/historia/inversores` (`adaptar/inversores.ts`), con sus mismos
huecos, y con ello se arma la lectura de esa hora (`cadaUnoA` en `datos/sistemas.ts`). Los inversores se piden al abrir la planta y sus strings solo al
mirar atrás (`pideCadaUno`); lo pedido después de esa hora no se repite. Sin respuesta, el diagrama usa lo de la planta (`Aparte.planta`). El total de
paneles y el de cada inversor salen de lo que dice el inversor (`Aparte.totales`): dos strings en la misma entrada no salen uno a uno en el dibujo. El mapa
«Strings, hora a hora» sigue sin ofrecerse en plantas: pediría los strings de todo el día al abrir.

## El taller

`pantallas/alta/Taller.tsx` es el mismo dibujo en modo edición (`useMesa` con `taller`), con lo que falta al lado y la ficha de lo que se toca (`Equipo.tsx`,
`Fichas.tsx`). Se llega al crear un sistema, con «Completar» en la ficha de uno al que le faltan cosas y con «Corregir» en la de cada equipo (`/taller/<id>/<pieza>`).

- `datos/taller.ts` no guarda nada aparte: cada gesto es un cambio de `instalacion/cambios`, con su deshacer, y sin señal espera en la cola como los demás.
- El inversor, los paneles y la batería que aún no se saben salen a trazos para poder tocarlos (`conHuecos`). **Son del dibujo: no se guardan** ni cuentan en los totales.
- `pendientesDe` ordena lo que falta por cuándo se sabe (en la oficina, en la casa, al conectar el Link) y dice qué se gana. No hay porcentajes.
- El voltaje de un string es el de vacío en frío (`vocEnFrio`), la misma cuenta que usa el servidor. Sin ficha del panel o del inversor no sale voltaje ni reparto.
- La versión ficticia no lo lleva (`TALLER = false`): allí «Editar» sigue abriendo el dibujo.

```sh
CLAVE=… pnpm --filter @electsun/web recorrido:taller http://127.0.0.1:8150   # ESCRIBE: crea un cliente y un sistema por pasada. O solo `telefono`, `escritorio`
```

## Energía, La calle y Clima

Hasta qué día se puede ir atrás lo dice la primera lectura si el servidor la da (solo en los recién puestos en marcha); si no, los días y meses con algo
leído. Un rato sin lecturas va vacío: no cuenta como con luz. Un aviso, un corte o un suceso lleva siempre su hora y lo que duró o lo que lleva.

```sh
pnpm --filter @electsun/web recorrido:secciones http://127.0.0.1:8150   # solo mira; teléfono y escritorio, con la cuenta «Cliente»
```

## Reglas del modelo

- **Ausente no es cero.** Lo que falta llega `null`. En los pocos campos que el prototipo tipó como número a secas (`kwp`, `inversorKw`,
  `soh`, `ciclos`), llega `NaN`; `num()` y `<Cifra>` escriben «—» en los dos casos.
- **Unidades.** La API da W; el modelo, kW. Batería positiva al descargar y calle positiva al comprar, igual en los dos lados.
- **El día son 144 tramos de 10 min** en la hora del sistema, no la del teléfono. Un hueco es `null` y se dibuja como hueco. Después de
  ahora solo hay producción esperada; la casa, la batería y la calle de mañana no se inventan.
- **La cifra de ahora es la última lectura.** No respira: se mueve cuando llega otra. Los kWh de hoy son los del contador del equipo.
- **Una lectura puede no sumar.** Los bloques no se leen en el mismo instante: con nubes, paneles, casa y calle no cuadran. La diferencia no es
  calor ni una falla, y la casa nunca se saca restando.
- **El panel**, siempre por string (`panelDe(s, i)`, `textoPaneles(s, i)`): un sistema puede llevar varios. No hay «el panel del sistema».
- **El modo del inversor**, solo si el equipo lo dijo (`config.modoTrabajo`).
- **Pérdidas**, solo si la casa la contó el equipo (`casaMedida`). Si es una cuenta, restarla da siempre cero.
- **La tensión de la calle se juzga con la red anotada.** La que se deduce de lo medido no puede decir si lo medido está bien.
- **Los amperios de alterna** los calcula el servidor y llevan «≈». Si no los da, faltan: aquí no se calculan.
- **La situación la decide el servidor.** Ni el estado, ni el caso, ni la salud se deducen aquí.
- **El clima simulado** solo se enseña en un sistema también emulado. Con lecturas de verdad, no sale.
- **Los pasos de «Qué revisar»** no salen: faltan por revisar (`PASOS_REVISADOS` en `src/fuentes/real/adaptar/caso.ts`). Salen la prueba, qué medir con su
  valor esperado y qué llevar.

## Traer un cambio del diseñador

El diseñador trabaja en `docs/rediseno/prototipo`. Aquí las líneas son largas y las tocamos los dos, así que un `git apply` chocaría en
cada línea compartida. `herramientas/traer-diseno.mjs` hace una fusión a tres bandas **palabra a palabra**:

```
pnpm --filter @electsun/web traer-diseno                 # enseña qué entraría; no escribe
pnpm --filter @electsun/web traer-diseno --escribe       # lo aplica
pnpm --filter @electsun/web traer-diseno --a <commit>    # hasta ese commit (por defecto, lo que hay en la carpeta)
```

1. La base es el commit de `diseno.json`: lo último que se trajo. Al escribir se actualiza, salvo que se traiga de una carpeta sin commit.
2. `src/datos/*` del prototipo entra en `src/fuentes/ficticia/datos/*`. Todo lo demás, en el mismo sitio.
3. Las diferencias sabidas (la ruta de `tokens` y la de los logos) se igualan antes de comparar.
4. Lo que choque de verdad queda marcado en el archivo con `<<<<<<<`, y el guion sale con error.
5. Un archivo que solo cambió el diseñador entra tal cual, y puede volver a estar sin conectar: por ejemplo, una pantalla del administrador.
6. Después, `pnpm tipos` y `pnpm test`. Si el diseño nuevo usa un dato que la frontera real no tiene, la compilación dice cuál: se escribe
   en `src/datos/` y su adaptador, y si la API no lo da, se devuelve ausente y se apunta.

Con la visita (`e3d55b0`) hubo 6 choques, todos donde el diseño cambia justo lo que aquí se había conectado o apagado. Dos archivos del
prototipo cambian de carpeta (`APARTE` en el guion): lo que guarda la visita vive en `datos/`.

Lo último que se trajo es el diseño 9 (`39f91ff`, la instalación). De `e020605` se trajeron Clientes y las dos monedas; falta el administrador en tableta: sus archivos
salen en el guion como «aquí ya no está». Los casos raros se ven en la versión ficticia con `caso=` (`src/fuentes/ficticia/datos/casos.ts`); en la real no
existen. Mientras el corte no esté revisado, sus tareas se dejan para otra visita (`aplaza` en `src/datos/visita.ts`): no se preguntan, no se
enseña su orden y el informe las cuenta como pendientes.

Para que siga entrando limpio, en los archivos de las vistas:

- no se mueve ni se renombra nada, y no se pasa formateador;
- se cambia lo mínimo de cada línea, y solo para leer otro dato;
- un fallo visual no se arregla aquí: se anota y se le pasa al diseñador;
- lo que es solo nuestro (entrada, rutas, avisos de red) va en archivos propios.

## La batería

`datos/bateria.ts` junta lo que da su equipo y lo que se calcula: lo guardado (carga por capacidad por salud) y, si el equipo no los lleva, los ciclos (lo que ha dado entre lo
que cabe). Siempre salen con «≈». Cuánto dura y a qué hora se llena o llega al mínimo lo dice `GET /sistemas/:id/bateria`. Lo que un equipo no lee no ocupa sitio, ni en la
ficha ni en la revisión automática.

## Los gestos

- **Acercar una gráfica del día** pide las lecturas de ese rato (`src/datos/finas.ts`, `GET /sistemas/:id/series/detalle`), 140 ms después de que
  el dedo pare. Al seguir moviéndolo se cancela la petición anterior; mientras llega la nueva se ve lo que había.
- Cada curva lleva sus horas. Un nulo empieza un hueco: ni se une ni se lee. Si el punto junta varias lecturas, detrás va la franja entre la
  menor y la mayor.
- Con lecturas se llega al cuarto de hora. Donde solo quedan medias de cinco minutos, a una hora (`minimoDe`). Si el rato tiene de las dos, cada
  parte sale con lo mejor que queda.
- La suma de la flota y lo que se calcula de varias métricas no tienen detalle: se quedan con la línea del día.
- **La hora que se mira dice lo mismo en todas partes.** `src/graficas/detalle.ts` pasa el detalle a `usar().m`: la línea, las fichas y la casa.
- **El botón Atrás del teléfono** cierra la hoja, el lateral, el buscador, el diagrama o la gráfica a pantalla completa antes de salir de la
  pantalla (`src/ui/atras.ts`). Lo que use `Capa` o `useAtrapa` ya lo tiene; lo demás llama a `useAtras(abierta, cerrar)`.
- Los datos de demostración del diseño están solo en `src/fuentes/ficticia/datos/finas.ts`.

```sh
pnpm --filter @electsun/web recorrido:gestos http://127.0.0.1:8150 ficha          # o tableta, atras. ANCHO=360
SISTEMA='…' pnpm --filter @electsun/web recorrido:gestos <dirección> casa          # un sistema de verdad, solo mirando
pnpm --filter @electsun/web recorrido:gestos http://127.0.0.1:8141 inicio         # o avisos: el cliente, con `dev:ficticia`
```

**El mapa.** Dos dedos en el inicio, uno en el grande. Las cuentas están en `src/graficas/grupos.ts` y `andar.ts`; el archivo de las calles, en `docs/mapa.md`.

```sh
pnpm --filter @electsun/web recorrido:mapa http://127.0.0.1:8150 dedo              # o grande, sincalles, raton, teclado, ruta, fluido. CUANTOS=300
```

## La oficina

- Lo que solo ve la administración (cotizaciones, facturas, contratos, técnicos) se pide únicamente con ese papel. Quien manda es el servidor:
  a los demás les contesta 403, y `herramientas/recorrido-oficina.mjs` lo comprueba.
- **Una lista sin llegar no es una lista vacía.** `llego(que)` lo distingue, y `Total` y `Vacio` (`pantallas/admin/comun.tsx`) ponen «—» hasta
  entonces.
- **El dinero lleva su moneda** y no se suma con otra.
- **Rendimiento:** `NaN` es «cargando» y `null` es «sin lecturas». Se pintan distinto.
- **Deshacer** solo se ofrece si la API sabe deshacerlo (`seDeshace`). Si no, se pregunta antes.
- `PUEDE` y `AGENDA` (`src/datos/`) apagan lo que la API todavía no hace: ver las solicitudes ya cerradas y la agenda de la oficina. Al llegar su
  ruta, se conecta y se enciende.
- **Las cotizaciones se piden a `/listas/cotizaciones/todas`**: trae también las de quien aún no tiene sistema, con `sistema` vacío. Para su nombre,
  `deQuien`; lo que vaya a la agenda o a un sistema las deja fuera.

## Probar la oficina

```sh
pnpm --filter @electsun/web recorrido:oficina http://127.0.0.1:8150   # ANCHO=390 en el teléfono; el del técnico está arriba
```

El recorrido de la oficina deja todo como estaba, salvo con `COBRA=1`: un cobro no se puede deshacer todavía.

## La cuota del plan

`datos/plan.ts`. «Automático» es que el cobro de cada período se apunta solo como pendiente: no se le saca dinero a nadie, y así se dice en pantalla.
La oficina lo ve en cada contrato (`pantallas/admin/Cuota.tsx`: anotar, cambiar o quitar la cuota, encenderlo, si el cliente puede pararlo y los períodos sin cobro) y en Cobros lo que
falta por apuntar, de `cobroDelPlan` en `/flota`. Apuntar no se deshace: se pregunta antes. El cliente lo ve en Visitas y en Facturas
(`pantallas/cliente/Cuota.tsx`) y, si `puedeParar`, lo para él; el motivo del compromiso lo lee. La versión ficticia no enseña nada de esto.
Al cambiar el importe con cobros ya apuntados se avisa antes: lo pendiente se queda con lo de antes, y para corregir un importe mal puesto hay que mandar
otra fecha en «Desde».

## El inicio del cliente

De fábrica salen pocas piezas: ocho en escritorio (`fabricaDe` en `src/datos/inicio.ts`, según lo que haya) y cinco o seis en el teléfono. Lo demás sigue
en «Personalizar» y «Ordenar el inicio», y lo que cada uno guardó se respeta. Las tallas de una tarjeta se guardan por su índice: **una talla nueva va al final**.
`cierra` (`src/panel/rejilla.ts`) estira la última de cada fila para no dejar huecos. El menú lleva a páginas (`src/pantallas/cliente/Paginas.tsx`), no a tarjetas.

Un aviso dice siempre su hora y lo que lleva: «Hoy, 9:40 am, lleva 1 h 56».

## Ahorro y papeles del cliente

`pantallas/cliente/Dinero.tsx` y `Papeles.tsx` reciben todo hecho de `datos/dinero.ts` y `datos/papeles.ts`. Lo que aún no está llega como `{ L, falta }`: aún llega,
sin red, falló o no hay. Sin tarifa anotada no sale ningún peso: se pide, y mientras se ven los kWh. Pesos y dólares van cada uno con su total.
Se ven sin señal, y no se manda nada: una respuesta o un cambio de día no pasan por la cola, porque el servidor compara con lo que se tenía delante.

Una batería de respaldo (`usoBateria`) se anota en su ficha, junto a la reserva. Con eso, quieta y llena es «Lista», y la cifra que manda es cuánto dura «si se va la luz».

En la ficticia: `?papel=cliente&ver=dinero|visitas|cotizaciones|facturas|garantias|documentos` y `caso=nuevo|sintarifa|sinpapeles|debe|respaldo`.

```sh
CLAVE=… node herramientas/recorrido-papeles.mjs http://127.0.0.1:8150 390   # ESCRIBE: acepta la cotización y contesta la visita. Una demo limpia cada vez
```

Lo que falta en la API está en `PENDIENTE.md`.
