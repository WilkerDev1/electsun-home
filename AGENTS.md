# Electsun Home

App y portal para clientes y técnicos de Electsun, con monitoreo propio de inversores. El plan completo está en `docs/PLAN.md`: léelo antes de empezar.

## Reglas

- **Inversores reales: solo lectura.** Ningún código envía funciones de escritura Modbus (05, 06, 0F, 10, 16, 17) a un equipo real. El bloqueo va en el código y tiene prueba.
- **Nada de datos reales de clientes** en el repo, las pruebas ni los ejemplos: nombres, direcciones o números de serie.
- Los mapas de registros viven en `packages/profiles` como datos. Cada registro indica su fuente y si está verificado con un equipo real o solo documentado.
- Un valor sin leer se muestra como ausente, nunca como cero ni inventado.
- Interfaz en español, con el mínimo de texto. Revisa capturas de día y de noche, en móvil y escritorio, antes de dar una pantalla por buena.
- Antes de copiar código ajeno, comprueba la licencia y anótala en `docs/investigacion/`. No incorporar GPL o AGPL al producto sin consultarlo.
- Decisiones técnicas: elígelas tú, con preferencia por librerías mantenidas y de licencia permisiva. Consulta solo gasto, despliegue público, claves o cambios de alcance.
- Sin secretos en git. Usa `.env` y mantén `.env.example`.

## Máquina

El trabajo se hace en la Legion Go. Sus límites de memoria y rutas están en la sección 9 del plan. Los materiales de referencia que no van a git están en `~/Proyectos/electsun-home-material`.

## Review guidelines

Escribe los comentarios en español, cortos y con el caso concreto que falla. Marca como P1 cualquiera de estos:

- Algo que pueda escribir en un inversor: función Modbus distinta de 03 y 04, o un camino que se salte el bloqueo.
- Un dato que le llega a quien no debe: el cliente ve notas internas, averías descartadas o lo de otro cliente; el técnico ve precios. Vale lo que manda la API, aunque la pantalla no lo pinte.
- Un secreto, o datos de personas, direcciones o números de serie que parezcan reales. En los ejemplos, los teléfonos son 809-555-01xx.
- Un valor sin leer que se muestra o se suma como cero, o uno deducido sin su «≈».
- Dinero: pesos y dólares sumados, un cobro duplicado o apuntado solo sin que nadie lo encienda.
- Los pasos para cortar la corriente enseñados mientras `REVISADO` (`apps/web/src/datos/corte.ts`) esté vacío.
- Migraciones fuera de orden, con fecha futura o que pierdan datos: en la base hay lecturas reales que no se pueden repetir.

También interesa: visitas y cambios que se pierden o se pisan al volver la señal, horas en la zona equivocada (el servidor va en UTC y la app en `America/Santo_Domingo`), y consultas o pantallas que no aguantan cientos de paneles o de sistemas. No comentes estilo, formato ni `docs/rediseno/prototipo`, que es un prototipo.
