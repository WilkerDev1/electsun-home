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
