# Licencias y avisos de dependencias

Revisado el 26 de diciembre de 2026 sobre `pnpm-lock.yaml`. Se repite con `pnpm audit` y `pnpm licenses list` antes de cada entrega.

## Licencias que no son permisivas

| Paquete | Licencia | Dónde | Qué implica |
| --- | --- | --- | --- |
| `@img/sharp-libvips-*` 1.3.5 (binario de `sharp`) | LGPL-3.0-or-later | Solo el servidor (`apps/api`), para limpiar las fotos | Se usa como biblioteca aparte y sin modificar. Alojado por nosotros no obliga a nada. Si algún día se entrega el servidor a un tercero, hay que incluir el aviso y dejar que cambie esa biblioteca |

No hay dependencias que sean solo GPL o AGPL.

## Avisos de seguridad abiertos

| Paquete | Gravedad | Por dónde entra | Alcance aquí |
| --- | --- | --- | --- |
| `domutils` 3.2.2, `css-what` | 2 altos y varios medios (consumo de CPU con documentos muy anidados) | `react-native-svg` → `css-select` | Solo se ejecuta al leer SVG con hojas de estilo desde texto (`SvgCss`). La app no lo usa: dibuja sus trazos. Se quita cuando `react-native-svg` actualice |
| `esbuild` antiguo | Medio | `drizzle-kit` | Herramienta de desarrollo: genera migraciones. No va en el producto |
| `minimatch` | Medio | `@expo/fingerprint` | Herramienta de compilación. No va en el producto |

No se fuerzan versiones mayores por debajo de quien las pide: romperlas sería peor que el aviso. Revisar si alguna pasa a usarse con datos de fuera.
