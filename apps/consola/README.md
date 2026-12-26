# Consola del emulador

La sala de máquinas de las plantas emuladas: arriba la casa y su cielo, debajo la energía corriendo entre paneles, inversor, batería, calle y aparatos, y al fondo el cable con cada trama Modbus. La sirve el propio emulador; cómo se abre está en `apps/emulador/README.md`.

- El cielo, la casa 3D, el tema, los iconos y las piezas son los de `apps/app/src`, importados con `@/`. Aquí no hay copias. `src/reloj.tsx` pone la hora de la planta donde la app tiene su reloj.
- `src/sala`: `corrientes.ts` reparte lo que mide el modelo, `plano.ts` dice dónde va cada pieza, `rios.ts` traza los cauces y `agua.ts` los dibuja en WebGL. Dentro de un instante, el grosor es proporcional a la potencia.
- `src/bus`: lee las tramas que pasaron por el puerto con el descifrador del Link (`packages/modbus`) y el perfil del inversor.
- En pausa, oculta o con movimiento reducido no corre ninguna animación.

```
pnpm --filter @electsun/consola test
pnpm --filter @electsun/consola recorrido             # un solo estado en cada tamaño, mandos y gasto; por partes: estado, mandos o gasto
pnpm --filter @electsun/consola capturas [filtro] [salida]
```

Las herramientas arrancan su propio emulador en el 8191 (`PRUEBA_PUERTO`) y no tocan los datos de `pnpm demo`.
