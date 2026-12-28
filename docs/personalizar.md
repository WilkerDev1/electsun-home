# Personalizar las vistas

Lo que pidió el dueño el 28-dic-2026:

> Debes hacer para todas las vistas, y que se pueda personalizar de forma distinta en cada cliente, el modo personalización de tarjetas que tiene por ejemplo el dashboard, para agregar otras métricas o modificar el orden de aparición. Quiero esa misma posibilidad para la interfaz corrida de los sistemas, que en administración tienen un montón de info y en los clientes les faltan, por ejemplo, el gráfico de barras de histórico en el tiempo y otros tipos de tarjeta de info que pueden ser útiles. Se puede modificar según el tipo de cliente, su sistema y necesidades, y si el cliente quiere agregarlos también; aunque algunas ediciones solo las puede hacer el administrador, info extra, gráficos nuevos y otros parecidos en nivel me parece correcto dárselos.

Hecho: el catálogo, las capas, el servidor, los datos de la web y las pantallas de cada uno (inicio, ficha, Energía y Equipos).

## Capas

Lo que se ve sale de sumar cambios, cada uno encima del anterior:

1. **De fábrica**: según lo que tiene el sistema (batería, red, días leídos) y el aparato (`fabricaVista`). 
2. **Plantilla** de la oficina, por tipo de cliente. Si se corrige, cambia en todos los que la usan.
3. **Este sistema**: lo que la oficina ajusta para un cliente concreto.
4. **Lo mío**: para todos los sistemas (`todos`) y para uno (`mio`). Un cliente con dos casas puede tener dos: para todas vale lo que se le deja ver en alguna, y cada casa enseña solo lo que tiene permitido.

Cada capa guarda **solo lo que cambia** (`Cambios`). Lo que la oficina añade le llega también a quien ya ordenó lo suyo, junto a su vecina de la capa de abajo y con «Nueva», sin desordenarle nada. «Original» quita solo lo propio.

## Quién puede qué

| | Cliente | Técnico | Oficina y administradores |
|---|---|---|---|
| Ordenar, quitar, recoger y añadir en lo suyo | Sí | Sí | Sí |
| Crear gráficas propias eligiendo qué medir | Sí | Sí | Sí |
| Cambiar lo que ve un cliente, y las plantillas | No | No | Sí |
| Fijar una tarjeta para que no se quite | No | No | Sí |
| Ofrecerle a un cliente una tarjeta más técnica | No | No | Sí |

Cada tarjeta es **libre** (el cliente la añade solo), **de oficina** (la ve si se la ofrecen: `analisis`, `strings`, `vatios`, `llegada`) o **interna** (nunca le llega). La disposición nunca da acceso a un dato: quién ve qué lo sigue decidiendo la API en cada consulta, y «de oficina» es solo lo que la API ya le contesta al cliente.

**Siempre se ven**: en la ficha de Electsun, el diagrama y «Qué pasa» (`imprescindible`: ni se quitan, ni se recogen, ni se ocultan). En lo del cliente, la falla grave y el estado del sistema van en el aviso de arriba, que no es una tarjeta: no está en el catálogo y nada puede quitarlo.

## Una tarjeta está puesta, recogida o quitada

**Recogida** es una fila con su título y su dato principal, que se abre ahí mismo. Lo recogido no pide sus datos hasta que se abre. De fábrica, en la ficha va recogido lo que no es de todos los días. En el tablero del inicio de la computadora no se recoge: la recogida desde el teléfono sale ahí entera.

## Teléfono y computadora

El conjunto de tarjetas es el mismo; el orden y la talla son de cada uno. Lo que se añade o se quita vale en los dos. Lo de fábrica sí cambia entre los dos (como ya pasaba), y lo que venía ordenado de antes se queda en su aparato (`en.movil`, `en.ancho`).

## El catálogo (`packages/vistas`)

- **Vistas**: `inicio-cliente`, `energia-cliente`, `equipos-cliente`, `inicio-tecnico`, `inicio-admin`, `sistema-tecnico`, `sistema-admin`.
- Cada tarjeta: `id`, `nombre` (`nombreEn(tarjeta, vista)` da el del cliente, «Tus equipos»), `grupo`, `vistas`, `nivel`, `imprescindible`, `necesita` (lecturas, batería, red, Link), `repetible` y `config`.
- **Nuevas**: `historico`, `records`, `comparar`, `huella`, `cortes`, `picos` (es el «Consumo por hora» de Energía), `autonomia` y `grafica` (repetible, `grafica:<algo>`: de 1 a 3 medidas, periodo `dia|semana|mes|anio`, forma `linea|area|barras`). Las medidas de cada papel son las que la API le contesta en las series (`veMetrica`).
- **La ficha, en tarjetas**: `diagrama`, `diagnostico`, `analisis`, `strings`, `vatios`, `historico`, `equipos`, `historial`, `contrato`, `cliente`, `cotizaciones`, `hallazgos`, `documentos`, `link`, `llegada`, `senal`, `registros`.
- **Funciones que se apagan**: qué tarjeta es de cuál se dice en un solo sitio, `packages/contracts/src/funciones.ts` (`docs/api-cambios-funciones.md`). `compone` recibe las `apagadas`: lo suyo no sale ni en la galería, y vuelve a su sitio al encender. `dinero` junta cotizaciones, cobros y planes: calla lo apagado por dentro y sin ninguna no sale. `papeles`, `pendiente`, `historial` y `actividad` juntan cosas de siempre y solo callan lo suyo.

## `compone`

```ts
compone({ vista, forma: 'movil' | 'ancho', papel, hay, capas: { plantilla, sistema, todos, mio }, disponibles?, apagadas? })
// → { cartas: [{ id, tarjeta, config?, t, recogida, capa, fija, quitable, nueva }], libres: string[] }
```

Puro. Lo que alguien no puede ver se quita desde el principio; lo que hoy no aplica, al final, así que guarda su sitio. Un id que ya no existe se ignora. Para cambiar una capa: `pon`, `quita`, `recoge`, `ordena`, `conoce` (y en la oficina `marca`).

Al ordenar, pasar a `ordena` **todo lo que se ve**, en su orden. Al guardar, pasar por `conoce` los ids en pantalla: sin eso no hay «Nueva».

## API

| Ruta | Quién | Qué |
|---|---|---|
| `GET /yo/vistas/:vista` | todos | Lo mío para todos los sistemas |
| `PUT /yo/vistas/:vista` | todos, las de su papel | `{ cambios, version }` |
| `GET /sistemas/:id/vistas/:vista` | quien ve el sistema | Plantilla, ajuste de la oficina, `todos`, `mio`, `disponibles` y, a la oficina, `delCliente` |
| `PUT /sistemas/:id/vistas/:vista/mia` | todos | Lo mío de ese sistema |
| `PUT /sistemas/:id/vistas/:vista` | oficina | Lo que ve el cliente de ese sistema (solo vistas de cliente) |
| `GET /plantillas-vista` | oficina | Plantillas con sus sistemas y cuáles tienen ajustes propios (tres consultas, sean cuantos sean) |
| `POST /plantillas-vista` | oficina | `{ nombre, vistas }`, hasta 50 |
| `PUT /plantillas-vista/:plantilla` | oficina | `{ nombre?, vistas?, version }` |
| `DELETE /plantillas-vista/:plantilla` | oficina | Dice cuántos sistemas la usaban; vuelven a fábrica y conservan lo suyo |
| `POST /plantillas-vista/asignar` | oficina | `{ plantillaId \| null, sistemas }` |

- **Versiones**: se manda la que se tenía (0 si no había nada). Si no es la última, 409 `version_vieja` con lo que hay en `actual`. Repetir exactamente lo ya guardado no es un error.
- **Al cliente** no se le nombra ninguna interna ni oculta, ni quién las tocó, ni la plantilla. Lo que hoy se le oculta se le guarda para cuando vuelva.
- **Errores**: `tarjeta_no_disponible` (403), `medida_no_vale`, `demasiadas_tarjetas` (40), `demasiadas_graficas` (8), `vista_ajena` (400). Lo que no existe o no cabe en la vista se cae sin error.
- **`delCliente`**: `[{ quien, todos, mio }]`, una por cuenta del cliente que haya cambiado algo. Haber visto una tarjeta no cuenta. Solo lo recibe la oficina.
- Mirando como otro («Ver como») no se guarda nada ni se ve lo personal de nadie. La oficina ajusta desde ahí con su propia voz (abajo, «La oficina»).

Migración `0040_vistas`: `vistas_personales`, `vistas_sistema`, `plantillas_vista` y `plantillas_vista_sistema`. Solo añade. Al publicar hay que correr `pnpm install`: hay un paquete nuevo en el espacio de trabajo.

## La web (`apps/web/src/datos/vistas.ts`)

- `useVista(vista, sistema, alcance?)` → `capas`, `disponibles`, `mio`, `guarda`, `original` (con su deshacer), `cargando`, `rechazo` y, para la oficina, `plantilla`, `ajuste` y `delCliente`.
- Guarda al momento en el aparato y sube después. Cada persona tiene sus copias. Si cambió en otro aparato, se juntan los dos gestos (`funde`).
- La oficina: `guardaAjuste`, `usePlantillas`, `crearPlantilla`, `cambiarPlantilla`, `borrarPlantilla`, `aplicarPlantilla`. Necesitan señal.
- Para enseñar lo que ve una cuenta del cliente: `compone` con papel `cliente` y `capas: { plantilla, sistema, todos: q.todos, mio: q.mio }`, con `q` de `delCliente`. Mientras se prueba un ajuste sin guardar, no pasar `disponibles`.

## Lo que ya estaba ordenado

- **`inicio-<papel>`** (preferencia, computadora): el servidor lo pasa a la forma nueva al leer, mientras sea más reciente que lo guardado con lo nuevo.
- **`bloques-<papel>`** (teléfono) y **`primero-<papel>`** (secciones primero), que solo están en el aparato: suben la primera vez que una pantalla use `useVista`. No se borran.
- **Cómo conviven**: la app 0.5.0 y las anteriores siguen leyendo y guardando en `/yo/preferencias`, y lo que ordenen llega a lo nuevo. Al revés no: lo ordenado con las pantallas nuevas no lo ve una app vieja.
- **Cuándo quitarlo**: cuando las pantallas nuevas estén publicadas y no quede ningún aparato con una versión anterior. Se quitan `conInicio` en `consultas/vistas.ts`, `antes.ts`, `subeInicio` y la ruta `/yo/preferencias` para `inicio-*`.

## Lo de fábrica, y por qué

Manda lo de fábrica: casi nadie personaliza. Una tarjeta que no ayuda a decidir algo no se pone; queda en la galería.

| Quién | Qué ve al abrir | Qué decide con eso |
|---|---|---|
| Cliente, inicio | El día, lo que espera su respuesta (si no hay nada, al final), la batería o de dónde viene la energía, el mes y el pronóstico | Si va bien, si hay algo que contestar, si puede gastar |
| Negocio, inicio | Lo mismo, con «Comparar» en vez del pronóstico | Si este mes va mejor que el otro |
| Cliente, Energía | El periodo, de dónde y adónde, el histórico por barras, a qué hora gasta y una más según el sistema: con red, energía propia; aislado, autonomía; negocio, comparar | Cuándo gastar |
| Cliente, Equipos | Los equipos, la batería si tiene y la salud | Si hay que llamar |
| Oficina, ficha | Diagrama, qué pasa, el cliente, hallazgos, cotizaciones y el histórico; lo demás, recogido | Qué decirle a quien llama |
| Técnico, ficha | Diagrama, qué pasa, análisis, strings, vatios y hallazgos; lo demás, recogido | Qué revisar |
| Recién instalado | La puesta en marcha, el Link y el cliente. Nada de lo que se lee | Qué falta para que lea |

Con menos de una semana de lecturas no salen el mes, el histórico ni comparar. Sin hallazgos abiertos no sale su tarjeta, ni su pestaña.

## Las pantallas (`apps/web/src/panel`)

- **`useEditor`**: lo mismo en todas las vistas; qué sale y qué hace cada gesto. **Todo lo que se guarda pasa por ahí**, y lo que hoy no sale (una función apagada, un sistema sin batería, algo que esa pantalla no pinta) conserva su sitio, su talla y si estaba quitado (`pruebas/panel.test.ts`).
- **`Corrida`**: una página de tarjetas (la ficha, Energía, Equipos y el inicio del teléfono). En la computadora, en filas de doce columnas sin huecos (`enFilas`); en tableta, en dos columnas (`porColumnas`). Lo que está lejos ni pide sus datos ni se pinta (`Perezosa`).
- **`Panel`**: el tablero del inicio de la computadora, como estaba.
- **`Piezas`**: lo que una pantalla sabe pintar. Una tarjeta nueva se añade al catálogo y a `cliente/piezas.tsx` o `sistema/piezasFicha.tsx`. `sin` dice por qué hoy no tiene nada que contar: no sale, pero al personalizar se ve con su motivo.
- **Añadir**: tocar una la enseña entera, con los datos de ahora, y abajo el botón que la pone (`Previa`); el «+» la pone sin más. La gráfica propia se elige ahí mismo: si se cierra sin tocar «Añadir», no queda puesta. Entra donde se está mirando y se marca un momento.
- **Entrar**: mantener pulsada una tarjeta, «Personalizar» al final de la página o en el menú; en la computadora, el botón de arriba. No empieza sobre una gráfica que ya se lee con el dedo, ni con dos dedos, ni si el dedo se mueve.
- **Llevar** (`llevar.ts`): del asa, o manteniéndola pulsada en cualquier parte, con la página corriendo sola junto a los bordes, igual de rápido sea la pantalla de 60 o de 120 Hz. `Esc` la deja donde estaba; otro dedo que roza la pantalla no la suelta. React le pone su sitio (`translate`) y el gesto lo que se separa de él (`transform`): ninguno escribe lo del otro, que es como quedaban huecos. Entre dos sitios no cambia hasta pasarse un poco de la raya.
- **Sin arrastrar**: tocar el asa da subir y bajar; en el teléfono salen en la barra de abajo, para que no se vayan de debajo del dedo. Con teclado, flechas, `Inicio`, `Fin` y `Supr`.
- **Al terminar** se queda delante la tarjeta que se estaba mirando.
- **La ficha se ordena una vez para todos los sistemas**, y lo dice arriba. La chincheta sube esa sección justo debajo del diagrama; se puede deshacer.
- Recorrido con dedos de verdad: `herramientas/recorrido-personalizar.mjs` (`telefono`, `ficha`, `tablero`, `oficina` y `marco`).

## La oficina: «Personalizar para este cliente»

Se entra desde la ficha (tarjeta «Cliente», «Más» o la barra) y desde la franja de «Ver como». Es la pantalla del cliente, con sus datos y su nombre arriba.

- **Borrador** (`panel/ajuste.ts`): nada le llega al cliente hasta «Guardar», que manda las tres vistas tocadas. Si otro de la oficina guardó antes, se juntan los dos cambios y se pide mirarlo. Salir con cambios pregunta.
- **Cada tarjeta** (`OpcionesCarta`): fijar, recoger y ocultar. **La pantalla** (`Opciones`): la plantilla y lo que el cliente puede añadir; ahí se le ofrecen las técnicas.
- **Lo que cambió el cliente** se dice por cuenta y no se toca: «Verla como la tiene» lo pone encima, solo para mirar.
- **Plantillas**: guardar esta pantalla como plantilla y ponerla en varios; corregirla dice antes en cuántos sistemas cambia. Lo ajustado en este sistema pasa a la plantilla y aquí se vacía, para que le llegue lo que se corrija después.
- **Teléfono, desde la computadora**: la misma app en un marco de 390 px, sobre el mismo borrador. Por eso la web se deja enmarcar por sí misma (`frame-ancestors 'self'`, `x-frame-options: SAMEORIGIN`), y por nadie más. En la app de Android no sale el marco.
- **La voz propia** (`fuentes/real/voz.ts`): mirando como cliente todo va con `ver-como` y nada se escribe. Las únicas excepciones son las rutas de `DE_OFICINA` (`fuentes/real/api.ts`), que van sin esa cabecera; la API vuelve a comprobar que sea la oficina. Un técnico que mira como cliente no tiene el botón, y si lo pidiera recibe 403.

## De dónde sale

- Arrastrar en un teléfono: [Nielsen Norman](https://www.nngroup.com/articles/drag-drop/) (asa visible y que las demás se aparten), [Hello Pangea](https://github.com/hello-pangea/dnd/blob/HEAD/docs/sensors/touch.md) (pulsación larga para no robar el desplazamiento) y [Chrome](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/drag-and-drop).
- Siempre otra forma sin arrastrar: [WCAG 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements) y su técnica [G219](https://www.w3.org/WAI/WCAG22/Techniques/general/G219).
- Qué periodos enseñar en las barras: [Tesla](https://www.tesla.com/support/energy/powerwall/mobile-app/energy-data).

- [Pega](https://academy.pega.com/topic/dashboards/v3): tablero de fábrica por papel, y lo que cambia la persona no se pisa al publicar otro. Aquí se va un paso más: lo nuevo sí llega, sin pisar.
- [Nielsen Norman](https://www.nngroup.com/articles/customization-personalization/): personalizar cuesta esfuerzo y mucha gente no lo hace. Por eso lo de fábrica y la plantilla tienen que servir sin tocar nada.
- [Home Assistant](https://www.home-assistant.io/dashboards/sections/): secciones que se arrastran y visibilidad por persona; allí solo editan los administradores.
- En las páginas públicas de Victron VRM no aparece nada de ordenar ni añadir tarjetas.
