# API, tanda 41: «Ver como»

Ver un sistema como lo ve su cliente o un técnico. No hay rutas nuevas ni migraciones: es una forma de pedir las de lectura.

## Cómo se pide

`ver-como: cliente:<sistema>` o `ver-como: tecnico:<sistema>`, en la cabecera. Lo que pide un `<img>` o un enlace (fotos, documentos) lo lleva en la dirección: `?ver-como=cliente%3A<sistema>`. La constante es `VER_COMO` (`@electsun/contratos`).

Se comprueba en un solo sitio (`apps/api/src/mirar.ts`, llamado desde `servidor.ts`, también para `/vivo`, fotos, documentos y las rutas públicas).

| Quién pide | Puede pedir |
|---|---|
| Administrador y oficina | `cliente` o `tecnico`, de cualquier sistema |
| Técnico | `cliente`, de un sistema que ya puede ver |
| Cliente | nada |

Lo demás (valor mal escrito, sistema que no existe o no le toca, papel que no puede) es `403 no_puedes_ver_asi`. Nunca se contesta la respuesta normal.

## Qué cambia en las respuestas

- Se contesta a alguien con ese papel y **solo ese sistema**: ni los otros del mismo cliente, ni lo cotizado sin sistema, ni los Links sin vincular.
- Con cualquier cosa que no sea `GET` o `HEAD`: `409 solo_mirar`, antes de leer el cuerpo.
- No se suplanta a nadie: `GET /yo` da el nombre del cliente y `correo: ""`; no se leen ni se tocan sus avisos, preferencias ni `ultimaEntrada`, ni se anota una cotización como entregada. Vale aunque no tenga cuenta.
- El camino desde la parada anterior (`tramo`) llega nulo: nombra una visita de otro sitio.

`Usuario.correo` admite ahora la cadena vacía, solo por esto.

## Un técnico mirando como cliente

Recibe lo que verían los dos. Sale vacío o nulo lo que solo es del cliente:

- cotizaciones, cobros y facturas (rutas, listas, ficha, flota e historial);
- el contrato entero, la tarifa y el costo de la instalación, y con ellos el ahorro en pesos;
- los documentos que no verían los dos (`todos` únicamente).

El aviso de que el contrato está por vencer sí llega: el técnico ya lo recibe hoy y no lleva importes.

## La app

Mirando, la dirección es `/como/<cliente|tecnico>/<sistema>/…`. No se escribe nada en el aparato (copias, preferencias, cola) ni se lee lo guardado de quien está dentro.
