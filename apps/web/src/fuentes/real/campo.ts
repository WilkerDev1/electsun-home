/**
 * Lo anotado en la visita fuera de la hoja: notas, letra, marcas, piezas, propuestas, corte, firma y por dónde iba. En la cola va plano, un dato por clave
 * (`notas.tablero`, `corte.abierto.dc`, `firma`), igual que lo guarda el servidor: así lo último de cada dato pisa a lo anterior y lo demás no se toca.
 */
import type { Api } from '@electsun/contratos'

/** Nulo quita ese dato. */
export type Datos = Record<string, unknown>
export const SIN_CAMPO: Api.CampoVisita = { paso: null, corte: { previo: {}, abierto: {}, cerrado: {}, seguro: {}, pruebas: {}, esperaMin: null, apagado: null }, notas: {}, manos: {}, marcas: {}, piezas: {}, propuestas: {}, firma: null, cuando: {}, ocupa: 0, tope: 0 }
const SUELTOS = new Set(['paso', 'firma', 'corte.esperaMin', 'corte.apagado'])
type Caja = Record<string, unknown>
/** Una copia con ese dato puesto. `quita`: el nulo borra la clave; si no, se queda, que es como se le dice al servidor. */
function con(o: Caja, clave: string, v: unknown, quita: boolean): Caja {
  const i = SUELTOS.has(clave) ? clave.lastIndexOf('.') : clave.indexOf('.'), d = i < 0 ? clave : clave.slice(0, i), r = clave.slice(i + 1)
  if (i < 0) return { ...o, [clave]: v }
  if (d === 'corte' && !SUELTOS.has(clave)) return { ...o, corte: con((o.corte ?? {}) as Caja, r, v, quita) }
  const q: Caja = { ...((o[d] ?? {}) as Caja) }; if (v === null && quita && !SUELTOS.has(clave)) delete q[r]; else q[r] = v
  return { ...o, [d]: q }
}
/** Como lo pide la API. */
export const entradaDe = (datos: Datos, hecho: string): Api.EntradaCampoVisita => Object.entries(datos).reduce<Caja>((o, [k, v]) => con(o, k, v, false), { hecho }) as Api.EntradaCampoVisita
/** Lo guardado con esto encima. Lo que ya tenga algo más nuevo se queda como está, igual que en el servidor. */
export function junta(c: Api.CampoVisita, datos: Datos, hecho: string): Api.CampoVisita {
  const T = Date.parse(hecho), L = Object.entries(datos).filter(([k]) => !(Date.parse(c.cuando?.[k] ?? '') > T)), cuando = { ...c.cuando }; for (const [k] of L) cuando[k] = hecho
  return { ...L.reduce<Caja>((o, [k, v]) => con(o, k, v, true), c as unknown as Caja), cuando } as unknown as Api.CampoVisita
}
/** Las marcas de una foto, con el nombre que le puso el servidor. */
export const conNombres = (datos: Datos, alli: (id: string) => string): Datos => Object.fromEntries(Object.entries(datos).map(([k, v]) => [k.startsWith('marcas.') ? `marcas.${alli(k.slice(7))}` : k, v]))
/** Sin esas claves; nulo si no queda nada. */
export function sinClaves(datos: Datos, fuera: (k: string) => boolean): Datos | null { const L = Object.entries(datos).filter(([k]) => !fuera(k)); return L.length ? Object.fromEntries(L) : null }
