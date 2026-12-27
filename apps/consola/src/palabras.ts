import { type Cifra, potencia } from '@/formato'
import type { Achaque, Detalle, Entrada, Modo } from './datos'
import { QUIETO_W } from './estado'
import type { NombreSigno } from './ui/signos'

type String_ = Detalle['strings'][number]
type Motivo = String_['perdidas'][number]['motivo']
type Falla = Detalle['fallas'][number]

const RUMBOS = ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste']
export const rumbo = (azimut: number) => RUMBOS[Math.round((((azimut % 360) + 360) % 360) / 45) % 8]!

/** Potencias tal cual, también las pequeñas: aquí 40 W sí cuentan. */
export const vatios = (w: number): Cifra => { const a = Math.abs(w); return a >= 950 ? potencia(a, 'kW') : { valor: String(Math.round(a)), unidad: 'W' } }
export const di = (c: Cifra) => (c.unidad === '%' ? `${c.valor}%` : `${c.valor} ${c.unidad}`)

export const PERDIDAS: Record<Motivo, string> = {
  sombra: 'Sombra', suciedad: 'Polvo', cables: 'Cables y edad', temperatura: 'Calor del panel', seguimiento: 'Ajuste del inversor', string_caido: 'Desconectado', aislamiento: 'Parado por la fuga', limite_inversor: 'El inversor no da más', sin_destino: 'Nadie la necesita',
}
export const DENTRO: Record<keyof Detalle['inversor']['perdidas'], string> = { conversion: 'Al convertir', seguidor: 'Al ajustar los paneles', propio: 'Consumo propio', bateria: 'En la batería' }

/** La energía que podría salir y no sale: porque sobra, o porque el inversor no tiene a dónde mandarla. */
export const sinDestino = (d: Detalle) => (d.inversor.estado === 'falla' ? 'Parado por la falla' : d.inversor.comprobando !== null ? 'Espera a la red' : !d.red.presente && !d.bateria ? 'Parado sin red' : 'Nadie necesita más')

/** Por qué da lo que da un string, en dos o tres palabras. */
export function porque(s: String_, d: Detalle): string {
  const { sol } = d
  const de = (m: Motivo) => s.perdidas.find((p) => p.motivo === m)?.w ?? 0, parte = (m: Motivo) => (s.ideal > 0 ? de(m) / s.ideal : 0)
  if (sol.elevacion <= 0 || s.ideal < 1) return 'De noche'
  if (de('string_caido') > 0) return 'Desconectado'
  if (de('aislamiento') > 0) return 'Parado por la fuga'
  const mayor = (['sombra', 'sin_destino', 'limite_inversor', 'suciedad'] as const).map((m) => [m, parte(m)] as const).sort((a, b) => b[1] - a[1])[0]!
  if (mayor[1] > 0.12 && mayor[0] === 'sin_destino') return sinDestino(d)
  if (mayor[1] > 0.12) return { sombra: 'A la sombra', limite_inversor: 'El inversor no da más', suciedad: 'Sucio' }[mayor[0] as 'sombra']
  if (sol.directaNormal < 120) return 'Luz difusa'
  const f = s.directa / sol.directaNormal
  return f > 0.82 ? 'Le da de frente' : f > 0.45 ? 'Le da de lado' : f > 0.12 ? 'Casi de canto' : 'El sol está detrás'
}

/** Lo que le está quitando energía a un string, si es algo más que la hora. */
export const pega = (s: String_, d: Detalle): string | null => { const p = porque(s, d); return /^(De noche|Luz difusa|Le da|Casi|El sol)/.test(p) ? null : p }

export const FALLAS: Record<Falla, { nombre: string; detalle: string; signo: NombreSigno }> = {
  string_caido: { nombre: 'String desconectado', detalle: 'Como un conector flojo en el techo', signo: 'suelta' },
  panel_sucio: { nombre: 'Polvo', detalle: 'Un año sin lavarlos', signo: 'polvo' },
  aislamiento: { nombre: 'Fuga a tierra', detalle: 'El inversor se para por seguridad', signo: 'fuga' },
  sobretemperatura: { nombre: 'Calor', detalle: 'Al calentarse, da menos', signo: 'calor' },
  bms_sin_comunicacion: { nombre: 'Batería sin comunicación', detalle: 'El inversor deja de usarla', signo: 'muda' },
}
export const ORDEN_FALLAS = Object.keys(FALLAS) as Falla[]
export const ACHAQUES: Record<Achaque, { nombre: string; signo: NombreSigno }> = { celda_floja: { nombre: 'Celda desbalanceada', signo: 'floja' }, caliente: { nombre: 'Temperatura alta en la batería', signo: 'caliente' }, corte: { nombre: 'En el corte', signo: 'vacia' } }
export const ORDEN_ACHAQUES = Object.keys(ACHAQUES) as Achaque[]
export const MODOS: Record<Modo, string> = { auto: 'Automático', horario: 'Por horario', bateria: 'Batería primero' }

export const haceCalle = (d: Detalle) => (!d.red.presente ? 'sin red' : d.red.potencia >= 5 ? 'importando' : d.red.potencia <= -5 ? 'exportando' : 'sin uso')
export const haceBateria = (d: Detalle) => { const b = d.bateria; return !b ? '' : !b.comunica ? 'sin comunicación' : b.potencia >= QUIETO_W ? 'entregando' : b.potencia <= -QUIETO_W ? 'cargando' : 'en reposo' }

/** Lo que hace la batería y, si se mueve, cuánto. */
export const bateriaAhora = (d: Detalle) => { const que = haceBateria(d); return que === 'entregando' || que === 'cargando' ? `${que}, ${di(vatios(d.bateria!.potencia))}` : que }

/** Lo que se ha provocado a propósito, sin contar el cielo ni los aparatos, que tienen su propio mando. */
export const averias = (d: Detalle) => d.fallas.length + (d.bateria?.achaques.length ?? 0) + (d.provocados?.length ?? 0) + (d.puerto?.suelto ? 1 : 0) + (d.internet?.cortado ? 1 : 0)
/** ¿Hay algo que devolver a la normalidad? */
export const tocada = (d: Detalle) => d.mandos.redCortada || d.mandos.nubes !== null || averias(d) > 0 || (!!d.modo && d.modo.puesto !== d.modo.deFabrica) || d.casa.aparatos.some((a) => a.mano !== null)

export type { Cifra }
/** Todo lo puesto a mano vuelve a su costumbre; la hora se queda donde está. */
export const normalidad = (d: Detalle): Entrada => ({
  fallas: [], nubes: null, ...(d.mandos.redCortada ? { redPresente: true } : {}), ...(d.internet?.cortado ? { internet: true } : {}),
  ...(d.puerto && (d.puerto.suelto || d.puerto.ruido > 0 || d.puerto.perdidas > 0) ? { cable: { suelto: false, ruido: 0, perdidas: 0 } } : {}),
  ...(d.bateria?.achaques.length ? { bateria: [] } : {}), ...(d.provocados?.length ? { codigos: Object.fromEntries(d.provocados.map((c) => [c, false])) } : {}), ...(d.modo && d.modo.puesto !== d.modo.deFabrica ? { modo: null } : {}),
  aparatos: Object.fromEntries(d.casa.aparatos.filter((a) => a.mano !== null).map((a) => [a.clave, null])),
})
/** «ahora», «hace 4 s». */
export const hace = (iso: string, ahora = Date.now()): string => { const x = haceTanto(iso, ahora); return x === 'ahora' ? x : `hace ${x}` }
/** Hace cuánto, en lo que cabe en una tarjeta. */
export const haceTanto = (iso: string, ahora = Date.now()): string => { const s = Math.max(0, Math.round((ahora - Date.parse(iso)) / 1000)); return s < 2 ? 'ahora' : s < 90 ? `${s} s` : s < 5400 ? `${Math.round(s / 60)} min` : s < 172_800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86_400)} d` }
