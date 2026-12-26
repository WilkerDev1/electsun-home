# Prototipo del rediseño

Vite, React y TypeScript. Vive fuera del espacio de pnpm y no forma parte del producto. Los datos son ficticios.

```sh
cd docs/rediseno/prototipo
npm install
npm run dev        # http://127.0.0.1:8140
```

Lee las escenas y las fotos de equipos de `packages/escenas/salida`, así que tiene que correr dentro del repo. `herramientas/servir.sh` lo deja en segundo plano con tope de memoria; `herramientas/servir.sh parar` lo cierra.

## Mandos

El botón «Demo» del borde derecho cambia papel, sistema, hora, estado y movimiento. También por la dirección:

| Parámetro | Valores |
|---|---|
| `papel` | `cliente`, `tecnico` |
| `sistema` | `villa`, `colmado`, `finca` |
| `hora` | `dia`, `atardecer`, `noche` o un número (`8.5`) |
| `estado` | `normal`, `sinluz`, `falla`, `sindatos` |
| `demo=0` | Esconde el mando |
| `quieto=1` | Movimiento reducido |
| `fijo=1` | Para la variación del dato en vivo |

## Comprobar

```sh
npm run tipos
node herramientas/fotos.mjs <carpeta> nombre:1440:900:papel=tecnico&hora=noche
node herramientas/revisa.mjs 390:844: 1440:900:papel=tecnico   # contraste, blancos táctiles, desbordes, frases
node herramientas/prueba.mjs <carpeta> buscar tabla cursor tab movil tecnico fluidez
```

Usan el Playwright de `apps/app`. En la Legion van con tope: `systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 …`.

## Dónde está cada cosa

| Carpeta | Qué hay |
|---|---|
| `src/datos` | Simulador solar, tres sistemas de cliente, flota de 36, provincias |
| `src/escena` | Cielo, casa viva y luces por hora |
| `src/graficas` | Día, pistas, balance, mapa, enjambre y el resto |
| `src/pantallas` | Inicios de cliente y técnico, móvil y escritorio |
| `src/ui` | Piezas comunes, navegación, buscador y armazón de escritorio |
| `fuentes` | Cortes de Google Sans Flex con su licencia OFL |
