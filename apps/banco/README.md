# La app de los Electsun Link

Emparejar, depurar y probar los Link, emulados o reales. Hoy funcionan los emulados y el Link de Linux de este mismo ordenador; el resto está en [docs/banco-link.md](../../docs/banco-link.md).

```
pnpm banco                                # la app, con su ventana
pnpm --filter @electsun/banco navegador   # lo mismo en el navegador, sin Rust
pnpm --filter @electsun/banco test
```

Hace falta Node, `socat`, Rust y WebKitGTK 4.1. La primera vez compila la app y las pantallas. En la Legion, dentro de `systemd-run --user --scope -p MemoryMax=3000M` y con `CARGO_BUILD_JOBS=4`.

## Cómo está hecha

- `src-tauri`: la ventana. Arranca el servidor, espera a que diga su puerto y va a él. Al cerrarla, para todo. No da ninguna orden a la página y no deja salir de ella.
- `src`: el servidor. Lleva dentro el emulador, y en un proceso aparte los Link de verdad que leen cada planta emulada. `camino.ts` es la interfaz de un Link venga de donde venga; `pruebas.ts`, las comprobaciones de «Pruebas»; `protocolos.ts`, la biblioteca.
- Las pantallas son `apps/consola/links.html` y `apps/consola/src/links`. No cargan la casa.

Un Link de este ordenador se añade por el puerto de su `--ventana`. Solo se mira, y solo en `127.0.0.1`.

| Variable | Para qué | Sin ella |
| --- | --- | --- |
| `BANCO_DATOS` | Puertos virtuales y Links añadidos | `~/.local/share/net.electsun.banco` |
| `BANCO_PUERTO` | Dónde sirve | Uno libre |
| `BANCO_VENTANAS` | Primer puerto de las ventanas de los emulados | Libres |
| `ELECTSUN_NODE`, `ELECTSUN_RAIZ` | Qué Node y qué copia del repo usa la app | El del sistema y la copia donde se compiló |

Los cambios de versión que enseña cada protocolo salen de `packages/profiles/historia.json`. Al subir la versión de un perfil: `node packages/profiles/historia.ts`. Una fuente nueva se anota, con su licencia, en `packages/profiles/fuentes.json`.

Capturas: `node apps/banco/herramientas/capturas.mjs http://127.0.0.1:PUERTO carpeta [filtro]`.
