# El mapa con calles

La silueta del país va dentro de la app. Las calles son un solo archivo, `rd-AAAAMMDD.pmtiles` (unos 60 MB, zoom 0 a 15), que sirve nuestra API por trozos. Ni el teléfono ni el navegador piden nada a otro sitio: así nadie de fuera sabe qué casa se está mirando.

Sin el archivo, o sin señal, el mapa grande se queda en la silueta con los mismos gestos.

## Dónde se pone

En la carpeta de `MAPA_DIR` (`.env`), en el servidor principal y en el de relevo. No va a git. La API ofrece el de fecha más nueva (`/mapa/actual.json`), sin reiniciar nada.

## Cómo se renueva

Una o dos veces al año, o si falta una calle que ya está en OpenStreetMap. Con [`pmtiles`](https://github.com/protomaps/go-pmtiles/releases) (BSD-3), que baja solo la caja pedida y no el planeta:

```sh
F=20261227   # una fecha de https://maps.protomaps.com/builds
pmtiles extract https://build.protomaps.com/$F.pmtiles rd-$F.pmtiles --bbox=-72.1,17.4,-68.2,20.05
pmtiles verify rd-$F.pmtiles
```

1. Cópialo a `MAPA_DIR` con otro nombre y renómbralo al final: `cp rd-$F.pmtiles "$MAPA_DIR/sube.tmp" && mv "$MAPA_DIR/sube.tmp" "$MAPA_DIR/rd-$F.pmtiles"`. A medio copiar no se ofrece.
2. Abre el mapa grande y acércate a una calle conocida.
3. Deja el anterior unos días, por quien lo tenga abierto, y bórralo.

**Un archivo ya publicado no se cambia: lleva otra fecha.** Los navegadores lo guardan un año.

Los nombres de las capas son los del esquema 4 de Protomaps. Si un archivo nuevo trae el 5, hay que repasar `apps/web/src/graficas/calles/estilo.ts` antes de ponerlo.

## Qué hay en el código

| Dónde | Qué |
| --- | --- |
| `apps/api/src/mapa.ts` | Sirve el archivo: trozos (206, 416), `ETag`, guardado de un año y permiso solo para la app de Android |
| `apps/web/src/graficas/Mapa.tsx`, `mando.ts`, `dedos.ts` | La silueta y sus gestos. Los gestos se bajan aparte |
| `apps/web/src/graficas/grupos.ts`, `andar.ts` | Cuentas sin pantalla: qué va junto, quién manda en el grupo, a dónde acercarse |
| `apps/web/src/graficas/calles/` | MapLibre y nuestro estilo. Se baja solo al abrir el mapa grande, y no se guarda para usar sin señal |
| `apps/web/src/graficas/ruta.ts`, `rutaDelDia.ts` | La ruta del técnico, solo en el mapa grande: línea, números y «Tu ruta de hoy». Pieza aparte: sin la propiedad `ruta`, ni la silueta ni las calles la pintan. La oficina no la lleva |
| `apps/web/src/pantallas/MapaGrande.tsx` | La pantalla: filtro, tarjeta, los del mismo sitio y el crédito |

El crédito «© OpenStreetMap» tiene que seguir visible y enlazado: lo pide su licencia.
