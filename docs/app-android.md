# La app de Android

Decidido por el dueño el 27 de diciembre de 2026: app nativa para Android con el binario en Rust (Tauri), el diseño de ahora y actualizaciones propias, sin pasar por la tienda. Sustituye a la nota del plan que decía «nativo al 100 %» con otra tecnología.

## Qué es y qué no

- **El binario** es Rust y Kotlin: arranque, actualizaciones, sesión guardada en el teléfono, huella, avisos, widgets, Bluetooth, sincronizar en segundo plano, botón y gesto de atrás, vibración, barras del sistema.
- **Las pantallas** son las de `apps/web`, las mismas del navegador, dentro del WebView. Por eso el diseño no cambia y cada arreglo vale para los dos sitios. No son vistas de Android: lo que las hace sentirse nativas es lo que se conecta por debajo.
- Tauri y Expo son excluyentes. La «capa Expo» se hace propia: lo mismo que da Expo (pantallas nuevas sin reinstalar) y además el binario entero.

## Actualizaciones, en dos capas

| Capa | Qué cambia | Cómo llega |
| --- | --- | --- |
| Pantallas | Todo `apps/web`: pantallas, textos, cálculos, dibujos | Un paquete firmado. Se baja sin molestar y entra al volver a abrir |
| Binario | Rust, Kotlin, permisos, iconos | Un APK firmado que baja la propia app. La primera vez el teléfono pide permiso para instalar; desde Android 12 las siguientes pueden entrar solas |

- **De dónde**: del servidor (`/movil/…`); si no contesta, de las publicaciones de GitHub. Lo que cuenta es la firma, no el sitio. Al volver privado el repositorio, GitHub deja de servir de repuesto sin clave.
- **`capa`**: un número que sube cuando el binario cambia lo que ofrece a las pantallas. Un paquete solo entra en un binario de su misma `capa`; si no, se ofrece antes el APK. Es el `runtimeVersion` de Expo.
- **Cada `capa` tiene su manifiesto**, `<canal>-pantallas-<capa>.json`: sacar pantallas de una no deja sin las suyas a quien sigue en otra. Los binarios 0.1 y 0.2 piden `<canal>-pantallas.json`; el guion lo escribe solo al publicar la capa 2, y ahí se queda mientras quede alguien en ellos.
- **Nunca deja la app rota**: el paquete nuevo arranca a prueba. Si las pantallas no dicen «listo», al abrir otra vez vuelve el de antes y ese no se reintenta. El que va dentro del APK queda siempre de último recurso.
- **Pesa poco**: los dibujos son casi todo el paquete y ya van dentro del APK. Quien lleva un APK conocido baja uno ligero, solo con los dibujos que cambiaron (1 MB en vez de 29); el resto lo pone su APK. Sin esa coincidencia baja el entero. Si llega un APK con otros dibujos, el ligero deja de valer.
- **Canales**: `pruebas` y `estable`.
- El manifiesto va firmado y con un número que solo sube: uno viejo no se acepta aunque su firma valga.

La idea de servir las pantallas desde disco cambiando `Context::assets` es de [tauri-plugin-hot-update](https://github.com/yanqianglu/tauri-plugin-hot-update) (MIT o Apache-2.0). Va por la 0.1.1 y casi nadie la usa aún: se toma la idea y se escribe aquí, con pruebas. El actualizador oficial de Tauri [no tiene Android](https://github.com/tauri-apps/plugins-workspace/tree/v2/plugins/updater).

### Al sacar una capa nueva

1. Las últimas pantallas de la capa vieja, desde su rama: son las que tendrá quien tarde en actualizar.
2. Subir `apps/movil/capa` y la versión, y compilar el APK.
3. Publicar las pantallas de la capa nueva. Todavía no las pide nadie.
4. Publicar el APK. Quien sigue en la vieja recibe sus pantallas y el aviso del APK.

En cada paso, primero los paquetes, después la firma y al final el manifiesto: el guion dice el orden. Un arreglo urgente para la capa vieja sale de su rama y no toca la nueva. La 0.3.0 pide ya el nombre con número: antes de repartirla tiene que estar subido `<canal>-pantallas-2.json`.

## Fuera de la tienda

Mientras no se publique en Play, la app no se limita por sus normas (decisión del dueño). Lo que Play no permite vive detrás de una opción de compilación, para poder quitarlo ese día: instalar su propio APK, sobre todo. Las pantallas por paquete [sí las permite](https://support.google.com/googleplay/android-developer/answer/16559646?hl=en), por ser JavaScript en un WebView.

Aparte de Play: Google empezará [en 2027](https://developer.android.com/developer-verification) a pedir en todo el mundo que quien reparte apps esté verificado. Hay una cuenta gratis para [hasta 50 aparatos](https://developer.android.com/developer-verification/guides/faq), que alcanza para las pruebas; para los clientes, la completa cuesta US$25 una vez y pide identificación. No corre prisa, pero conviene antes de repartirla a clientes.

## Reglas

- **Inversores: solo lectura, también aquí.** Lo que salga por Bluetooth pasa por una puerta en Rust que solo deja las funciones 03 y 04, con su prueba. Las pantallas no pueden saltársela.
- Las claves de firma no van al repositorio ni a los registros. Perder la del APK obliga a reinstalar en todos los teléfonos: se guardan en dos sitios.
- Lo que ofrece el binario a las pantallas está en una lista corta y escrita. Nada de abrir archivos u órdenes sueltas.

## Lo que ofrece el binario a las pantallas (`capa` 2)

Vive en `apps/web/src/nativo/`. En el navegador, cada cosa hace lo que ya hacía o nada.

El binario lo pone en `window.electsunNativo`, con estos mismos nombres (`apps/movil/plugin/src/puente.js`). En el navegador no existe. Todo devuelve una promesa; los avisos se oyen con `al(nombre, f)`, que devuelve cómo dejar de oír.

| Orden | Qué hace |
| --- | --- |
| `capa()` | `{ capa, version, paquete, canal }`. `paquete` es el número de las pantallas bajadas, o nulo con las del APK |
| `listo()` | Las pantallas arrancaron bien: el paquete se queda. Lo dice `entrada/sinRed.ts` en cuanto hay algo pintado; repetirlo no hace nada |
| `barras({ fondo: 'claro' \| 'oscuro' })` | De qué color van los iconos de la hora y de la navegación. Mientras nadie la llame, siguen a `data-tema` |
| `vibra({ tipo: 'toque' \| 'paso' \| 'umbral' \| 'confirma' \| 'rechaza' \| 'largo' })` | Los toques del sistema, los de Android para cada cosa |
| `atras({ atiende })` | Si las pantallas tienen algo que cerrar. Si no, manda el sistema |
| aviso `atras` | `{ fase: 'empieza' \| 'avanza' \| 'cancela' \| 'hecho', borde: 'izq' \| 'der', p: 0…1 }` mientras el dedo hace el gesto |
| aviso `bordes` | `{ arriba, abajo, izq, der, teclado }` en px de CSS: al empezar a oírlo y cuando cambian. Mientras nadie lo oiga, el binario aparta las pantallas de las barras y del teclado; desde que se oye, van de borde a borde y el teclado las tapa sin encogerlas: hay que apartarse con `teclado` |
| `secreto.lee(clave)`, `guarda(clave, valor)`, `borra(clave)` | La sesión, cifrada con la llave del teléfono. `lee` da nulo si no hay; `valor`, hasta 8 KB. Guardar o borrar `electsun.sesion` borra además lo bajado |
| `archivos.abre({ ruta, para: 'abrir' \| 'compartir' })` | Un documento del servidor. `ruta`, solo `/api/documentos/…` o `/api/fotos/…`. El binario lo baja con la sesión guardada (hasta 20 MB, sin seguir desvíos; PDF, JPEG o PNG) y lo pasa al visor del teléfono o a la hoja de compartir, que incluye guardar. Falla con `red`, `sesion`, `no_existe`, `grande`, `sin_visor`, `pedido` o `disco` |
| `archivos.comparte({ nombre, tipo, datos })` | Algo hecho en las pantallas, en base64 (hasta 8 MB), a la hoja de compartir. `tipo`: `text/csv`, `image/png`, `image/jpeg` o `application/pdf`; el nombre se limpia y se le pone la extensión de su tipo |
| `camara.estado()` | `'dado'`, `'no'` (Android todavía pregunta) o `'nunca'` (solo se cambia en los ajustes) |
| `camara.ajustes()` | Abre los ajustes de la app, para dar el permiso |
| `enlace.toma()` | La pantalla del enlace que abrió la app (`/agenda`, `/vincular?l=…#c=…`), una sola vez, o nulo |
| `subida.pendiente(si)` | Desde la 0.5.0. Queda algo por subir de quien está dentro, o ya no: con algo, sube también con la app cerrada |
| `avisos.estado()` | Desde la 0.7.0. `{ permiso: 'dado' \| 'no' \| 'nunca', canales: { mio, grave, aviso, trabajo, silencio }, despierta }`. `no`: Android todavía pregunta; `nunca`: solo se cambia en los ajustes. Un canal es falso si la persona lo apagó en Android. `despierta`: hay Firebase y ficha |
| `avisos.pide()` | Saca la pregunta del permiso (Android 13) y devuelve el estado. Nunca sale sola: solo cuando las pantallas la piden |
| `avisos.ajustes(canal?)` | Abre los ajustes de Android de los avisos de la app, o de ese canal |
| `avisos.mira()` | Pregunta ya. Contesta enseguida, sin esperar a que llegue |
| `reloj.estado()` | Desde la 0.8.1. Los relojes de este teléfono que tienen la app: `[{ id, nombre, conectado, vinculo, quitado }]`. `vinculo`: su número en `/yo/relojes`, o nulo; este y `quitado`, desde la 0.8.2. Falla si el teléfono no tiene Wear OS |
| `reloj.pon(id, si)` | Desde la 0.8.2. `false` lo quita: ni datos ni sesión hasta volver a ponerlo con `true` |
| aviso `reloj` | Uno llegó o se fue: hay que volver a preguntar con `reloj.estado()` |
| aviso `enlace` | Llegó un enlace con la app abierta: hay que recogerlo con `toma()` |
| `actualiza.mira()` | `{ pantallas: { numero, version } \| null, apk: { version, bytes } \| null, fallo }`. Las pantallas ya vienen bajadas |
| `actualiza.instala()` | Lo pone ahora: `{ que: 'apk' \| 'pantallas' \| 'nada' }`. Con pantallas, la app se recarga |
| aviso `instala` | `{ estado: 'pide' \| 'bien' \| 'mal', mensaje }`: el teléfono pide confirmar el APK, entró o no. Al entrar, Android cierra la app y no la vuelve a abrir, así que `bien` casi nunca llega a verse: hay que avisarlo antes de llamar a `instala()` |

Dos cosas se dicen por atributos de la página y las recoge el puente, sin orden que llamar; con un binario que no las conozca no pasa nada, así que no piden otra `capa`:

- `data-tema` y `data-tema-horas` (a qué minutos del día amanece y anochece; no está con un tema elegido): con qué tema abre Android la próxima vez. Con el tema según la hora, una alarma sin prisa lo cambia con la app cerrada; si el teléfono se reinicia, la alarma vuelve al abrir la app.
- `data-arranque`, que lo pone el binario: el logotipo ya está puesto desde la ventana de arranque y el de la página no nace otra vez.

Lo de fuera (WhatsApp, teléfono, correo, mapas) no pasa por aquí: un enlace normal lo abre el teléfono y la app se queda donde estaba.

## Cámara, QR y enlaces

Desde la 0.4.0, sin subir `capa`: las pantallas miran si el binario lo tiene.

- **Cámara**: se pide al usarla, nunca al abrir la app. Solo vídeo y solo a las pantallas de la app; el micrófono y lo demás se niegan. Sin permiso queda elegir una foto. Al bloquear o salir se suelta.
- **QR**: el del Link lo lee el lector propio, sin Google y sin señal. Las barras de una serie las lee el de Android, que depende de Google Play Services: en un teléfono sin él, o antes de que baje su módulo, esa serie se escribe.
- **Enlaces**: abren la app los de `apps/movil/enlaces.json` en el servidor con que se compiló; nunca `/api`, `/movil`, `/mapa` ni archivos. Solo cambian de pantalla. Con una hoja, una visita o un alta delante, sale «Llegó un enlace» y decide quien la tiene en la mano. Los códigos de vincular y de acceso no se guardan.

### Lo que necesita el servidor para los enlaces

1. `MOVIL_HUELLAS` en su `.env`: la huella SHA-256 del certificado del APK (`apksigner verify --print-certs app.apk`); varias, con comas. Con ella sirve `/.well-known/assetlinks.json`; sin ella, 404 y los enlaces abren el navegador.
2. Por HTTPS y sin desvíos, en el mismo nombre que `ELECTSUN_SERVIDOR` (y que `URL_APP`, que es el de los enlaces que manda).

**Si cambia la clave de firma**, añade la huella nueva **antes** de repartir el APK, y deja la vieja mientras quede alguien con él. Android lo comprueba al instalar y al actualizar.

## Lo pendiente, con la app cerrada

Desde la 0.5.0, sin subir `capa`. Es una ayuda: si no corre, todo sigue guardado y sube al abrir la app.

- **Quién avisa**: las pantallas, cuando la cola pasa de vacía a no y al revés. Sin nada por subir no hay trabajo, y no hay nada periódico.
- **Quién sube**: la cola de siempre, y cada cosa deja al día las copias del teléfono antes de salir de ella: sin red, lo hecho se sigue viendo. Un trabajo de WorkManager espera a que haya red y abre un WebView sin pantalla con `subir.html`: la cola y la sesión, sin React. La página contesta `listo`, `queda` (otra vez más tarde) o `para` (esa sesión no vale: hasta que alguien entre).
- **Cuándo**: en cuanto hay red. Desde Android 12 va como trabajo urgente, sin aviso fijo; uno normal puede quedarse esperando media hora a juntarse con otros. En Android 10 y 11 es normal.
- **Si no entra**: con el servidor caído, el segundo intento es al minuto y cada espera suma otro; Android puede alargarlas. Si se va la red a mitad, empieza de cero en cuanto vuelve.
- **Con la app abierta** sube ella y el trabajo espera. Si coinciden, `navigator.locks` deja enviar a uno solo, y la app relee lo guardado: no repite lo que el otro ya mandó.
- **Qué puede esa página**: cargar sus guiones, del paquete confirmado y nunca de uno a prueba, y hablar con la API. La sesión se le da solo a `https://tauri.localhost`.
- **Tras reiniciar** hay un receptor propio (`AlArrancar`): el de WorkManager se enciende y se apaga, y ese cambio se pierde si el teléfono se apaga de golpe a los pocos segundos.

**Si a un técnico no le sube solo** (Samsung duerme las apps que se usan poco): Ajustes → Batería → Límites de uso en segundo plano → «Apps que nunca se suspenden» → añadir Electsun Home.
Y en Ajustes → Aplicaciones → Electsun Home → Batería, «Sin restricciones». Los nombres cambian algo según la versión.

## Fotos, documentos y descargas

En el navegador se piden con la galleta, como siempre. La app entra por `Authorization` desde otro origen, así que:

- **Imágenes de la API**: todas pasan por `apps/web/src/ui/FotoApi.tsx`, y una prueba impide un `<img>` suelto. Se piden al acercarse, una vez cada una y pocas a la vez, sin guardarlas en disco. En memoria queda lo que se ve y, de lo demás, 24 MB o 40 fotos. Al cambiar de cuenta se suelta todo.
- **Enlaces**: un `<a href="/api/…">` lo recoge `ui/enlaces.tsx`. Con una imagen dentro (o `data-foto`) se ve a pantalla completa; con `download`, va a compartir; si no, es un documento y lo abre el teléfono.
- **Lo bajado** queda en la caché privada de la app y se borra solo: a la media hora, al abrir la app y al entrar o salir alguien. A la otra app se le da permiso de leer ese archivo y nada más. No se pide permiso de almacenamiento.
- **Sin señal** se ven las fotos que la cola guarda en el teléfono. Las demás y los documentos necesitan señal.

## Fases

Cada una es un PR y deja algo que se puede instalar.

| # | Qué | Quién | Se comprueba |
| --- | --- | --- | --- |
| 0 | Cimientos: la app abre, entra y se actualiza por las dos capas; el APK se compila en GitHub | Sonnet 5.6 high | Un paquete malo no la rompe; uno sin firma no entra |
| 1 | Interfaz de Android: de borde a borde, gesto de atrás que acompaña al dedo, vibración, teclado, letra del sistema, tableta y S Pen | Opus 5.6 high | En el emulador y en un teléfono de verdad, de día y de noche |
| 2 | Móvil de verdad: huella, cámara y QR, compartir y recibir archivos, enlaces que abren la app, y subir lo pendiente en segundo plano | Sonnet 5.6 high | Una visita sin señal se sube sola con la app cerrada |
| 3 | Avisos: fallas, apagones, visitas y cotizaciones, cada uno en su canal | Sonnet 5.6 high | Llega con la app cerrada |
| 4 | Fuera de la app: widgets (producción de hoy, batería, la agenda del técnico) y atajos | Opus el diseño, Sonnet el resto | |
| 5 | Bluetooth: el técnico lee el inversor delante de él, sin Electsun Link | Sonnet 5.6 high; con un inversor de verdad, solo el orquestador | Ninguna escritura posible |
| 6 | Repartirla: página de descarga, canal estable, guía corta | Sonnet 5.6 high | |

Codex revisa cada PR.

## Los avisos

Desde la 0.7.0, sin subir `capa`. Qué llega y cuánto suena está en [avisos.md](avisos.md); aquí, cómo lo hace el teléfono.

**Un solo camino.** Algo despierta a la app (Firebase, el reloj, el arranque del teléfono, abrirla o las pantallas) → un trabajo de WorkManager pide `GET /yo/avisos/nuevos` con la sesión guardada → pone los que vengan y quita los que ya no vengan. Sin abrir ninguna pantalla ni WebView. Qué se pone lo decide Rust (`nucleo/src/avisos.rs`, con sus pruebas); `Avisos.kt` solo lo pinta.

- **El que ya estaba** y dice lo mismo no vuelve a sonar. Tras reiniciar el teléfono vuelven a la barra, callados.
- **Tocarlo** abre la app en su pantalla, como un enlace (`enlace.toma()`), y lo da por visto. **Descartarlo** también. Sin señal se apunta y se dice cuando vuelva.
- **Agrupados** desde dos: con menos lo haría Android por su cuenta, y al tocar su grupo los borra sin avisar a la app. Uno que falta de la barra solo se repone, sin sonar, tras reiniciar, actualizar o cambiar de sesión. Como mucho 24 a la vista (Android no deja más de 50 por app).
- **Pantalla bloqueada:** si el teléfono esconde lo delicado, solo dice «Aviso nuevo».
- **Sin sesión o con un 401** se quitan todos, se olvida la ficha y el reloj se para hasta que alguien entre.
- **Al salir** se quitan antes de que entre nadie más.
- El icono es el de una tinta (`ic_aviso`). Cinco canales: `mio` «Lo mío» y `grave` «Fallas graves» (importancia alta), `aviso` «Avisos» y `trabajo` «Trabajo» (normal), `silencio` «En silencio» (baja).

**El reloj de repuesto** pregunta cada 15 minutos sin ficha y cada hora con ella, solo con sesión y con red; vuelve tras reiniciar (`AlArrancar`). Android puede estirar esos tiempos con el teléfono quieto, más si la app se usa poco: lo de [Samsung de arriba](#lo-pendiente-con-la-app-cerrada) vale también aquí.

**El teléfono se apunta** con `POST /yo/aparatos` `{ficha, plataforma: 'android'}` al entrar, al cambiar la ficha, al actualizar la app y una vez al día. Sin Firebase, `ficha: null`.

### Firebase

Solo despierta: **por Google no pasa más que un número**, ni nombres, ni direcciones, ni qué falló. No hay `google-services.json` ni su complemento de Gradle (el repositorio es público): cuatro valores entran al compilar.

| Variable | En la consola de Firebase |
| --- | --- |
| `FIREBASE_PROYECTO` | Id. del proyecto |
| `FIREBASE_APP` | Id. de la app de Android (`1:…:android:…`) |
| `FIREBASE_CLAVE` | Clave de API de la app (va dentro del APK: no es un secreto, pero tampoco va al repositorio) |
| `FIREBASE_REMITENTE` | Número del proyecto |

Sin las cuatro, la app compila y funciona sin Firebase. En GitHub están en los secretos de Actions, para que no salgan en los registros; el trabajo del APK firmado ya las lee.

- Apagado todo lo que mandaría datos solo: Analytics, el registro al abrir, las medidas de entrega y los avisos pintados por Google. La ficha se pide solo con sesión.
- La **ficha** es el identificador de instalación de Firebase (FID), la forma que Google recomienda desde la versión 25.1 de la librería. El servidor la manda en [`message.fid`](https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages).
- Prioridad alta: trabajo urgente (desde Android 12). Normal: sin prisa.
- Librería: `firebase-messaging` (Apache-2.0), que por debajo usa los servicios de Google Play (licencia del SDK de Android). En un teléfono sin ellos no hay ficha y pregunta solo.

## El reloj

Desde la 0.8.0, sin subir `capa`. La app del reloj (`apps/reloj`) no entra con ninguna cuenta: le pregunta a esta, que contesta con su sesión, también cerrada. Las rutas permitidas, todas de lectura, son una lista cerrada en `nucleo/src/reloj.rs`; **la sesión no sale del teléfono**.

- Los dos APK llevan el mismo `applicationId` y la misma firma: sin eso Android no los conecta. El `versionCode` del reloj va siempre por debajo del de aquí, para que abrir su APK en el teléfono por error no pise la app.
- Va por la capa de datos de Wear OS (`play-services-wearable`, licencia del SDK de Android). Con Bluetooth, de aparato a aparato. Si no están cerca, Google puede pasar los mensajes por sus servidores, [cifrados de punta a punta](https://developer.android.com/training/wearables/data/overview): ahí van las respuestas y el nombre y papel de quien está dentro. Los avisos siguen como dice arriba: solo un número.
- Cuando empieza o termina algo (lo que despierta Firebase), el teléfono le deja dicho al reloj que hay algo nuevo, sin decir qué, y este refresca la esfera al momento. El reloj no pone avisos propios: Android ya le pasa los de aquí.
- Ajustes → Reloj enseña cada reloj una vez: los de este teléfono (`reloj.estado()`) juntos con su sesión en la cuenta. Sin ninguno, no sale nada.
- Sin el teléfono cerca sigue por wifi, con su propia sesión, que solo lee ([api-cambios-reloj.md](api-cambios-reloj.md)). La consigue solo: le pide un código al servidor, se lo pasa al teléfono (`/electsun/vincula`) y este lo confirma con quien está dentro. Es lo único que el teléfono hace por el reloj y no es leer.
- Quitarlo en Ajustes cierra esa sesión y deja de contestarle. Si se quitó desde otro sitio, el teléfono lo nota al volver a pedirlo y tampoco lo deja entrar solo. Al salir de la cuenta en el teléfono, sale también el reloj.
- El código escrito a mano queda para un reloj cuyo teléfono no tiene la app (`/reloj?c=…`).

## Lo que hay que decidir o traer

| Qué | Cuándo |
| --- | --- |
| Dónde guardar las dos claves de firma | Antes de instalarla en el primer teléfono que no sea de pruebas |
| Un proyecto de Firebase (gratis, con una cuenta de Google de la empresa), para que los avisos lleguen al momento. Elegido por el dueño el 27-dic. Sin él llegan preguntando cada 15 minutos | Fase 3 |
| La verificación de Google: con qué nombre y quién la paga | Antes de repartirla a clientes |

## Lo que puede salir mal

- **El WebView de cada teléfono es distinto.** Mínimo, Android 10 con WebView 120: las pantallas piden `AbortSignal.any` (116) y CSS anidado (120). El WebView se actualiza aparte del sistema; con uno más viejo la app lo dice y lleva a actualizarlo.
- **La primera instalación** saca el aviso de «origen desconocido». Es de Android; se explica con capturas.
- **La primera actualización desde la app** pide permitirle a Electsun Home instalar apps. Al darlo no sigue sola: hay que volver a pulsar. Las siguientes entran sin preguntar (visto en Android 16); con Android 10 u 11 pregunta siempre. Play Protect puede ofrecer mandar la app a Google para analizarla: «Más detalles» e «Instalar sin analizar» la pone sin subirla.
- **Memoria de la Legion**: un solo emulador, con la gráfica del equipo, y los APK finales se compilan en GitHub.
