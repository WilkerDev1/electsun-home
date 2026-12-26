# @electsun/api

Servidor de la demo: API bajo `/api`, broker MQTT en 127.0.0.1, ingesta, salud, vivo por SSE y la web exportada, todo por un puerto.

```sh
pnpm base        # PostgreSQL 18 (compose.yaml); crea BD_CLAVE en .env. `pnpm base parar` lo detiene
pnpm sembrar     # datos ficticios; borra y vuelve a crear (apaga antes la API si usas PGlite)
pnpm api         # http://API_HOST:API_PUERTO
pnpm --filter @electsun/api test      # PGlite en memoria
pnpm --filter @electsun/api test:pg   # la misma suite contra un PostgreSQL desechable
```

Sin `BD_CLAVE` ni `DATABASE_URL` usa PGlite en `DATOS_DIR/bd`. Las variables están en `.env.example`.

## Cuentas de demostración

`cliente@demo.electsun.test`, `tecnico@demo.electsun.test`, `admin@demo.electsun.test`. La clave es `CLAVE_DEMO` o, si está vacía, la que imprime la siembra. Con `MODO_DEMO=1`: `POST /api/sesion/demo {"rol":"cliente"}`.

La sesión vale como `Authorization: Bearer …` o por la cookie `sesion` (SSE y fotos en el navegador).

## Fuera de la tabla `RUTAS`

- `GET /api/sistemas/:id/vivo` — SSE, eventos `lectura`, `alerta`, `monitoreo`.
- `GET /api/fotos/:id` — JPEG, con sesión.
- `POST /api/links/alta` `{linkId, clave, codigo}` con `x-clave-alta: CLAVE_ALTA`. El Link entra después al broker con usuario `linkId` y su `clave`; se vincula con `POST /api/sistemas/:id/vinculo`.

## Respuestas de una visita

- Clave `campo` o `campo#idDelStringOBateria`; la nota que exige una respuesta mala va en `campo:nota`.
- `si_no`: `true`/`false` (o `"si"`/`"no"`). `opcion`: el `valor`. Lectura no tomada: `{"noMedido":"motivo"}`. `null` borra.
- Foto: `multipart` con `archivo`, `tipo`, `rotulo` y `campo` (la clave del campo, o `hallazgo:<id>`).

## Dónde está cada cosa

`src/dominio` cálculos puros (balance, salud, visita, compatibilidad) · `src/consultas` lo que comparten las rutas (un solo cálculo de «hoy», frase, salud) · `src/rutas` · `src/datos` siembra, importador de `apps/emulador historico` y generador de pruebas · `migraciones` (`pnpm --filter @electsun/api migraciones` tras tocar `src/bd/esquema.ts`).

Irradiancia de la producción esperada: NASA POWER, CC BY 4.0 (`src/dominio/produccion.ts`).
