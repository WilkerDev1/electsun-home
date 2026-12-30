# Electsun Home en el reloj

App nativa de Wear OS: Kotlin y Compose con Material 3 Expressive. Solo mira: no manda ninguna orden a ningún equipo.

## De dónde salen los datos

1. **El teléfono**, por la capa de datos de Wear OS. El reloj pide una ruta (`/electsun/pide`) y la app del teléfono la contesta con su sesión; el reloj no guarda ninguna.
2. **El servidor**, directo, con la sesión propia del reloj, si el teléfono no está o no contesta en 4 s. La consigue solo la primera vez que habla con el teléfono (`Central.entraSolo`, `/electsun/vincula`) y se cierra cuando allí salen o lo quitan. El código, el QR y el correo quedan para un teléfono sin la app.

Sin ninguna de las dos se ve lo último guardado, con su hora.

El teléfono deja además dos avisos: `/electsun/sesion` (quién está dentro; si cambia la persona, se borra lo guardado) y `/electsun/cambio` (empezó o terminó algo: se vuelve a leer, como mucho una vez por minuto). El reloj no pone notificaciones: Android ya copia las del teléfono.

## Qué guarda y cuánto gasta

`datos/Guardado.kt`: un archivo comprimido por sistema y otro para la lista, solo con los campos que la app usa (ni series, ni teléfonos, ni direcciones). Con respuestas como las de la API (`PesoTest`):

| | Tal como llega | Guardado |
| --- | --- | --- |
| Un sistema, con su semana y su mes | 109–125 KB | 7–10 KB |
| La lista de la oficina, 14 sistemas | 28 KB | 2 KB |
| La lista de la oficina, 300 sistemas | 589 KB | 28 KB |

| Tope | |
| --- | --- |
| En disco | 512 KB |
| Sistemas | 20: el fijado siempre y los últimos abiertos. Sale el que hace más que no se abre |
| Lo que lleva fecha | Lo último de cada tipo: lo de hoy ocupa el sitio de lo de ayer. Del día y de los strings, los dos últimos días |
| Escribir | Cada 5 min con la app abierta, y al salir o apagarse la pantalla |

Lo que corre solo pide únicamente el sistema fijado, y nada reintenta en segundo plano:

| Qué | Cada cuánto |
| --- | --- |
| Tarjetas y esfera (`Fuera`) | Android las llama cada 15 min; entre todas, una lectura cada 12. Si falla, no antes de 5. La semana, cada media hora |
| `Guarda` | 6 h, con red y batería: la semana, el mes y los cortes, si no llegaron en las últimas 3 |
| Conseguir la sesión propia (`entraSolo`) | Con la app abierta o en `Guarda`: a los 5 min, 10, 20… hasta 6 h |
| Siempre encendida | 10 min, y con el vivo cerrado |

`Guarda` va con el `JobScheduler` de Android: el sistema recuerda el encargo al apagarse, y la app no se levanta con el reloj.

## Recién encendido

Los primeros minutos el reloj arranca todo lo suyo a la vez. En un Watch 6 se ha visto colgarse hasta el propio sistema, con la app sin compilar encima. Los cuatro primeros minutos, o con la memoria agotada (`Calma`), la app abre igual pero sin el arranque dibujado, sin lo que gira solo y sin trabajo de fondo. Tarjetas y esfera enseñan lo guardado. Si falta el teléfono, entra en cuanto se conecta, sin esperar al siguiente intento.

**Al instalar por adb hay que compilarla.** `adb install` la deja sin compilar y el reloj la traduce mientras se usa:

```sh
adb install -r app-release.apk && adb shell cmd package compile -m speed -f net.electsun.home
adb shell dumpsys package dexopt | grep -A3 '\[net.electsun.home\]'   # status=speed
```

En un reparto normal lo hace Android con `baseline-prof.txt`.

## Cómo se recorre

De arriba abajo, un bloque por pantalla: portada, avisos si los hay, flujo, día, semana, batería, paneles, inversor, calle y más. El bisel siempre baja y sube, una muesca por bloque. Al tocar un bloque, su gráfica crece hasta ser la del detalle, y solo ahí el bisel la recorre. El día, la batería y los strings siguen en el día anterior al pasar de la medianoche, hasta treinta (`Momento`, `Carril`); en el día, también con las flechas. Antes de que salga el sol se abren por ayer, que hoy aún no tiene qué enseñar. El Watch 6 Classic tiene muescas y no lo declara: se le reconoce por el nombre de su marco (`tieneMuescas`).

## Cómo se mueve

Todo es una sola pieza que se transforma. Los bloques no se deslizan: el paginador lleva la cuenta y cada uno se queda en su sitio y se dibuja según lo girado.

| Pieza | Qué |
| --- | --- |
| `Paso` | Por dónde va un bloque: 1 por llegar, 0 en su sitio, −1 pasado. `entra` y `sale` son los vecinos con los que comparte pieza; los empareja `lazo()` |
| `Banda` y `Contorno` | Cualquier forma contada con los mismos puntos, para que un sol se vuelva un trozo de anillo, un cerro o una barra sin retorcerse |
| `Sitios`, `Modifier.viaja` | Las cifras y los iconos que están en dos bloques seguidos van de un sitio al otro |
| `Abre` | El detalle, abierto sobre su bloque: de 0 a 1, y el dedo lo deja donde quiera |
| `Vira` | De un estado al siguiente: se va la luz, anochece, empieza a cargar |
| `Estreno` | Al abrir en frío, del icono de arranque a la portada |

Las animaciones usan los muelles de `Muelle` y se leen al dibujar, nunca al componer. Con el movimiento reducido o en la siempre encendida (`LocalQuieto`) todo sale puesto y quieto.

## Dónde está cada cosa

| Carpeta | Qué |
| --- | --- |
| `nucleo/` | Lo que piensa, sin Android: formatos, signos, orden, geometría, tiempo |
| `datos/` | Las dos puertas, lo guardado, la sesión cifrada y el estado de cada sistema (`Casa`) |
| `ui/graficas/` | Las gráficas, en `Canvas` |
| `ui/pantallas/` | Los bloques, los detalles, la lista y la entrada |
| `fuera/` | Tarjetas y complicaciones |

Las pantallas se miden en doscientos cuarentavos del diámetro (`120.u` es el centro): entran igual en 192 que en 240 dp.

## Compilar y probar

Hace falta JDK 21 y el SDK con `android-37.0`.

```sh
export JAVA_HOME=~/.jdks/temurin-21 ANDROID_HOME=~/Android/Sdk
./gradlew assembleDebug        # habla con http://10.0.2.2:8150
./gradlew assembleRelease      # habla con https://app.electsun.net
./gradlew assembleMedida       # la de reparto, con escenas: solo para medir
./gradlew testDebugUnitTest
```

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `ELECTSUN_SERVIDOR` | El servidor con el que se compila | El de arriba |
| `ELECTSUN_FIRMA`, `ELECTSUN_FIRMA_CLAVE`, `ELECTSUN_FIRMA_ALIAS` | La clave que firma la de reparto | La de pruebas, `~/.android/debug.keystore` |

Tiene que ir firmada con la misma clave que la app del teléfono: si no, la capa de datos no las deja hablar. El `versionCode` se queda por debajo de 7000: así Android rechaza este APK si alguien lo abre en el teléfono.

## Escenas

En depuración y en `medida`, datos inventados y sin red (`src/mentira`; la de reparto no los lleva):

```sh
adb shell am start -S -n net.electsun.home/.Principal --es escena apagon   # `no` vuelve a los de verdad
```

`dia nublado amanecer tarde noche madrugada apagon apagon-sol apagon-oscuras sin-bateria sin-calle sin-conexion sin-internet ausente grande nuevo cargando varios cero sin-telefono sin-app nadie vencida codigo desiguales sin-leer tres noche-calle inyeccion-noche falla huecos`

Las que cambian solas: `se-va` y `se-va-con-sol` (un apagón y su vuelta, cada 12 s), `recorrido` (23 s de tarde y 8 de apagón, para grabarla), `carga` (9 s) y `anochece` (se pone el sol al minuto).

El bisel, en el emulador (negativo baja): `adb shell input rotaryencoder scroll --axis SCROLL,-1`

Las hojas de vistas previas, sin emulador: `android preview render --fqn=net.electsun.home.VistasKt.HojaInicio -o <carpeta> :app`

## Licencias

Letras Electsun Sans y Cifra, OFL (`app/src/main/OFL.txt`). Las bibliotecas son Apache 2.0, salvo `play-services-wearable`, de Google y con su propia licencia: es la única manera de hablar con el teléfono.
