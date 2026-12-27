# `@electsun/instalacion`

Las piezas y los cables de cada cliente, y lo que se puede decir de cada uno con lo que lee su inversor. Según [`docs/instalacion.md`](../../docs/instalacion.md). Puro: sin base de datos, red, reloj ni dependencias. Lo usan igual el servidor y la app.

Todo parte de una `Instalacion`: el servicio de la calle, piezas, cables, y los equipos y strings que ya están en la ficha. `src/tipos.ts` la explica campo a campo. No se modifica: se hace otra.

| Para | Se llama a |
|---|---|
| Empezar: de «cómo es el sistema» y sus equipos a un dibujo entero | `plantilla(modelo)` |
| Cambiarla | `insertar`, `quitar`; `revisar` dice lo que no se puede leer |
| Lo que el manual dice que lleva dentro el inversor, para confirmarlo | `propuestas(inst)` |
| Lo que pasa ahora por cada pieza y cada cable | `ahora(inst, lecturasDe(inst, valores))` |
| Qué significa el consumo del inversor en esa casa | `vista(inst)` |
| Un indicio que hay que preguntar | `preguntas(inst, lecturas)` |
| Lo que debería marcar el medidor, y lo que se fue por donde no ve | `debeMarcar`, `comparar` |
| Lo que no cuadra, con su norma o su manual | `avisos(inst, momentos)` |
| Qué queda vivo al abrir breakers, y qué abrir | `conTension(inst, llaves)`, `queAbrir(inst, donde)` |
| Qué falta por anotar y qué se gana | `faltas(inst)` |
| Sin monitoreo | `limites`, `deberian`, `gasto` |

Los ejemplos de abajo se ejecutan: `pnpm ejemplos` escribe aquí lo que dan, y una prueba falla si dejan de decir lo mismo. La casa es inventada; lo leído es de un WeCo XTS de verdad.

## Crear

Nada de lo que pone la plantilla está anotado: ni un amperaje ni un calibre. Lo normal es toda la casa por el inversor.

<!-- plantilla -->
```ts
const i = casa()
return i.cables.map((c) => c.id)
```
```js
[
  'calle>medidor',
  'medidor>principal',
  'salida>tablero-casa',
  'tablero-casa>carga',
  'inversor:inv>salida',
  'principal>pinza',
  'pinza>inversor:inv',
  'principal>protector',
  'principal>tierra',
  'string:s1>fusible:s1',
  'fusible:s1>seccionador:pv.1',
  'string:s2>fusible:s2',
  'fusible:s2>seccionador:pv.2',
  'seccionador>inversor:inv:pv.1',
  'seccionador>inversor:inv:pv.2',
  'barra>breaker-bateria',
  'bateria:bat:1>barra',
  'bateria:bat:2>barra',
  'breaker-bateria>inversor:inv',
  'monitoreo>inversor:inv'
]
```
<!-- / -->

Los identificadores son fijos, así que la misma plantilla da siempre la misma instalación. Al meter una pieza en un cable, los dos trozos conservan el calibre y pierden el largo:

<!-- insertar -->
```ts
insertar(casa(), 'salida>tablero-casa', { id: 'corte', clase: 'seccionador', nombre: 'Corte rápido' }, 'corte>tablero-casa').cables.filter((c) => c.de === 'corte' || c.a === 'corte').map((c) => c.id)
```
```js
[ 'salida>tablero-casa', 'corte>tablero-casa' ]
```
<!-- / -->

Lo que el inversor lleva dentro va aparte, con su fuente, y no cuenta para nada hasta que alguien lo anota (`dentro`, `anotado`):

<!-- propuestas -->
```ts
propuestas(casa()).find((p) => p.pieza === 'breaker-bateria')
```
```js
{
  inversor: 'inversor:inv',
  lleva: { clase: 'breaker', puerto: 'bateria', amperios: 300, cuantos: 1 },
  pieza: 'breaker-bateria',
  fuente: {
    titulo: 'WeCo XTS-8K/10K/12K, manual para Latinoamérica 2026-07-10, apéndice C',
    url: 'https://wecobatteries.com/wp-content/uploads/weco-docs/4323/5a2ee239f396f9fd66436a4b19884560.pdf'
  }
}
```
<!-- / -->

## Lo que pasa ahora

<!-- ahora -->
```ts
const i = con(casa(), 'salida', { amperios: 70 })
const a = ahora(i, lecturasDe(i, LEIDO))
return { salida: a.piezas['salida'], medidor: a.piezas['medidor'] }
```
```js
{
  salida: {
    potencia: { valor: 481, tipo: 'medido' },
    tension: { valor: 260.5, tipo: 'estimado', supone: [ 'salida_como_calle' ] },
    corriente: { valor: 2.58, tipo: 'medido' },
    fases: [ { valor: 1.12, tipo: 'medido' }, { valor: 2.58, tipo: 'medido' } ],
    alMenos: true,
    sentido: 'ida',
    uso: { valor: 0.037, tipo: 'calculado' },
    viva: true
  },
  medidor: {
    potencia: { valor: -4761, tipo: 'estimado', supone: [ 'nada_antes' ] },
    tension: { valor: 260.5, tipo: 'calculado' },
    corriente: { valor: 18.28, tipo: 'estimado', supone: [ 'nada_antes', 'factor_potencia', 'reparto_fases' ] },
    fases: null,
    alMenos: true,
    sentido: 'vuelta',
    uso: { valor: null, motivo: 'sin_capacidad', porque: 'falta_amperios' },
    viva: true
  }
}
```
<!-- / -->

- `potencia` es positiva en el sentido del cable, que es el natural de la energía: de la calle, los paneles, la batería o el generador hacia la casa. `sentido: 'vuelta'` es vender o cargar.
- `corriente` es la de la fase más cargada. En alterna sale de dividir vatios entre voltios y es **lo menos** que pasa: con motores o fases desiguales pasa más, y entonces lleva `alMenos: true`. Si el inversor da los amperios valen los suyos, pero algunos, como este, solo dividen esos mismos vatios: si no se nota que los mida, también llevan `alMenos`. Ver «Con motores». Esos amperios, y los vatios de cada línea, siguen por donde siguen los vatios del cable y suponiendo lo mismo: al otro lado del breaker principal salen con «≈», no repartidos a partes iguales. Un 0 A de una línea solo vale si sus vatios también se leyeron y son 0, y otra línea sí marca. Al revés, los vatios que salen de una pinza que solo da amperios son **lo más** que puede haber.
- `uso` solo sale si alguien anotó de cuánto es. `0.8` es el 80 %.
- Cada cable trae además `caidaV` y `caida` si se anotaron calibre, material y largo.

`dato()` lo deja como el `Dato` de los contratos. Lo que se supuso y por qué falta algo se dicen con `SUPUESTOS` y `PORQUES`:

<!-- dato -->
```ts
const v = ahora(casa(), lecturasDe(casa(), LEIDO)).piezas['medidor'].potencia
return [dato(v), v.valor !== null && v.supone.map((s) => SUPUESTOS[s])]
```
```js
[ { valor: -4761, tipo: 'estimado' }, [ 'Que entre el medidor y el inversor no cuelga nada más' ] ]
```
<!-- / -->

## Con motores

Con `crudo.respaldo.N.potenciaAparente` se sabe lo que pasa de verdad por cada línea de la salida: VA entre su voltaje, con «≈» y `potencia_aparente`. Llega cada minuto o más y los vatios cada pocos segundos, así que hay que saber de cuándo es. `conAparente` recibe las vueltas de los últimos seis minutos, **tal como llegaron, sin rellenar una con lo de otra**, y pone en cada una los VA que siguen valiendo, con sus vatios (`crudo.respaldo.N.aparente.potencia`) y su edad (`…aparente.haceS`). Sin esas dos claves los VA no se usan:

<!-- aparente -->
```ts
const v = { 'respaldo.potencia': 900, 'respaldo.tension': 120, 'crudo.respaldo.2.tension': 120, 'crudo.respaldo.1.potencia': 600, 'crudo.respaldo.2.potencia': 300, 'crudo.respaldo.1.corriente': 5, 'crudo.respaldo.2.corriente': 2.5 }
const vueltas = [
  { ...v, 'crudo.respaldo.1.potenciaAparente': 1000, 'crudo.respaldo.2.potenciaAparente': 500 },
  { ...v, 'crudo.respaldo.1.potencia': 612, 'crudo.respaldo.1.corriente': 5.1, 'respaldo.potencia': 912 },
  { ...v, 'crudo.respaldo.1.potencia': 1200, 'crudo.respaldo.1.corriente': 10, 'respaldo.potencia': 1500 },
]
return conAparente(vueltas.map((valores, k) => ({ ts: k * 5000, valores }))).map((x) => {
  const p = ahora(casa(), lecturasDe(casa(), x)).piezas['salida']
  return { corriente: p.corriente, alMenos: p.alMenos }
})
```
```js
[
  { corriente: { valor: 8.33, tipo: 'estimado', supone: [ 'potencia_aparente' ] }, alMenos: undefined },
  { corriente: { valor: 8.39, tipo: 'estimado', supone: [ 'potencia_aparente', 'aparente_de_antes' ] }, alMenos: undefined },
  { corriente: { valor: 10, tipo: 'estimado', supone: [ 'potencia_aparente', 'aparente_de_antes' ] }, alMenos: true }
]
```
<!-- / -->

- Mientras los vatios se muevan poco (50 W y un 10 % de los VA) se deja quieta la parte de los motores y la cifra los sigue, sin saltos. Con `aparente_de_antes`.
- Si cambian más, la carga es otra: «al menos» hasta los VA siguientes, aunque los vatios vuelvan. Así cambia una vez por minuto como mucho, no en cada vuelta. A los seis minutos caducan.
- Se puede dar de una en una: la vuelta anterior, ya pasada por `conAparente`, y la nueva detrás.
- Los VA solo valen a lo largo del mismo hilo. Donde se junta o se reparte algo no se suman, y en la calle entra también lo del inversor: ahí es «al menos».
- Entre dos fases de tres, o si los vatios salieron de unos amperios, puede ser más o menos: solo «≈».
- `holgado(pasa)` dice si va sobrado. Con «al menos», o si se supone algo que puede quedarse corto, es nulo: no se sabe. **No pintes «bien» solo con `uso`.**
- `avisos` usa los VA si sus momentos pasaron por `conAparente`. Sin ellos solo avisa cuando ya se pasa con lo menos que puede llevar.

## Varios inversores

Cada inversor es un equipo de la ficha, con su línea. `StringPV.inversorId` y `Modelo.pinzaDe` dicen de cuál es cada string y quién lee la pinza de la entrada; `lecturasDe` recibe lo de cada uno por su equipo.

<!-- varios -->
```ts
const dos = [delCatalogo('uno', XTS), delCatalogo('dos', XTS), delCatalogo('pan', PANEL, 30)]
const i = casa({ equipos: dos, pinza: 'entrada', pinzaDe: 'uno', strings: [{ ...cadena(1, 1), inversorId: 'uno' }, { ...cadena(2, 1), inversorId: 'dos' }, cadena(3, 2)] })
const a = ahora(i, lecturasDe(i, null, {}, { uno: { ...LEIDO, 'pv.3.potencia': 0 } }))
return { planta: a.planta, calle: a.piezas['calle'].potencia, string2: a.piezas['string:s2'].potencia, string3: a.piezas['string:s3'].potencia, falta: faltas(i).filter((f) => f.datos.includes('inversor')).map((f) => f.donde) }
```
```js
{
  planta: {
    paneles: { valor: null, motivo: 'incompleto', porque: 'faltan_inversores', van: { valor: 5238, leidos: 1, de: 2 } },
    bateria: { valor: null, motivo: 'sin_capacidad', porque: 'no_aplica' },
    inversores: { leidos: 1, de: 2 }
  },
  calle: { valor: -4761, tipo: 'estimado', supone: [ 'nada_antes' ] },
  string2: { valor: null, motivo: 'sin_datos', porque: 'sin_lectura' },
  string3: { valor: null, motivo: 'sin_medida', porque: 'falta_inversor' },
  falta: [ 'string:s3' ]
}
```
<!-- / -->

- Paneles y batería se suman en `planta`. Si falta uno, `valor` es nulo y `van` lleva lo que suman los demás: «4 de 5». Lo mismo donde se juntan, como el breaker de la batería o el de salida. `van` no se enseña nunca sin su cuenta, ni sirve para calcular otra cosa.
- Mientras quede un string suelto, de un inversor que no diga nada de esa entrada no se da su total por completo.
- Uno sin strings anotados no se espera, pero si da producción cuenta, y `faltas` pide sus strings.
- Si todos los de un banco dan el mismo voltaje, tanto por ciento y corriente (0,1 V, 0,5 % y 0,1 A), leen la misma batería: se cuenta una vez, con «≈» y `misma_bateria`. Con uno que dé otra corriente, cada uno mide la suya y se suman. Si coinciden y falta alguna de las tres cifras, no se sabe: `bateria_compartida`, que es también lo que dice el cable de cada uno.
- Si uno declara en `pv.potencia` más de lo que suman sus entradas (un 20 % y 150 W), cuenta los paneles de todos: valen sus entradas, y lo que saca es `del_grupo`. De noche lo delata que saque más de lo que le dan sus paneles y su batería. Sin leer todas sus entradas se supone que cuenta solo lo suyo: `solo_sus_paneles`.
- La casa es la calle más lo que saca cada inversor. Si alguno no da su salida, cuenta la de todos, no dice su signo (LuxPower) o tiene una planta eléctrica dando por su puerto, es paneles más batería más planta más calle. Ahí van dentro las pérdidas: `sin_perdidas`.
- La calle es solo la del inversor de la pinza. Lo que digan los demás de ella no se suma ni se usa, tampoco si callan todos los otros. Sin saber de quién es, falta: `falta_pinza_de`.
- Un string sin inversor, o de una línea con `cantidad` mayor que 1, queda suelto: solo con su fusible. `faltas` lo pide, y los de esa misma entrada salen con «≈» y `entrada_sola`. En `conTension` puede dar tensión a cualquiera.
- `Pieza.inversor` de la pinza no se anota: lo pone `conPinzaDe(inst, pinzaDe)`, que también usa la plantilla. Si cambia `pinzaDe`, se vuelve a llamar.
- El generador en el borne de un inversor se dibuja en el primero.
- Con uno solo nada de esto sale, y nulo equivale a ese.

## El bypass

Nadie lee su posición. Con él puesto, la casa y el medidor faltan, y lo de los paneles sigue:

<!-- bypass -->
```ts
const i = con(casa({ bypass: true }), 'bypass', { puesto: true })
const a = ahora(i, lecturasDe(i, { ...LEIDO, 'carga.potencia': null, 'respaldo.potencia': 0 }))
return { casa: a.casa, medidor: a.piezas['medidor'].potencia, string: a.piezas['string:s1'].potencia }
```
```js
{
  casa: { valor: null, motivo: 'sin_medida', porque: 'bypass_puesto' },
  medidor: { valor: null, motivo: 'sin_medida', porque: 'bypass_puesto' },
  string: { valor: 2507, tipo: 'medido' }
}
```
<!-- / -->

Si nadie lo ha dicho pero el inversor da corriente a la casa, se supone que no está puesto y se dice: sin enclavamiento podría tomar de los dos lados. Si no la da o no se sabe, lo de la casa falta. Y si la casa marca casi 0 W con luz en la calle, se pregunta:

<!-- pregunta -->
```ts
const i = casa({ bypass: true })
return preguntas(i, lecturasDe(i, { ...LEIDO, 'carga.potencia': 3, 'respaldo.potencia': 0 }))
```
```js
[ { pieza: 'bypass', texto: '¿Está puesto el bypass?' } ]
```
<!-- / -->

## El medidor

<!-- medidor -->
```ts
const historia = Array.from({ length: 20 }, (_, d) => ({ desde: d * DIA, hasta: (d + 1) * DIA, importada: 10, exportada: 4 }))
const i = con(casa(), 'medidor', { registros: 'dos' })
const debe = debeMarcar(i, [{ ts: 0, kwh: 24180, entregado: 900 }], historia, 20 * DIA)
// Pero cuando alguien va, marca 24 440: 60 kWh se fueron por donde el inversor no ve.
const era = comparar(i, { ts: 0, kwh: 24180, entregado: 900 }, { ts: 20 * DIA, kwh: 24440, entregado: 980 }, historia)
return { marca: debe.marca, entregado: debe.entregado, fuera: era.fuera, alDia: era.fueraAlDia }
```
```js
{
  marca: { valor: 24380, tipo: 'estimado', supone: [ 'cuentan_igual', 'nada_antes' ] },
  entregado: { valor: 980, tipo: 'estimado', supone: [ 'cuentan_igual', 'nada_antes' ] },
  fuera: { valor: 60, tipo: 'calculado' },
  alDia: { valor: 3, tipo: 'calculado' }
}
```
<!-- / -->

`Tramo` es lo que contó el inversor en un rato: un día, una hora. Los ratos sin datos salen en `huecos` y no se rellenan; con menos del 90 % del tiempo no hay cifra. Si algo cuelga antes del inversor, `marca` falta y queda `alMenos`; con dos lecturas anotadas se sabe el ritmo de lo que no ve, y `marca` vuelve como estimada.

## Lo que falta

No hay una lista de importancia: se prueba a anotar cada cosa y se cuenta lo que aparece.

<!-- faltas -->
```ts
faltas(casa({ pinza: null })).slice(0, 4)
```
```js
[
  { donde: 'medidor', datos: [ 'lectura' ], gana: 'Seguir lo que debería marcar', abre: [ 'medidor.marca', 'medidor.comprado' ] },
  {
    donde: 'inversor:inv',
    datos: [ 'pinza' ],
    gana: 'Saber si su consumo es el de toda la casa y si se puede seguir el medidor',
    abre: [
      'calle.potencia',
      'calle.corriente',
      'medidor.potencia',
      'medidor.corriente',
      'principal.potencia',
      'principal.corriente',
      'calle>medidor.potencia',
      'calle>medidor.corriente',
      'medidor>principal.potencia',
      'medidor>principal.corriente'
    ]
  },
  { donde: 'fusible:s1', datos: [ 'amperios' ], gana: 'Ver qué tan cargado va', abre: [ 'fusible:s1.uso', 'fusible:s1.limite.corriente' ] },
  { donde: 'fusible:s2', datos: [ 'amperios' ], gana: 'Ver qué tan cargado va', abre: [ 'fusible:s2.uso', 'fusible:s2.limite.corriente' ] }
]
```
<!-- / -->

## Avisos

Solo con una norma o un manual detrás. Lo que depende de lo leído tiene que durar: 10 minutos para «lleva de más», tres horas para el 80 %. Hay que pasarle los momentos de las últimas tres horas.

<!-- avisos -->
```ts
let i = con(casa(), 'salida', { amperios: 100 })
i = { ...i, cables: i.cables.map((c) => (c.id === 'salida>tablero-casa' ? { ...c, calibre: '8 AWG', material: 'cobre', va: 'tubo' } : c)) }
return avisos(i, [])
```
```js
[
  {
    que: 'breaker_no_protege',
    donde: 'salida',
    valor: 100,
    limite: 50,
    tipo: 'anotado',
    texto: 'Breaker de salida es de 100 A y su cable de 8 AWG pide 50 como mucho',
    fuente: {
      titulo: 'NEC 240.4, (B) y (D)',
      url: 'https://ecmweb.com/national-electrical-code/qa/article/20903615/stumped-by-the-code-code-requirement-for-sizing-the-overcurrent-protection-of-conductors'
    }
  }
]
```
<!-- / -->

## Qué queda vivo

**No dice que algo esté en cero.** Dice a dónde puede llegar una fuente; lo que abre el candado es medir. Ante la duda, con tensión: el bypass y la transferencia solo cuentan si se comprueban ahora (`posiciones`), no por lo que se anotó otro día.

<!-- corte -->
```ts
const i = casa({ bypass: true })
const v = conTension(i, { abiertos: ['principal', 'breaker-bateria', 'seccionador', 'salida'], posiciones: { bypass: false }, esperado: true })
return { carga: v.piezas['carga'], medidor: v.piezas['medidor'], paraElTablero: queAbrir(i, 'tablero-casa') }
```
```js
{
  carga: { tension: false, porque: null, fuentes: [] },
  medidor: { tension: true, porque: 'fuente', fuentes: [ 'calle' ] },
  paraElTablero: { abre: [ 'breaker-bateria', 'seccionador', 'principal' ], siempre: [] }
}
```
<!-- / -->

`fuente`: le llega seguro. `puede`: hay por dónde, aunque no debería. `guarda`: el inversor aún tiene carga dentro. `queAbrir` sin mirar el bypass pide cortarlo todo, porque por él la calle puede llegar al tablero.

## Sin monitoreo

<!-- pasivo -->
```ts
limites(con(casa({ monitoreo: false }), 'salida', { amperios: 100 }))['salida']
```
```js
[ { que: 'corriente', unidad: 'A', valor: 100, de: 'anotado' }, { que: 'potencia', unidad: 'W', valor: 24000, de: 'anotado' } ]
```
<!-- / -->

## Qué guarda el servidor

- **`servicio`**: voltaje, fases, amperios, medición neta y contrato. Todo puede ser nulo.
- **`piezas`** y **`cables`**, con los campos de `src/tipos.ts` y sus identificadores de texto. `anotado` nulo es que la puso la plantilla.
- **Lecturas del medidor**: `ts`, `kwh`, `entregado` si da dos cifras, y la foto. Son un registro: no se corrige una, se añade otra.
- **La energía de la calle por día** (`importada`, `exportada`), que ya se guarda. Un día sin datos va nulo o no va, nunca en cero.
- Nada de lo calculado. Tampoco se copian los equipos ni los strings: se leen de la ficha.
- Las posiciones del dibujo no son de este paquete.

Lo de `circuito` pasa a esto: `calibre`, `tipo` y `conductores` al cable, `proteccionA` a `amperios` de su breaker o fusible.

| `tramo` | Cable | Protección |
|---|---|---|
| `string` | `string:<id>>fusible:<id>` | `fusible:<id>` |
| `bateria` | `breaker-bateria><inversor>` | `breaker-bateria` |
| `calle` | `medidor>principal` | `principal` |
| `salida` | `<inversor>>salida` | `salida` |
| `casa` | `tablero-casa>carga` | — |
| `generador` | `generador>breaker-generador` | `breaker-generador` |
| `datos` | `monitoreo><inversor>` | — |

## Qué tiene que saber quien lo pinte

- **`viva` no sirve para tocar.** Es para el color del cable. Para trabajar está `conTension`.
- Si la lectura es vieja, no la pases: `ahora(inst, {})` da todo ausente con su porqué. El paquete no tiene reloj.
- `alMenos` se dice: «al menos 6,5 A». La cifra sola engaña.
- `estimado` lleva «≈». Al tocar, `supone` con `SUPUESTOS`. Ausente es «—» con `PORQUES`. Un `0` siempre se leyó o se calculó.
- Mientras nadie diga dónde va la pinza, lo de la casa sale con «≈», salvo en los inversores que dan aparte su salida de respaldo. Anotarla lo quita.
- La casa con varios es lo de sus salidas o, si no se lee, la calle más lo que pone cada inversor.
- `mppt` de los strings empieza en 1, como en `pv.1.potencia`.
- `propuestas` son para ofrecer, no para pintar como anotadas.
- Con 1.080 paneles, 60 strings y 20 inversores (215 piezas, 311 cables), en la Legion: `ahora` unos 10 ms, tres horas de `avisos` 8, `conTension` 30, `queAbrir` 35 y `faltas` 45. Con la máquina ocupada, hasta el doble. `faltas` prueba muchas cosas: llámala al abrir, no en cada lectura.

## Lo que no está comprobado

- La resolución dominicana (SIE-056-2016-MEMI) se conoce por fuentes secundarias que dicen que parte del NEC. Aquí se citan los artículos del NEC. Falta leer el texto oficial.
- Con varios inversores en paralelo, los márgenes para saber si uno cuenta lo de todos o si leen la misma batería están puestos a ojo. Falta verlo en una instalación de verdad. Se compara un solo momento: si las lecturas de dos inversores se separan unos segundos, la misma batería puede parecer dos; y dos inversores muy parejos, con una batería cada uno, pueden parecer una.
- Los VA del WeCo XTS cuadran con sus vatios, pero nadie los ha comprobado con una pinza. Tampoco los márgenes para dejar de usarlos. Si un inversor mide de verdad y solo hay resistencias, sus amperios también son vatios entre voltios: sale «al menos» aunque sea lo justo.
- Las tablas son para 30 °C de ambiente. En un techo a pleno sol el cable aguanta menos, y eso no se avisa.
- Un breaker en medio de un cable se toma por lo que es: lo que entra, sale. Si alguien colgó algo de sus bornes sin anotarlo, no se ve. En la fila del medidor sí se cuenta con ello.

## Pruebas

```sh
pnpm test       # contadas a mano, y 600 casas al azar contra su verdad
pnpm muchas     # 5000 casas; con SEMILLA=5001, otras 5000
pnpm romper     # quita las reglas de una en una y mira que alguna prueba lo note
pnpm ejemplos   # reescribe los de aquí
```

`test/mundo.ts` inventa la casa y lo que pasa de verdad por cada cable: cargas que nadie anotó, fases desiguales, motores, el bypass puesto, el generador, apagones, lecturas que faltan. `test/simulador.ts` compara. Lo medido y lo calculado tienen que acertar; lo estimado solo puede fallar si es falso algo de lo que dijo suponer. Si una casa falla, `SEMILLA=1234 CASAS=1 pnpm test` la repite.
