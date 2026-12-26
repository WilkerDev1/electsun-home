/**
 * De los contratos, a la consola solo le hacen falta tablas: con ellas no viene Zod, que pesa más que toda la consola.
 * `LUGAR` es copia de packages/contracts/src/api.ts; test/base.test.ts comprueba que siguen iguales.
 */
export * from '../../../../packages/contracts/src/metricas.ts'
export const Api = {
  LUGAR: {
    casa: { nombre: 'Casa', suyo: 'tu casa', del: 'la casa' }, villa: { nombre: 'Villa', suyo: 'tu villa', del: 'la villa' }, edificio: { nombre: 'Edificio', suyo: 'tu edificio', del: 'el edificio' },
    comercio: { nombre: 'Negocio', suyo: 'tu negocio', del: 'el negocio' }, fabrica: { nombre: 'Fábrica', suyo: 'tu fábrica', del: 'la fábrica' }, finca: { nombre: 'Finca', suyo: 'tu finca', del: 'la finca' },
  },
}
