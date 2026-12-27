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
| `papel` | `cliente`, `tecnico`, `admin` |
| `sistema` | `villa`, `colmado`, `finca` |
| `hora` | `dia`, `atardecer`, `noche` o un número (`8.5`) |
| `estado` | `normal`, `sinluz`, `falla`, `sindatos` |
| `ver=sistema&de=s4` | La ficha de un sistema, con `papel=tecnico` o `admin` |
| `ver=…` con `papel=cliente` | `energia` (`de=` `dia`, `semana`, `mes`, `anio`; `eq=` cuántos periodos atrás), `calle` (`de=` `semana`, `mes`, `anio`) y `clima` |
| `ver=…` con `papel=admin` | `clientes`, `cliente`, `agenda`, `tecnicos`, `solicitudes`, `cotizaciones`, `cobros`, `contratos`, `rendimiento`; `de=` abre uno concreto |
| `ver=alta` con `papel=tecnico` o `admin` | Crear un sistema. `de=k31` empieza el de ese cliente (`k30` ya trae los equipos cotizados), `de=n…` sigue uno empezado y `de=s35&eq=conectar` le pone el Link a uno que ya existía |
| `ver=agenda` con `papel=tecnico` | Los días del técnico |
| `ver=visita&de=v3` con `papel=tecnico` | La visita. `en=` la pone en `llegada`, `medias`, `cortado`, `firma` o `enviada`; `puesto=` abre un equipo (`paneles`, `strings`, `inversor`, `link`, `bateria`, `tablero`, `medidor`, `corte`, `cierre`); `senal=no`, sin señal |
| `caso=…` | Lo que la demo de siempre no enseña, uno a la vez (también en los mandos): `inversor` parado (con `estado=falla` en el cliente), `sinlink` (Casa Piantini, `s35`), `nocuadra` (al conectar un sistema nuevo, el inversor dice otra cosa), `suelto` (Villa Naco, `s0` y el cliente: hay luz y el inversor se soltó de ella), `sinvisitas`, `lejos`, `corta`, `poco` (oficina de dos), `noentro`, `sinespacio`, `sinabrir`, `sinlector` y `sinrevisar`. Del cliente: `nuevo` (un día de datos), `huecos` (ratos sin leer), `sinbateria`, `sintarifa`, `sinpapeles`, `debe` (dos facturas por pagar) y `respaldo` (la batería solo entra cuando se va la luz); sin calle es `sistema=finca`, y sin conexión, `senal=no`. `grandes` suma seis sistemas al técnico: `s96` (96 paneles), `s216` (2 inversores, un string caído), `s203` (nadie anotó a qué inversor llega cada string), `s630` (630 paneles, 35 strings, 5 inversores, uno sin leer y un string flojo), `s1080` (12 inversores) y `s1800` (20) |
| `todo=1`, `pleno=1` | En la ficha del móvil: diagrama a pantalla completa y «Pleno sol» |
| `editar=1` | El diagrama nace en modo edición (en el móvil, con `todo=1`) |
| `oficina=vacia` | La oficina sin un papel: ni visitas, ni cotizaciones, ni facturas, ni contratos |
| `demo=0` | Esconde el mando |
| `quieto=1` | Movimiento reducido |
| `fijo=1` | Para la variación del dato en vivo |

Sistemas que enseñan cada caso (`de=`): `s0` híbrido, `s1` sin luz, `s2` aislado, `s3` sin datos, `s4` de red con un string caído, `s10` batería caliente, `s29` recién instalado, `s30` produce menos.

Clientes (`ver=cliente&de=`): `k25` un sistema, `k0` tres, `k12` cinco y dos monedas, `k30` solo cotizado, `k31` sin nada todavía.

`v3` es un mantenimiento, `j01` una avería (Nave Haina). Lo anotado se guarda en el navegador; «Borrar lo anotado», en el mando, lo limpia. Para ver el corte: `v3` es Luxpower (5 minutos), `v31` WeCo (15 y su app primero), `j01` un modelo sin manual y `v26` uno aislado con generador. La espera es de verdad; «Adelantar la espera», en el mando, la salta.

El tablero, el orden del móvil y las secciones fijadas se guardan en el navegador. «Original» los devuelve a como vienen.

## Comprobar

```sh
npm run tipos
npm run pruebas            # cuentas de energía, orden de seguridad, rejilla del tablero, orden del móvil, agenda, el día del técnico y la visita
node herramientas/fotos.mjs <carpeta> nombre:1440:900:papel=tecnico&hora=noche
node herramientas/revisa.mjs 390:844: 1440:900:papel=tecnico   # contraste, blancos táctiles, desbordes, frases
node herramientas/prueba.mjs <carpeta> buscar tabla cursor tab movil tecnico fluidez
node herramientas/ficha.mjs <carpeta> lista mapa diagrama analisis resto movil   # la ficha de un sistema, de principio a fin
node herramientas/cajas.mjs 360,390,412,1024,1200,1440,1920 [s0,s5]               # que en el dibujo nada tape nada, que cada cable llegue a su equipo y que el lienzo se llene: todos los sistemas y lentes
node herramientas/edicion.mjs <carpeta> 390                                       # el modo edición con dedos de verdad; con 1440, con ratón
node herramientas/gestos.mjs <carpeta> hojas|zoom|grande|raton|plano 360           # toques y pellizco de verdad: hojas, gráficas y diagrama en el teléfono (DE=s0,s1 para plano)
node herramientas/partes.mjs [carpeta]                                            # sistemas grandes: del techo al string y de vuelta, y cuántos elementos dibuja cada uno
node herramientas/atras.mjs 390                                                   # el Atrás de Android: cierra lo de encima, no la pantalla
node herramientas/errores.mjs "390:844:papel=cliente&caso=inversor" …              # consola, desborde y pantallas que salen en blanco
node herramientas/panel.mjs <carpeta> cliente tecnico admin                        # «Personalizar» con ratón y teclado (ANCHO, ALTO, HORA, QUIETO)
node herramientas/tallas.mjs <carpeta> admin:0 admin:1:1120:20.5                   # todas las tarjetas en una talla: qué se corta
node herramientas/orden.mjs <carpeta> cliente tecnico admin ficha                  # ordenar y esconder en el móvil, fijar en la ficha
node herramientas/oficina.mjs <carpeta> arrastrar teclado papeles dinero movil     # agenda, cobros, contratos, cotizaciones y solicitudes
node herramientas/clientes.mjs <carpeta> lista fichas hacer tableta movil vacia    # clientes, la oficina en tableta y sin papeles: que nada se corte
node herramientas/visita.mjs <carpeta> tableta parada telefono estrecho correctiva   # de «Salgo» a «Enviada» con toques, recargando a mitad
node herramientas/visita.mjs <carpeta> candado corte                                # que sin el cero de su sitio no se toca nada; la maniobra de cada marca
node herramientas/visita.mjs <carpeta> cajas1 cajas2                                # que lo del corte no tape nada en el diagrama, en seis tamaños
node herramientas/visita.mjs <carpeta> marca lapiz                                  # la marca en su punto de la foto; presión, botón y palma con el lápiz
node herramientas/visita.mjs <carpeta> problema cambio zurdo teclas adelanta         # lo que se tuerce
node herramientas/alta.mjs [carpeta]                                              # crear un sistema entero: cliente, plantilla, equipos, cita, cables, Link; y corregir uno que ya funciona. MEDIDAS=390x844 TEMA=noche
node herramientas/papeles.mjs [carpeta]                                           # Ahorro y papeles usados a 390 y 1440: anotar el precio y el costo, aceptar una cotización, mover su visita, pagar, abrir un documento
node herramientas/secciones.mjs <carpeta> 390                                     # Energía, La calle y Clima usadas: tocar, entrar al día, volver; con 1440, con ratón
node herramientas/costo.mjs "8140:1440:900:papel=tecnico&ver=sistema&de=s4"        # gasto en reposo
```

Con `PUERTO=…` se dirigen a otro servidor. Antes de entregar, pásalas también sobre lo construido: `npm run build` y `dist/` servido como archivos fijos, con `packages/escenas/salida` al lado como `escenas/`.

Usan el Playwright de `apps/web`. En la Legion van con tope: `systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 …`.

## Dónde está cada cosa

| Carpeta | Qué hay |
|---|---|
| `src/datos` | Simulador solar, tres sistemas de cliente, flota de 36, provincias. `plantas.ts` son los sistemas grandes y las cuentas por inversor. `clientes.ts` arma la lista y la ficha de cada cliente en un solo objeto. `inicio.ts` arma el inicio de escritorio según lo que hay en la casa. `negocio.ts` es la oficina: visitas, solicitudes, cotizaciones, facturas y contratos. `jornada.ts` calcula el día y `dicho.ts` lo que se le dijo al cliente, con las reglas de `packages/agenda`. `visita.ts` son los pasos y lo que falta. **`corte.ts` es el único sitio con las reglas del corte**: sitios, orden, espera por modelo y qué se da por cero; cambiar una es cambiar un dato. `cliente.ts` ya tiene las cuentas de las pantallas del cliente; Ahorro y los papeles aún no existen |
| `src/escena` | Cielo, casa viva y luces por hora |
| `src/graficas` | Día, pistas, balance, mapa, enjambre y el resto. `muchos.ts` resume muchas líneas y `filas.ts` las filas del mapa de calor |
| `src/pantallas` | Los tres inicios, en móvil y escritorio |
| `src/pantallas/visita` | La visita y los días del técnico. `datos.ts` arma el objeto que reciben las pantallas; `almacen.ts` guarda lo anotado y la cola |
| `src/pantallas/cliente` | Energía, La calle y Clima. Reciben un objeto de `datos/secciones.ts`, que dice de qué ruta sale cada campo |
| `src/pantallas/alta` | Crear un sistema. `Taller.tsx` arma un solo objeto (`DatosTaller`) y lo reciben las vistas; las cuentas están en `datos/alta.ts` y el catálogo entra por `datos/catalogo.ts` |
| `src/pantallas/informe` | El informe que lee el cliente |
| `src/pantallas/admin` | Lo del administrador: clientes, agenda, técnicos, solicitudes, cotizaciones, cobros, contratos y rendimiento |
| `src/panel` | «Personalizar», ordenar el inicio en el móvil y fijar secciones. `rejilla.ts` son solo cuentas y vale tal cual en nativo |
| `src/pantallas/sistema` | La ficha de un sistema: diagnóstico, equipos, análisis, historial, servicio y monitoreo. `Partes.tsx` entra por inversor y string; `Lado.tsx` es la tercera columna de las pantallas anchas |
| `src/instalacion` | El dibujo de lo que hay instalado, su modo edición y la ficha de cada pieza y cable. `planta.ts` decide el escalón y separa cada inversor. Ver `sistema.md` |
| `src/diagrama` | Las cuentas del circuito, el lienzo que se arrastra y acerca, y el dibujo anterior, que solo queda en el mapa de la visita. `coloca.ts` busca sitio a sus marcas |
| `src/lapiz.ts` | El lápiz, la palma, los trazos y el encuadre de las fotos marcadas |
| `pruebas` | Las de `npm run pruebas` |
| `src/ui` | Piezas comunes, navegación, buscador y armazón de escritorio |
| `fuentes` | Cortes de Google Sans Flex con su licencia OFL |
