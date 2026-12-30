# Electsun Home en el reloj

App nativa de Wear OS: Kotlin y Compose con Material 3 Expressive. Solo mira: no manda ninguna orden a ningún equipo.

## De dónde salen los datos

1. **El teléfono**, por la capa de datos de Wear OS. El reloj pide una ruta (`/electsun/pide`) y la app del teléfono la contesta con su sesión; el reloj no guarda ninguna.
2. **El servidor**, directo, solo si el reloj tiene sesión propia (código de emparejar, o correo y clave) y el teléfono no está o no contesta en 4 s.

El teléfono deja además dos avisos: `/electsun/sesion` (quién está dentro; si cambia la persona, se borra lo guardado) y `/electsun/cambio` (empezó o terminó algo: se vuelve a leer, como mucho una vez por minuto). El reloj no pone notificaciones: Android ya copia las del teléfono.

## Cómo se recorre

De arriba abajo, un bloque por pantalla: portada, avisos si los hay, flujo, día, semana, batería, paneles, inversor, calle y más. El bisel siempre baja y sube, una muesca por bloque. Al tocar un bloque se abre su detalle, y solo ahí el bisel recorre la gráfica.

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
./gradlew testDebugUnitTest
```

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `ELECTSUN_SERVIDOR` | El servidor con el que se compila | El de arriba |
| `ELECTSUN_FIRMA`, `ELECTSUN_FIRMA_CLAVE`, `ELECTSUN_FIRMA_ALIAS` | La clave que firma la de reparto | La de pruebas, `~/.android/debug.keystore` |

Tiene que ir firmada con la misma clave que la app del teléfono: si no, la capa de datos no las deja hablar. El `versionCode` se queda por debajo de 7000: así Android rechaza este APK si alguien lo abre en el teléfono.

## Escenas

En depuración, datos inventados y sin red:

```sh
adb shell am start -S -n net.electsun.home/.Principal --es escena apagon   # `no` vuelve a los de verdad
```

`dia amanecer tarde noche madrugada apagon apagon-sol apagon-oscuras sin-bateria sin-calle sin-conexion sin-internet ausente grande nuevo cargando varios cero sin-telefono sin-app nadie vencida codigo`

El bisel, en el emulador (negativo baja): `adb shell input rotaryencoder scroll --axis SCROLL,-1`

Las hojas de vistas previas, sin emulador: `android preview render --fqn=net.electsun.home.VistasKt.HojaInicio -o <carpeta> :app`

## Licencias

Letras Electsun Sans y Cifra, OFL (`app/src/main/OFL.txt`). Las bibliotecas son Apache 2.0, salvo `play-services-wearable`, de Google y con su propia licencia: es la única manera de hablar con el teléfono.
