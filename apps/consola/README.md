# Consola del emulador

La sala de máquinas de las plantas emuladas: arriba la casa y su cielo, debajo la energía corriendo entre paneles, inversor, batería, calle y aparatos, y aparte el cable con cada trama. La planta «Real» enseña lo mismo de un inversor de verdad, sin ningún mando; si el Link lo está leyendo, la consola abre en ella. Las demás llevan escrito que son simuladas. La sirve el propio emulador; cómo se abre está en `apps/emulador/README.md`.

- La casa, su cielo, las cuentas del sol y las cifras están en `src/casa` (se importan con `@/`); el reloj que leen y el movimiento, en `src/base`. `src/reloj.tsx` pone ahí la hora de la planta. Al montar, `vite.config.ts` cambia los contratos por sus tablas, sin Zod. Los edificios salen de `packages/escenas/salida`; al llegar uno nuevo, `node herramientas/escenas.mjs`.
- Los colores, formas y muelles salen de `docs/rediseno/tokens.ts`; las fotos de los equipos, de `packages/escenas/salida/equipos`, según su manifiesto. Si falta una foto, sale la genérica o un dibujo.
- `src/planta` son los mandos, el selector y las fichas; `src/equipos`, cada equipo con su luz, su pantalla y su carga; `src/real`, la planta «Real».
- La luz de cada equipo sale de una sola tabla (`src/equipos/estado.ts`), y siempre va con una forma: triángulo si es un aviso, círculo tachado si es una falla. `BateriaPorDentro.tsx` pinta la batería, la real y la simulada; lo que no se sabe no sale, y lo que sale de una cuenta lleva «≈».
- Cuánto dura la batería se cuenta hasta su reserva: la de la planta en las simuladas y `LINK_REAL_BATERIA_RESERVA` en la real. Sin ese dato no se dice. La frase de arriba usa la misma cuenta.
- `src/ui/Hoja.tsx` es la hoja del teléfono: a media altura, entera o cerrada, con el dedo desde cualquier parte y con el botón Atrás (`atras.ts`). `src/real/useZoom.ts` acerca la curva del día. Los gestos y las cuentas son los del diseño (`docs/rediseno/prototipo`), sin su librería de movimiento; si cambian allí, se cambian aquí.
- `src/sala`: `corrientes.ts` reparte lo que mide el modelo, `plano.ts` dice dónde va cada pieza, `rios.ts` traza los cauces y `agua.ts` los dibuja en WebGL. Dentro de un instante, el grosor es proporcional a la potencia.
- `src/bus`: lee las tramas que pasaron por el puerto con el descifrador del Link (`packages/modbus`) y el perfil del inversor. Lo que ningún equipo real ha confirmado lleva un subrayado de puntos.
- `links.html` y `src/links` son otra entrada: las pantallas de la app de los Link (`apps/banco`), que es quien contesta a `/links` y `/protocolos`. Usan `src/bus`, no la casa ni el agua.
- Las rutas son relativas y no hace falta una página segura: se usa también desde el teléfono con `scripts/consola-tailscale.ts`.
- En pausa, oculta o con movimiento reducido no corre ninguna animación.

```
pnpm --filter @electsun/consola test
pnpm --filter @electsun/consola recorrido             # todo; por partes: mandos [raton|dedo|teclado], estado [planta], xts, real, link, peso o gasto
pnpm --filter @electsun/consola capturas [filtro] [salida]
```

Las herramientas arrancan su propio emulador en el 8191 (`PRUEBA_PUERTO`) y no tocan los datos de `pnpm demo`. `ventana.mjs` finge la ventana del Link para ver cada momento de la planta «Real» sin inversor; `enlace.mjs` conecta el Link de verdad a una planta emulada.
