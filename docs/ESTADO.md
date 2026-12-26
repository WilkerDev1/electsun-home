# Estado

26 de diciembre de 2026, 5:35 am.

| Pieza | Estado |
| --- | --- |
| Contratos, API, emulador, laboratorio RS485, perfiles, Link | Hechos y con pruebas. Nada probado en un inversor real |
| Diseño, tokens, entrada e inicio del cliente, con la casa 3D definitiva | Hechos. Auditoría de interfaz 1 corregida (commit bc57dec) |
| Edificio «casa» | Terminado y aprobado (`packages/escenas/salida/casa`) |
| Auditorías 1 (interna y de interfaz) | Hechas (`docs/auditorias/01-*`). C1 interno corregido |
| Correcciones de Link, perfiles, laboratorio y emulador | Hechas y con pruebas (commit c42c4de) |
| API: situación única y correcciones de la auditoría interna 1 | Hechas (ab197b3, ya en GitHub). `pnpm demo --sin-web --comprobar` arranca las tres casas con PostgreSQL |
| Vincular sin segunda búsqueda; reparto y minutos sin luz por punto | Hecho (71250e9, solo en local hasta que la app lo use) |
| Pantallas del cliente y `/vincular` | Hechas; segunda vuelta en curso |
| En curso | Segunda vuelta del cliente; pantallas del técnico y del administrador; los otros cinco edificios; consola del emulador |

Si la Legion se reinició a mitad: `git status` muestra el trabajo sin subir de cada agente; mirar si quedó abierta una sesión de Colab (`colab sessions`) y retomar cada hilo delegado.

Lo siguiente, por orden:

1. Revisar y subir las cuatro tareas en curso.
2. Contarle al agente de 3D que `pnpm --filter @electsun/app escenas` importa cada edificio terminado, y probarlo.
3. Integración con `pnpm demo`, enlace por Tailscale y segunda ronda de auditorías.
4. Tras el reinicio de la Legion: `id` debe mostrar `uucp` y `docker`; `pnpm lab puertos` con el adaptador.
