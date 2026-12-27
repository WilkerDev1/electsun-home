# Copias de seguridad

Una copia es **un solo archivo** con la base de datos, las fotos, los documentos y las fotos de «Problemas». Lleva datos de clientes: no se manda por correo ni por WhatsApp.

## Hacerla

En la carpeta del programa:

```sh
pnpm copia
```

Queda en `electsun-copias`, dentro de la carpeta personal, con la fecha y la hora en el nombre: `electsun-2026-12-26_033000.tar.gz`. Para guardarlas en otro sitio, se escribe en `.env` la línea `COPIAS_DIR=/ruta/de/la/carpeta`. Se conservan las de los últimos 7 días y las de las últimas 4 semanas; las demás se borran solas.

Si dice **ATENCIÓN**, la copia está hecha pero algo falta o está dañado: avisa a quien mantiene el programa. Ese día no se borra ninguna copia vieja.

## Guardar aparte

- **El archivo `.env`** (las claves). No va dentro de la copia: guárdalo en un gestor de contraseñas o en un sitio seguro.
- **Las copias, en otro equipo o disco.** Si se estropea este equipo, las que estén aquí se pierden con él.

## Recuperar

1. **Apaga la API** (el programa que atiende a la app).
2. En un equipo nuevo: instala el programa, pon el `.env` guardado y, si usa PostgreSQL, ejecuta `pnpm base`.
3. Ejecuta, con el nombre de la copia que quieras:

```sh
pnpm copia:restaurar ~/electsun-copias/electsun-2026-12-26_033000.tar.gz
```

Después de recuperar, **todos tienen que volver a entrar** y los enlaces para poner la clave hay que mandarlos otra vez; los Link instalados siguen conectando solos. Las cuentas y claves son las del día de la copia: revisa a quién se le quitó el acceso desde entonces.

Con `--con-sesiones` nadie sale de su cuenta. Es para pasar de un servidor a otro con una copia de hace minutos ([relevo.md](relevo.md)); con una vieja volverían a valer sesiones que alguien cerró.

Antes de tocar nada comprueba que la copia esté entera. Si ya hay datos, se niega. Para reemplazarlos, añade `--encima` al final: primero guarda lo que hay en un archivo `electsun-antes-de-restaurar-…`, que nunca se borra solo.

## Que se haga sola cada noche

Sin activar de fábrica. Con el programa en `~/Proyectos/electsun-home`:

```sh
cp scripts/systemd/electsun-copia.* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now electsun-copia.timer
loginctl enable-linger     # para que funcione sin tener la sesión abierta
```

Se ve cómo fue la última con `systemctl --user status electsun-copia`.

**Con la base embebida** (sin PostgreSQL), la API tiene que estar apagada para copiar, así que la copia nocturna no sirve mientras esté en marcha. Y una copia solo se recupera en el mismo tipo de base en que se hizo.
