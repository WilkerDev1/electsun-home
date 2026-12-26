# Estado

26 de diciembre de 2026, 6:15 am.

| Pieza | Estado |
| --- | --- |
| Contratos, API, emulador, laboratorio RS485, perfiles, Link | Hechos y con pruebas. Nada probado en un inversor real |
| Diseño, tokens, entrada e inicio del cliente, con la casa 3D definitiva | Hechos. Auditoría de interfaz 1 corregida (commit bc57dec) |
| Edificio «casa» | Terminado y aprobado (`packages/escenas/salida/casa`) |
| Auditorías 1 (interna y de interfaz) | Hechas (`docs/auditorias/01-*`). C1 interno corregido |
| Correcciones de Link, perfiles, laboratorio y emulador | Hechas y con pruebas (commit c42c4de) |
| API: situación única y correcciones de la auditoría interna 1 | Hechas (ab197b3, ya en GitHub). `pnpm demo --sin-web --comprobar` arranca las tres casas con PostgreSQL |
| Pantallas del cliente, del técnico y del administrador | Hechas, con segunda vuelta (985f297) |
| Consola visual del emulador (`apps/consola`) | Hecha (cba47b3). http://127.0.0.1:8091, solo en local |
| Integración | `herramientas/integracion.mjs` recorre los tres roles contra el servidor real sin errores. Un apagón emulado llega a la app abierta en 8,6 s (`herramientas/apagon.mjs`) |
| En curso | Edificios 3D: los seis renderizados, falta la entrega del agente e importarlos en la app |

## La demo en marcha

Corre en una copia aparte, `~/.t3/worktrees/electsun-home/demo`, con dos servicios de usuario que no sobreviven a un reinicio: `electsun-demo` y `electsun-demo-tailscale`. Enlace: http://100.70.170.119:8090 (solo Tailscale).

- Ver: `journalctl --user -u electsun-demo -o cat`. Parar: `systemctl --user stop electsun-demo electsun-demo-tailscale`.
- Actualizar: en la copia, `git checkout <commit>`, `pnpm install` y volver a arrancar los servicios (`systemd-run --user`, ver el historial de este archivo) o `pnpm demo`.
- Falta el https (`sudo tailscale serve --bg --https=8443 http://127.0.0.1:8090`), que pide la clave del dueño. Sin él no hay cámara en vivo para el QR.

Si la Legion se reinició a mitad: `git status` muestra el trabajo sin subir de cada agente; mirar si quedó abierta una sesión de Colab (`colab sessions`) y retomar cada hilo delegado.

Lo siguiente, por orden:

1. Revisar y subir las dos tareas en curso e importar los edificios con `pnpm --filter @electsun/app escenas`.
2. Avisar al dueño del reinicio.
3. Segunda ronda de auditorías (interfaz, funciones, interna) contra la demo en marcha.
4. Tras el reinicio de la Legion: `id` debe mostrar `uucp` y `docker`; `pnpm lab puertos` con el adaptador.

## Visto en la demo, para la segunda auditoría

- Lista de sistemas: el inversor de inyección dormido sale como «Sin datos» en ámbar; de noche eso es normal.
- Alta de cliente: el ejemplo «809 000 0000» del teléfono parece un valor ya escrito.
- Ficha del técnico: la caja del inversor en falla lleva borde rojo, y docs/diseno.md no admite bordes de color.
- El texto de las alertas tutea también al técnico (no hay voz de campo).
