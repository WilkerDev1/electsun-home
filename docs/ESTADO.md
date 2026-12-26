# Estado

26 de diciembre de 2026, 4:20 am.

| Pieza | Estado |
| --- | --- |
| Contratos, API, emulador, laboratorio RS485, perfiles, Link | Hechos y con pruebas. Nada probado en un inversor real |
| Diseño, tokens, entrada e inicio del cliente | Hechos |
| Edificio «casa» | Terminado y aprobado (`packages/escenas/salida/casa`) |
| Auditorías 1 (interna y de interfaz) | Hechas (`docs/auditorias/01-*`). C1 interno corregido |
| Correcciones de Link, perfiles, laboratorio y emulador | Hechas y con pruebas (commit c42c4de) |
| Contrato con `Situacion` | En ese mismo commit. La API y la app aún no compilan con él: no se sube hasta que lo hagan |
| En curso | Correcciones de la API y de la app; los otros cinco edificios |

Si la Legion se reinició a mitad: `git status` muestra el trabajo sin subir de cada agente; mirar si quedó abierta una sesión de Colab (`colab sessions`) y retomar cada hilo delegado.

Lo siguiente, por orden:

1. Revisar y subir las tres tareas en curso.
2. Pantallas del cliente y del técnico (dos agentes), con las piezas de `/muestrario`.
3. Interfaz del emulador.
4. Integración con `pnpm demo`, enlace por Tailscale y segunda ronda de auditorías.
5. Tras el reinicio de la Legion: `id` debe mostrar `uucp` y `docker`; `pnpm lab puertos` con el adaptador.
