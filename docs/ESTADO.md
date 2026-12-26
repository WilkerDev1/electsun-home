# Estado

26 de diciembre de 2026, 3:30 am.

| Pieza | Estado |
| --- | --- |
| Contratos, API, emulador, laboratorio RS485, perfiles, Link | Hechos y con pruebas. Nada probado en un inversor real |
| Diseño, tokens, entrada e inicio del cliente | Hechos |
| Edificio «casa» | Terminado y aprobado (`packages/escenas/salida/casa`) |
| Auditorías 1 (interna y de interfaz) | En curso; escriben en `docs/auditorias/` |

Después del reinicio de la Legion, por orden:

1. Comprobar permisos: `id` debe mostrar `uucp` y `docker`; `pnpm lab puertos` con el adaptador.
2. Relanzar las auditorías si se cortaron. Corregir lo que encuentren.
3. Terminar villa, edificio, comercio, fábrica y finca. Integrar «casa» en la app.
4. Pantallas de cliente, técnico y administrador. Vinculación por QR, USB, Wi-Fi y Bluetooth.
5. Al servidor le falta: equipos al cerrar una visita, marcar «averiado», nubosidad, «hay luz de la calle» como dato y la duración estimada de la batería.
6. Interfaz del emulador.
7. Integración, enlace por Tailscale y segunda ronda de auditorías.
