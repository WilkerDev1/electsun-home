# API 22: lo que faltaba de la agenda, y la ubicación desde un enlace

Sin migración. Sin los campos nuevos, todo responde como antes, salvo el sitio en el día (punto 3).

## 1. Reintentos y choques
- `POST /sistemas/:id/visitas` acepta `clienteId` (uuid): es el `id` de la visita. Repetido, devuelve la que ya se creó, aunque su fecha ya haya pasado; si es de otro sistema, 409 `id_usado`.
- `PUT /visitas/:id` acepta `era: { dia, tecnicoId, dicho, confirmada }`, como se veía. Si ya no es así: 409 `cambio`. Manda siempre `era.dia`: con él se reconoce el reintento de un cambio de día ya hecho, que contesta 200.

## 2. Por agendar
`/flota` trae `porAgendar` (solo al administrador): el mismo número que la lista de `/agenda`. El menú de la app debe usar este.

## 3. La hora de un hueco
La agenda no guarda horas: guarda el día y el sitio en él, y la hora se calcula.
- `GET /sistemas/:id/huecos?minutos=` (oficina y técnico, él solo los suyos) → `[{ tecnico, dia, llega, termina, km }]`, el mejor sitio de cada técnico y día. `llega` y `termina` en minutos desde medianoche. Si la casa ya tiene una visita abierta, son los huecos para moverla. Sustituye a `huecosPara` de la app.
- Al crear o mover con `programada` y técnico, la visita queda donde en la agenda se vería a esa hora. Con `dia` + `llega` de un hueco, sale a esa hora. Con una hora que no está en la cuenta (las 11:00 en un día vacío), sale a la que toca (≈ 8:00).
- Si al cliente se le promete una hora, eso es `dicho` (`PUT /agenda/visitas/:visita`).

## 4. Ubicación desde un enlace
`POST /ubicacion/enlace { enlace }` (oficina y técnico) → `{ lat, lon }`. `enlace` puede traer el texto de WhatsApp alrededor.
- 400 `enlace_no_valido`: no es un enlace de Google Maps.
- 422 `sin_ubicacion`: no se pudo; se marca en el mapa.
- 429 `demasiados_intentos`: más de 60 por hora y persona.

Solo sale por https a `maps.app.goo.gl`, `goo.gl/maps`, `google.com` y `google.com.do` (con `maps.` y `www.`), comprobado en cada salto y nunca a una dirección interna; 5 saltos, 6 s, 512 KB. No guarda ni registra el enlace.

**Sin probar:** nada se ha probado contra Google de verdad. Las formas que entiende son las conocidas; si un enlace real da 422, hace falta ver a qué dirección lleva.
