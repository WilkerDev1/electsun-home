# Estado

26 de diciembre de 2026, 4:45 am.

| Pieza | Estado |
| --- | --- |
| Contratos, API, emulador, laboratorio RS485, perfiles, Link | Hechos y con pruebas. Nada probado en un inversor real |
| Diseño, tokens, entrada e inicio del cliente, con la casa 3D definitiva | Hechos. Auditoría de interfaz 1 corregida (commit bc57dec) |
| Edificio «casa» | Terminado y aprobado (`packages/escenas/salida/casa`) |
| Auditorías 1 (interna y de interfaz) | Hechas (`docs/auditorias/01-*`). C1 interno corregido |
| Correcciones de Link, perfiles, laboratorio y emulador | Hechas y con pruebas (commit c42c4de) |
| Contrato con `Situacion` | En ese mismo commit. La app ya lo usa; la API aún no compila con él. Nada de esto está subido a GitHub hasta que lo haga |
| En curso | Correcciones de la API y `pnpm demo`; los otros cinco edificios; pantallas del cliente; pantallas del técnico y del administrador |

Si la Legion se reinició a mitad: `git status` muestra el trabajo sin subir de cada agente; mirar si quedó abierta una sesión de Colab (`colab sessions`) y retomar cada hilo delegado.

Lo siguiente, por orden:

1. Revisar y subir las cuatro tareas en curso.
2. Contarle al agente de 3D que `pnpm --filter @electsun/app escenas` importa cada edificio terminado, y probarlo.
3. Interfaz del emulador.
4. Integración con `pnpm demo`, enlace por Tailscale y segunda ronda de auditorías.
5. Tras el reinicio de la Legion: `id` debe mostrar `uucp` y `docker`; `pnpm lab puertos` con el adaptador.
