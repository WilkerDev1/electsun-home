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
| `apps/web/src/pantallas/capasMapa.ts`, `CapasMapa.tsx` | Las capas, como lista de datos: cuáles hay para cada papel, qué pintan y cuántas llevan; y su botón y su lista, que es la leyenda |
| `apps/web/src/datos/capas.ts` | De dónde salen: `/flota`, y la agenda de cada papel (`/agenda/mia` o `/agenda`). Sin consultas propias |
| `apps/web/src/graficas/encima.ts`, `etiquetas.tsx`, `ruta.ts`, `rutaDelDia.ts` | Rutas y marcas puestas sobre los puntos, igual en la silueta que en las calles. Sin la propiedad `encima`, el mapa es el de siempre |
| `apps/web/src/graficas/calles/pais.ts` | La frontera: fuera del país no se rotulan lugares |
| `apps/web/src/pantallas/MapaGrande.tsx` | La pantalla: filtro, tarjeta, los del mismo sitio y el crédito |

## Capas

Sistemas, Rutas, Visitas y Sin red eléctrica, cada una con su interruptor. Lo elegido se guarda por aparato y por cuenta. El filtro (Todos, Con avisos, Bien) es otra cosa: decide qué sistemas se ven, y con ellos lo que llevan encima.

- **Rutas**: el técnico, solo la suya. La oficina, una por técnico, con sus iniciales, y elige de quién.
- **Visitas**: de hoy y los próximos 7 días, con el día del mes; las que esperan fecha, con «?» y el borde a trazos.
- **Sin red eléctrica**: solo sistemas en línea que lo están midiendo. Sin conexión o deducido no cuenta, y con datos de hace más de 15 minutos sale «—».

Para añadir otra que sea de rutas o de marcas: su dato en `datos/capas.ts` (y su gemelo ficticio) y su entrada en `capasMapa.ts`. El mapa no se toca. Para verla: `herramientas/recorrido-mapa.mjs … capas`, que admite `PAPEL=Administración`, `CUANTOS=300` y `SILUETA=1`.

El crédito «© OpenStreetMap» tiene que seguir visible y enlazado: lo pide su licencia.
