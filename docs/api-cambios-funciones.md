# Funciones que se encienden y se apagan

Modo de prueba, no arquitectura: cuatro funciones con interruptor en **Ajustes → Funciones en prueba** (solo quien da accesos).
Qué es de cada una se dice en `packages/contracts/src/funciones.ts`, una línea por función. **Sacar una de prueba es borrar su
línea**: queda encendida para siempre.

| Función | Grupo | Qué es |
|---|---|---|
| `cotizaciones` | Negocio | Cotizaciones y lo que cuelga de ellas |
| `cobros` | Negocio | Facturas, cobros y el cobro automático |
| `planes` | Mantenimiento | Planes de cuidado (contratos) y su cuota |
| `hoja` | Mantenimiento | El formulario largo del preventivo |

De fábrica están las cuatro apagadas. `FUNCIONES=todas` (o una lista) las enciende mientras nadie toque el interruptor.
Las visitas, la agenda, las averías, las garantías, los documentos, las solicitudes, los clientes y el Ahorro no se apagan.

## Apagada quiere decir que no está

- Lo que escribe en ella contesta **409 `funcion_apagada`**. Lo que solo la lee contesta vacío, y sus campos se quitan de las demás
  respuestas (`apps/api/src/funciones.ts`, `recorta`).
- No salen sus avisos ni sus canales, ni sus columnas del CSV, ni sus hechos del historial.
- El cobro automático se para. Al volver a encender no apunta de golpe los meses de en medio: quedan «sin apuntar».
- Los datos se guardan enteros. Una hoja empezada antes de apagarla se termina y se sube.
- La app 0.5.0 sigue funcionando: recibe las mismas formas, vacías.

## Cruces

| Cotizaciones | Cobros | Planes | Al aceptar una cotización | Cobro automático |
|---|---|---|---|---|
| sí | sí | sí | Apunta su cobro | Corre |
| sí | sí | no | Apunta su cobro | Parado |
| sí | no | sí o no | Se acepta; queda «sin apuntar» | Parado |
| no | sí o no | sí | No se puede (409) | Corre si hay cobros |
| no | sí o no | no | No se puede (409) | Parado |

Con `hoja` apagada el preventivo usa la hoja corta (solo pide el resumen para el cliente), sea cual sea el resto.

## Rutas

| Ruta | Quién | Qué |
|---|---|---|
| `GET /funciones` | todos | `{ apagadas }` |
| `GET /funciones/ajustes` | quien da accesos | Cada una: encendida, quién la cambió y cuándo, y qué lleva dentro |
| `PUT /funciones` | quien da accesos | `{ funciones, encendida }` |
| `POST /cotizaciones/:id/cobro` | oficina | Apunta el cobro de una aceptada que se quedó sin él; repetirlo devuelve el mismo |

`GET /dinero` trae además `porApuntar`. Los cambios se avisan por el canal en vivo (`event: funciones`).
Migración `0042_funciones`: tabla `funciones_cambios`.
