# Lo que ya existe debajo de las pantallas

Para quien construya el diseño nuevo en `apps/app`. Está probado (red cortada, sesión vencida, otra cuenta en el mismo teléfono): se conserva y se usa, no se reescribe.

## Sesión y trabajo sin señal (`src/datos/`)
- `useSesion()`: `usuario`, `vencida`, `bloqueada`, `pideClave`, `pedirClave`, `ahoraNo`, `reentrar(clave)`, `entrar`, `entrarDemo`, `salir`, `volverAEntrar` (otra cuenta). Se sale siempre con `salir()`: borra las copias del teléfono y deja pendiente el cierre en el servidor si no hay red.
- `useCola()`: `pendientes`, `rechazos`, `enviando`, `sinInternet`, `vencida`, `sinDisco`, y `olvidarRechazos()`. `useVisitaActiva(id).guardado` da lo mismo para una visita.
- `useAvisoGuardado()`: el aviso ya redactado, con su acción. Tiene que verse en algún sitio de todas las pantallas del técnico.
- Antes de salir con `pendientes`, avisar de que se quedan en el teléfono hasta que esa persona vuelva a entrar.
- Con la sesión vencida se pide la clave sobre la misma pantalla (`src/ui/PedirClave.tsx` es lo mínimo). Con `bloqueada` no se enseña nada detrás.
- `useLecturaVisita(visita, sistema, huecos, responder)`: `lectura`, `releer`, `releyendo`. Las reglas están en `src/datos/lectura.ts`.
- Toda medida obligatoria, también las repetidas, ofrece «No se pudo medir» (`{ noMedido: motivo }`). Nunca se pide escribir un 0.
- `correoAjeno(error)`: el mensaje para el campo del correo. `borradorDe('alta', usuario.id)`: `leer`, `guardar`, `borrar`.

## Otras piezas sin aspecto propio
- `Tocable` con `href` (`src/ui/base.tsx`): en web es un enlace de verdad.
- `useSoporte()` (`src/pantallas/cliente/Soporte.tsx`): `/soporte`, luego lo guardado, luego `EXPO_PUBLIC_WHATSAPP`.
- `ui/renglon.ts` (qué se dice en cada situación), `pantallas/comun/sol.ts` (a dónde fue el sol), `pantallas/comun/informe.ts`, `formato.ts`.
- `escena/lienzo.ts` y `escena/paquete.ts`: la casa 3D; el detalle de los equipos se carga al acercarse.
- `herramientas/recorrido.mjs`: teclado, foco, toque de 44 px, movimiento reducido y nada dibujándose en reposo. Con el diseño nuevo, los flujos de la casa sí pueden moverse siempre, si se paran fuera de pantalla, con la pestaña oculta, sin potencia y con movimiento reducido: hay que cambiar esa comprobación. Guiones sin señal: `~/Proyectos/electsun-home-material/pruebas-sin-senal/LEEME.md`.

## Pendiente de la demostración en memoria, al cerrar la tanda de la API
- `test/demo.test.ts` debe excluir las rutas de `PorAdoptar`.
- `src/datos/demo/salud.ts`: «Todo en orden» sin punto.
- Copiar la regla nueva del servidor: una correctiva no mueve el calendario de mantenimiento.
- `z.config({ jitless: true })` en la app, para que Zod no pruebe `eval`.
