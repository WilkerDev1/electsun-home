# API 30: los cabos

Sin migración. Sin los campos nuevos, la app de hoy funciona igual.

## Una segunda visita
`POST /sistemas/:id/visitas` acepta `soloSiNoTiene: true`. Si la casa ya tiene una `programada` o `en_curso`: 409 `ya_tiene` con `visita: { id, tipo, dia, tecnico }`. Para tener las dos, se repite sin el campo.

Es al revés que «avisar siempre»: la app publicada no manda el campo y crea segundas visitas a propósito, así que sin él se crea como hasta ahora. Un reintento con el mismo `clienteId` recibe la suya, no un 409.

## Amperios con los VA
`corrientesCalculadas.casa` suma lo que mueven los motores del respaldo cuando hay VA que aún valgan (`√(W² + Q²)`). Sigue siendo `alMenos`: `calle` e `inversor` van con los W.

## Algo cuelga antes de la pinza
Con el medidor anotado `directo: false`:
- `corrientesCalculadas.calle`: nulo.
- Con varios inversores, `red.potencia`, `energia.*.importada|exportada` y la casa que sale de ellos quedan ausentes, con el porqué `cuelga_antes` (nuevo en `FaltaTotal`). El total del día tampoco los dice, ni el ahorro.
- Con un inversor, su lectura no cambia: `red.potencia` es lo que él ve, y la app ya la coloca con el paquete de la instalación.

El día ya sumado no se rehace al anotarlo.
