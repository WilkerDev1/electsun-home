# La app de Android: compilar, probar y publicar

El diseño y lo que ofrece el binario están en [app-android.md](app-android.md). El código, en `apps/movil`:

| Carpeta | Qué es |
| --- | --- |
| `nucleo` | Firma, paquetes, vuelta atrás y descargas. Rust solo, se prueba sin teléfono: `cd apps/movil && cargo test -p electsun-nucleo` |
| `plugin` | Las órdenes: Rust, Kotlin y `src/puente.js`, lo que ven las pantallas (`window.electsunNativo`) |
| `src-tauri` | La app. `gen/android` va a git: el manifiesto, los iconos y los temas se tocan ahí |
| `icono` | Los SVG del logotipo. `node apps/movil/icono/genera.ts` saca de ahí los iconos, el de avisos (`ic_aviso`) y los PNG; hay que repetirlo si se regenera `gen/android` |
| `capa` | El número de `capa`. Sube cuando cambia lo que el binario ofrece |

## Compilar

Hace falta un JDK 21 con `javac`, el SDK con la plataforma 37, el NDK 27.2 y `rustup target add aarch64-linux-android x86_64-linux-android`.

```sh
export JAVA_HOME=~/.jdks/temurin-21 ANDROID_HOME=~/Android/Sdk NDK_HOME=~/Android/Sdk/ndk/27.2.12479018
export CARGO_BUILD_JOBS=4 ELECTSUN_SERVIDOR=http://10.0.2.2:8474 ELECTSUN_CLAVE_PUBLICA=…
cd apps/movil && systemd-run --user --scope -p MemoryMax=4500M -p MemorySwapMax=0 pnpm tauri android build --debug --apk --target x86_64
```

En la Legion, con el emulador cerrado. El APK queda en `src-tauri/gen/android/app/build/outputs/apk/universal/debug`. GitHub hace el de arm64 y el de x86_64 cuando una rama `prueba/**` toca el binario o el puente (`.github/workflows/android.yml`); también a mano.

| Variable | Qué fija al compilar | Si falta |
| --- | --- | --- |
| `ELECTSUN_SERVIDOR` | La API y `/movil`. En claro, solo en depuración | `http://10.0.2.2:8150` en depuración, `https://app.electsun.net` en la de verdad |
| `ELECTSUN_CLAVE_PUBLICA` | De quién se aceptan actualizaciones | No se acepta ninguna |
| `ELECTSUN_CANAL` | `pruebas` o `estable` | `pruebas` |
| `ELECTSUN_REPUESTO` | Dónde mirar si el servidor falla | Nada en depuración, GitHub Releases en la de verdad |
| `ELECTSUN_NUMERO` | El número de las pantallas de dentro | La hora |

Para Play: `-- --no-default-features` quita la característica `propia`, y con ella el permiso y el camino de instalar su APK. Al compilar así cambia `AndroidManifest.xml`: no subas ese cambio.

## En el emulador

La demo de la máquina se ve en `10.0.2.2`. `LINK_REAL_URL=0 API_PUERTO=8474 MOVIL_DIR=<carpeta> node scripts/demo.ts --pglite --sin-web`.

Si pinta mal o va lento, mira con qué dibuja: `adb shell dumpsys SurfaceFlinger | grep GLES`. Si dice SwiftShader, arráncalo con la gráfica del equipo:

```sh
DISPLAY=:0 ~/Android/Sdk/emulator/emulator -avd medium_phone -gpu host -no-window -no-audio -port 5554
```

Los enlaces no se verifican contra la demo (no es pública). Para probarlos se activan a mano:

```sh
adb shell pm set-app-links-user-selection --user 0 --package net.electsun.home true 10.0.2.2
adb shell "am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d 'http://10.0.2.2:8474/agenda'"
```

Para leer un QR con la cámara: arranca con `-camera-back virtualscene -virtualscene-poster wall=<qr.png>` y, ya en el lector, `adb emu automation play $ANDROID_HOME/emulator/resources/macros/Walk_to_image_room`.

Lo pendiente con la app cerrada: quítala deslizándola de «recientes» (`force-stop` anula los trabajos). El trabajo se ve con `adb shell dumpsys jobscheduler | grep -A60 net.electsun.home/`, y cómo fue, con `adb logcat -s electsun:I`: una línea por intento, sin decir qué se mandó. `adb reboot` corta como quedarse sin batería.

Si añades una pantalla con dirección propia, ponla en `apps/movil/enlaces.json` y en el manifiesto (se escribe solo al compilar): `apps/web/pruebas/enlaces.test.ts` los compara.

## Publicar pantallas

```sh
node scripts/movil-publica.ts clave ~/claves/electsun-pantallas.key      # una sola vez, fuera del repositorio
ELECTSUN_CLAVE_FIRMA=~/claves/electsun-pantallas.key node scripts/movil-publica.ts --salida /tmp/movil
```

Construye `apps/web`, empaqueta, firma y sube el número. Copia la carpeta a `MOVIL_DIR` del servidor: los paquetes primero, el manifiesto y su firma al final. La app mira al abrir y cada seis horas, baja lo nuevo y entra al volver a abrir. Los mismos archivos valen para una publicación de GitHub.

Con APK nuevo, sube `version` en `src-tauri/tauri.conf.json` y añade `--apk <archivo>` por cada arquitectura. Tiene que ir firmado con el mismo certificado que el instalado.

Al publicar un APK, el guion guarda en `--salida` qué dibujos lleva (`base-<huella>.json`, sacado de `apps/web/dist-movil/escenas.json` o de `--escenas`). Con eso hace los paquetes ligeros de los tres últimos APK. **Usa siempre la misma `--salida`**: sin esas listas todo funciona igual, pero cada actualización baja entera. En GitHub cada publicación empieza de cero, así que ahí aún salen enteras.

## Volver atrás

- **El paquete no arranca**: no hay que hacer nada. En cada teléfono vuelve el de antes al abrir otra vez, y ese no se reintenta.
- **Arranca pero está mal**: publica otra vez el commit bueno (`git worktree add ../buena <commit>` y el guion desde ahí, con la misma `--salida`). Sale con un número más alto; reponer los archivos viejos no sirve, porque la app no acepta un número menor.
- **El APK está mal**: igual, con una versión más alta. Android no instala una menor encima.
