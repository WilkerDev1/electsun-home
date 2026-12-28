# Poner en marcha Electsun Home

De un equipo sin nada a la gente de la casa dentro, para hacer las pruebas con la gente de la casa. Se hace una vez. Las órdenes se escriben en una terminal, una por línea, **dentro de la carpeta del programa**.

## Antes de empezar

- Un equipo con Linux que se quede encendido.
- [Node](https://nodejs.org) 24 o más, `pnpm` y `git`.
- Docker, recomendado: guarda la base de datos en PostgreSQL y permite la copia de cada noche con todo en marcha. Sin Docker también funciona (base embebida), pero **la copia solo se puede hacer con el programa apagado**.
- [Tailscale](https://tailscale.com) en este equipo y en los teléfonos, para abrir la app desde fuera sin publicarla en internet.

## 1. El programa

```sh
git clone <dirección del repositorio> ~/Proyectos/electsun-home
cd ~/Proyectos/electsun-home
pnpm install
pnpm --filter @electsun/web build
```

Usa una carpeta **solo para esto**, distinta de la de las demostraciones.

## 2. El archivo `.env`

Son los ajustes. No se sube a ningún sitio.

```sh
cp .env.example .env
```

Ábrelo con un editor y rellena:

| Línea | Qué poner |
| --- | --- |
| `WEB_DIR=` | `apps/web/dist` |
| `URL_APP=` | La dirección con la que se abrirá en los teléfonos (ver el punto 5). Va dentro de los enlaces para poner la clave. |
| `WHATSAPP_SOPORTE=` | El WhatsApp de la oficina, con código de país y sin signos. |
| `MAPA_DIR=` | La carpeta con el mapa de calles (`docs/mapa.md`). Vacío: solo la silueta del país. |
| `MODO_DEMO=` | **Vacío.** Con `1` cualquiera entraría sin clave. |

Lo demás puede quedarse como está.

## 3. La base de datos

```sh
pnpm base
```

Levanta PostgreSQL y apunta su clave en `.env`. Sin Docker, sáltate este paso.

**No ejecutes `pnpm sembrar`** aquí: llena la base de clientes inventados. (`pnpm demo` va aparte y no la toca.)

## 4. La primera cuenta

```sh
pnpm cuenta "Nombre Apellido" correo@empresa.com
```

Sale un enlace. Ábrelo, pon una clave de 8 letras o más y ya estás dentro. El enlace vale 72 horas y se usa una sola vez. Esa primera cuenta es de **Administrador**.

Hay tres clases de cuenta:

| Cuenta | Qué puede |
| --- | --- |
| **Administrador** | Todo, y además dar y quitar accesos a la gente de Electsun. |
| **Oficina** | Todo lo demás: agenda, clientes, cotizaciones, contratos, cobros, validar visitas y dar acceso a los clientes. De un técnico cambia la zona, el teléfono, el horario y sus sistemas. |
| **Técnico** | Lo de sus visitas y sus sistemas, sin precios. |

- Las demás cuentas las crea un administrador **desde la app**: los técnicos en **Técnicos**, la oficina y otros administradores en **Ajustes**. A cada uno se le manda su enlace. Conviene tener **dos administradores** por lo menos.
- En la ficha de cada cuenta, un administrador cambia cuál es. Nadie se cambia la suya, y siempre queda al menos un administrador con acceso.
- ¿Alguien perdió la clave? Un administrador le manda un enlace desde **Ajustes** (o desde **Técnicos**).
- ¿Se quedaron fuera todos los administradores? La misma orden con el correo de uno le hace un enlace nuevo. Con el correo de alguien de oficina también hace un enlace, pero la cuenta sigue siendo de oficina; para tener otro administrador, usa un correo nuevo.

Con la base embebida (sin Docker), `pnpm cuenta` solo funciona con el programa apagado.

## 5. Que esté siempre en marcha

```sh
mkdir -p ~/.config/systemd/user
cp scripts/systemd/electsun-api.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now electsun-api
loginctl enable-linger
```

El archivo supone que el programa está en `~/Proyectos/electsun-home` y Node en `/usr/bin/node`. Si no (`command -v node` lo dice), corrige esas dos líneas antes de activarlo.

Para abrirla desde los teléfonos, con candado (https):

```sh
tailscale serve status                                        # para ver qué puertos ya están ocupados
sudo tailscale serve --bg --https=8443 http://127.0.0.1:8090  # 8443 u otro libre
```

Contesta con la dirección (`https://equipo.red.ts.net:8443`). Ponla en `URL_APP=` y reinicia:

```sh
systemctl --user restart electsun-api
```

Solo la ven los equipos de vuestra red de Tailscale. Sin https no se puede copiar el enlace con un botón, ni usar la cámara, ni abrir la app sin señal.

### O en internet, con un túnel de Cloudflare

Para que se abra desde cualquier teléfono sin instalar Tailscale. La página queda a la vista de todos, pero solo entra quien tenga cuenta y clave. No hace falta abrir puertos ni poner otro servidor delante.

1. En Cloudflare, un túnel nuevo que lleve el nombre elegido (`app.tudominio.com`) a `http://127.0.0.1:8090`, y su registro DNS.
2. `cloudflared` en este mismo equipo y **en su misma red** (con Docker, `--network host`): si no, para la app todos llegan desde la misma dirección y el tope de intentos de clave es de todos a la vez.
3. `URL_APP=https://app.tudominio.com` y `MODO_DEMO=` vacío. Con eso, lo que entre por `http://` pasa solo a https.
4. A cada Electsun Link, `API_URL=https://app.tudominio.com/api`: manda lo que lee a esa misma dirección (`wss://…/mqtt`), sin abrir otro puerto.

Para enseñarla en internet con los datos de ejemplo, `pnpm demo` con `DEMO_CON_CLAVE=1`: la flota inventada sigue viva, pero no hay botón de entrar sin clave.

### En la pantalla de inicio del teléfono

- **iPhone:** ábrela en Safari, Compartir, «Añadir a pantalla de inicio».
- **Android:** ábrela en Chrome, menú de los tres puntos, «Añadir a pantalla de inicio» o «Instalar aplicación».

Queda con el icono de Electsun y abre a pantalla completa. En Android, sin https queda como acceso directo y puede abrirse con la barra de Chrome. La primera vez hay que entrar de nuevo.

## 6. Copias de cada noche

```sh
cp scripts/systemd/electsun-copia.* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now electsun-copia.timer
```

Cómo recuperar una y dónde guardarlas: [copias.md](copias.md). Guarda aparte el archivo `.env`, y las copias en otro disco. Con la base embebida esta copia nocturna no sirve: apaga el programa, haz `pnpm copia` y vuelve a encenderlo.

## Si se reinicia el equipo

Con los pasos 5 y 6 hechos no hay que hacer nada: el programa arranca solo, la dirección de Tailscale se conserva y la base vuelve con Docker (comprueba una vez que Docker arranca con el equipo: `sudo systemctl enable docker`).

Para ver que está bien:

```sh
systemctl --user status electsun-api          # debe decir «active (running)»
journalctl --user -u electsun-api -n 30       # los últimos mensajes
```

## Empezar limpio, sin mezclar con la demostración

La demostración (`pnpm demo`) usa su propia base y su propia carpeta: no hace falta borrar nada. Pero si en este equipo ya se probó algo sobre la base de verdad (se sembró o se crearon cuentas de prueba), **no la borres**: empieza en otra.

- Con Docker: crea una base nueva y apúntala en `.env`, con la clave que está en `BD_CLAVE` (al final del archivo).

  ```sh
  docker compose exec bd createdb -U electsun electsun_real
  ```

  ```
  DATABASE_URL=postgres://electsun:LA_CLAVE@127.0.0.1:5432/electsun_real
  DATOS_DIR=./datos-reales
  ```

- Sin Docker: basta con `DATOS_DIR=./datos-reales`.

Después, otra vez el punto 4.

## Si algo falla

- **El enlace dice que ya no sirve:** venció o ya se usó. Pide otro.
- **La página no carga desde el teléfono:** Tailscale encendido en el teléfono, y la dirección igual que `URL_APP`.
- **«Falta URL_APP»** al crear una cuenta: el enlace solo abriría en el propio equipo. Pon la dirección en `.env` y repite la orden.
- **El puerto está ocupado:** cambia `API_PUERTO` o `MQTT_PUERTO` en `.env`.

## Comprobarlo entero (quien mantiene el programa)

Con una base vacía y la API en marcha, el enlace de `pnpm cuenta` se le puede dar a un recorrido automático que crea un técnico, un cliente, un sistema y una visita inventados:

```sh
node apps/web/herramientas/recorrido-equipo.mjs "<enlace>"
```

Nunca sobre la base de verdad: deja esos datos dentro.
