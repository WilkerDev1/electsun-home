# API 26: las respuestas JSON grandes, comprimidas

Con `Accept-Encoding: br` o `gzip`, las respuestas JSON de 2 KB o más salen comprimidas (brotli calidad 4 o gzip 6, con `zlib` de Node: sin dependencias). El navegador y la app las abren solos: no hay nada que cambiar.

No se comprimen: el vivo (SSE), fotos y documentos, los CSV, los errores ni lo de la sesión (`/sesion`, `/acceso` y los enlaces para entrar).

Medido con los datos de demostración (planta de 13 sistemas):

| Respuesta | Antes | Brotli | Cuesta |
|---|---|---|---|
| `/flota` | 70 KB | 11 KB | 0,4 ms |
| Historia del día | 69 KB | 3 KB | 0,2 ms |
| Historia de la semana | 2 KB | (no se toca) | |
| Historia del mes / año | 6,5 / 3 KB | 1,2 / 0,9 KB | 0,1 ms |
| Curvas por inversor y string, planta mayor | 152 KB | 6 KB | 0,4 ms |
| Ficha, planta mayor | 62 KB | 6 KB | 0,3 ms |
