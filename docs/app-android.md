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
- **Nunca deja la app rota**: el paquete nuevo arranca a prueba. Si las pantallas no dicen «listo», al abrir otra vez vuelve el de antes y ese no se reintenta. El que va dentro del APK queda siempre de último recurso.
- **Canales**: `pruebas` y `estable`.
- El manifiesto va firmado y con un número que solo sube: uno viejo no se acepta aunque su firma valga.

La idea de servir las pantallas desde disco cambiando `Context::assets` es de [tauri-plugin-hot-update](https://github.com/yanqianglu/tauri-plugin-hot-update) (MIT o Apache-2.0). Va por la 0.1.1 y casi nadie la usa aún: se toma la idea y se escribe aquí, con pruebas. El actualizador oficial de Tauri [no tiene Android](https://github.com/tauri-apps/plugins-workspace/tree/v2/plugins/updater).

## Fuera de la tienda

Mientras no se publique en Play, la app no se limita por sus normas (decisión del dueño). Lo que Play no permite vive detrás de una opción de compilación, para poder quitarlo ese día: instalar su propio APK, sobre todo. Las pantallas por paquete [sí las permite](https://support.google.com/googleplay/android-developer/answer/16559646?hl=en), por ser JavaScript en un WebView.

Aparte de Play: Google empezará [en 2027](https://developer.android.com/developer-verification) a pedir en todo el mundo que quien reparte apps esté verificado. Hay una cuenta gratis para [hasta 50 aparatos](https://developer.android.com/developer-verification/guides/faq), que alcanza para las pruebas; para los clientes, la completa cuesta US$25 una vez y pide identificación. No corre prisa, pero conviene antes de repartirla a clientes.

## Reglas

- **Inversores: solo lectura, también aquí.** Lo que salga por Bluetooth pasa por una puerta en Rust que solo deja las funciones 03 y 04, con su prueba. Las pantallas no pueden saltársela.
- Las claves de firma no van al repositorio ni a los registros. Perder la del APK obliga a reinstalar en todos los teléfonos: se guardan en dos sitios.
- Lo que ofrece el binario a las pantallas está en una lista corta y escrita. Nada de abrir archivos u órdenes sueltas.

## Lo que ofrece el binario a las pantallas (`capa` 1)

Vive en `apps/web/src/nativo/`. En el navegador, cada cosa hace lo que ya hacía o nada.

| Orden | Qué hace |
| --- | --- |
| `capa()` | `{ capa, version, paquete, canal }` |
| `listo()` | Las pantallas arrancaron bien: el paquete se queda |
| `barras({ fondo: 'claro' \| 'oscuro' })` | De qué color van los iconos de la hora y de la navegación |
| `vibra({ tipo: 'toque' \| 'paso' \| 'umbral' \| 'confirma' \| 'rechaza' \| 'largo' })` | Los toques del sistema, los de Android para cada cosa |
| `atras({ atiende })` | Si las pantallas tienen algo que cerrar. Si no, manda el sistema |
| aviso `atras` | `{ fase: 'empieza' \| 'avanza' \| 'cancela' \| 'hecho', borde: 'izq' \| 'der', p: 0…1 }` mientras el dedo hace el gesto |
| aviso `bordes` | `{ arriba, abajo, izq, der, teclado }` en px de CSS, cuando cambian |
| `secreto.lee / guarda / borra` | La sesión, cifrada con la llave del teléfono |
| `actualiza.mira / instala` | Si hay algo nuevo y ponerlo ahora |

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

Con Firebase (FCM): es el canal que el teléfono deja abierto para despertar una app cerrada. **Por Google solo pasa «hay algo nuevo»**: ni nombres, ni direcciones, ni qué falló. La app despierta, pide el aviso a nuestro servidor con su sesión y lo escribe ella. Firebase no guarda ningún dato de la empresa ni de los clientes.

## Lo que hay que decidir o traer

| Qué | Cuándo |
| --- | --- |
| Dónde guardar las dos claves de firma | Antes de instalarla en el primer teléfono que no sea de pruebas |
| Un proyecto de Firebase (gratis, con una cuenta de Google de la empresa), para los avisos. Elegido por el dueño el 27-dic | Fase 3 |
| La verificación de Google: con qué nombre y quién la paga | Antes de repartirla a clientes |

## Lo que puede salir mal

- **El WebView de cada teléfono es distinto.** Se fija una versión mínima de Android según lo que piden las pantallas, y la app dice si el WebView está viejo en vez de verse rota.
- **La primera instalación** saca el aviso de «origen desconocido». Es de Android; se explica con capturas.
- **Memoria de la Legion**: un solo emulador, con la gráfica del equipo, y los APK finales se compilan en GitHub.
