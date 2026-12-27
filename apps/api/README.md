# @electsun/api

Servidor de la demo: API bajo `/api`, broker MQTT en 127.0.0.1, ingesta, salud, vivo por SSE y la web (`apps/web`) construida, todo por un puerto.

## La demo entera

```sh
pnpm demo        # base, API con la web, emulador y un Link por casa ya vinculado; Ctrl-C lo apaga todo
```

`--pglite` (sin Docker), `--sembrar` (rehace las casas de ejemplo), `--sin-web`, `--comprobar` (arranca, comprueba y termina), `--ver` (salida de cada proceso). Sus datos van en `datos-locales/demo` (`DEMO_DIR`), con los registros en `registros/`. Necesita `socat`.

## Por partes

```sh
pnpm base        # PostgreSQL 18 (compose.yaml); crea BD_CLAVE en .env. `pnpm base parar` lo detiene
pnpm sembrar     # tres casas ficticias; solo borra y rehace lo que creó la siembra (con PGlite, apaga antes la API)
pnpm api         # http://API_HOST:API_PUERTO
pnpm --filter @electsun/api test      # PGlite en memoria
pnpm --filter @electsun/api test:pg   # la misma suite contra un PostgreSQL desechable
```

Sin `BD_CLAVE` ni `DATABASE_URL` usa PGlite en `DATOS_DIR/bd`. Las variables están en `.env.example`; además, `BATERIA_BAJA_PORCIENTO` (20) y `BATERIA_MINIMO_PORCIENTO` (10) deciden cuándo avisar de la batería sin luz de la calle.

## Que siga en marcha

La API aguanta que la base se reinicie y se recupera sola. Para que un proceso caído vuelva, hay unidades de usuario de ejemplo en `scripts/systemd` (API, emulador y el Link de la casa híbrida emulada), sin instalar. Suponen el repo en `~/Proyectos/electsun-home`:

```sh
cp scripts/systemd/*.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now electsun-api electsun-emulador electsun-link-emulado
```

El Link necesita `CLAVE_ALTA` en `.env` y, la primera vez, vincularlo desde la app: su código sale en `journalctl --user -u electsun-link-emulado`.

## Cuentas de demostración

`cliente@demo.electsun.test`, `tecnico@demo.electsun.test`, `admin@demo.electsun.test`. La clave es `CLAVE_DEMO` o, si está vacía, la que imprime la siembra. Con `MODO_DEMO=1`: `POST /api/sesion/demo {"rol":"cliente"}`.

La sesión vale como `Authorization: Bearer …` o por la cookie `sesion` (SSE y fotos en el navegador).

Al técnico no le llega ningún importe (`tarifaKwh` y `ahorroEstimado` van nulos); `test/dinero.test.ts` recorre todas sus rutas.

## Fuera de la tabla `RUTAS`

- `GET /api/sistemas/:id/vivo` — SSE, eventos `lectura`, `situacion`, `alerta`, `monitoreo`; un latido cada 15 s, y se cierra si la sesión o el acceso dejan de valer.
- `GET /api/fotos/:id` — JPEG, con sesión y acceso a esa visita.
- `POST /api/links/alta` `{linkId, clave, codigo}` con `x-clave-alta: CLAVE_ALTA`. Un Link ya registrado solo cambia sus datos con su misma `clave` (o además con la sesión de un administrador). El Link entra después al broker con `linkId` como usuario y como identificador de cliente, y su `clave`; se vincula con `POST /api/sistemas/:id/vinculo`.

## Respuestas de una visita

- Las reglas y la plantilla viven en `@electsun/contratos/visita`: la app pide lo mismo sin internet.
- Al empezar, los campos con `metrica` se rellenan con la lectura del inversor. Por string, solo si está produciendo; y la corriente, solo si ese MPPT tiene un único string.
- `propuesta` es lo que se publica si el administrador no lo cambia: `resumen_cliente` y la salud calculada.
- Clave `campo` o `campo#idDelStringOBateria`; la nota que exige una respuesta mala va en `campo:nota`.
- `si_no`: `true`/`false` (o `"si"`/`"no"`). `opcion`: el `valor`. Lectura no tomada: `{"noMedido":"motivo"}`. `null` borra.
- Foto: `multipart` con `archivo`, `tipo`, `rotulo` y `campo` (la clave del campo, o `hallazgo:<id>`).

## Dónde está cada cosa

`src/dominio` cálculos puros; `situacion.ts` es lo único que decide qué pasa (calle, casa, fuentes, batería, tono y frase, en `frase` para el dueño y `fraseCampo` para el técnico) y lo usan el resumen, el vivo, la historia, las alertas, la salud, WhatsApp y las visitas · `src/consultas` lo que comparten las rutas · `src/rutas` · `src/datos` siembra, importador de `apps/emulador historico` y generador de pruebas · `migraciones` (`pnpm --filter @electsun/api migraciones` tras tocar `src/bd/esquema.ts`).

Irradiancia de la producción esperada: NASA POWER, CC BY 4.0 (`src/dominio/produccion.ts`).
