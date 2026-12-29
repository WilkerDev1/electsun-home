/** Dónde se dejó la raya. Las gráficas que mueven la misma la comparten: al salir el ratón de cualquiera, vuelve ahí. */
const puestas = new WeakMap<object, { h: number | null }>()
export const puestaDe = (raya: object) => { let q = puestas.get(raya); if (!q) puestas.set(raya, q = { h: null }); return q }
