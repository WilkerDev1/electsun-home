import { type Cifra, potencia } from '@/formato'
import type { Detalle } from './datos'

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
export const DENTRO: Record<keyof Detalle['inversor']['perdidas'], string> = { conversion: 'Al convertir', seguidor: 'Al ajustar los paneles', propio: 'Lo que gasta él', bateria: 'En la batería' }

/** La energía que podría salir y no sale: porque sobra, o porque el inversor no tiene a dónde mandarla. */
export const sinDestino = (d: Detalle) => (d.inversor.comprobando !== null ? 'Espera a la red' : !d.red.presente && !d.bateria ? 'Parado sin la calle' : 'Nadie necesita más')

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
  if (sol.directaNormal < 120) return 'Luz de nubes'
  const f = s.directa / sol.directaNormal
  return f > 0.82 ? 'Le da de frente' : f > 0.45 ? 'Le da de lado' : f > 0.12 ? 'Casi de canto' : 'El sol está detrás'
}

export const FALLAS: Record<Falla, { nombre: string; detalle: string }> = {
  string_caido: { nombre: 'Soltar un string', detalle: 'Como un conector flojo en el techo' },
  panel_sucio: { nombre: 'Ensuciar los paneles', detalle: 'Un año sin lavarlos' },
  aislamiento: { nombre: 'Fuga a tierra', detalle: 'El inversor se para por seguridad' },
  sobretemperatura: { nombre: 'Recalentar el inversor', detalle: 'Al calentarse, da menos' },
  bms_sin_comunicacion: { nombre: 'Callar la batería', detalle: 'El inversor deja de usarla' },
}
export const ORDEN_FALLAS = Object.keys(FALLAS) as Falla[]

export function estadoInversor(d: Detalle): string {
  const i = d.inversor
  if (!i.encendido) return 'Dormido'
  if (d.fallas.includes('aislamiento')) return 'Parado por la fuga'
  if (i.comprobando !== null) return 'Comprobando la red'
  if (i.limite < i.nominal * 0.98) return 'Se frena por el calor'
  return { espera: 'En espera', comprobando: 'Comprobando la red', en_red: 'Trabajando', autoconsumo: 'Trabajando', cargando: 'Trabajando', descargando: 'Trabajando', respaldo: 'Solo, sin la calle', aislado: 'Solo, sin la calle', falla: 'En falla', actualizando: 'Actualizándose' }[i.estado] ?? 'Trabajando'
}
/** Cuando no hay rendimiento que enseñar: qué hace y por qué, en dos líneas. */
export function parado(d: Detalle): readonly [string, string] {
  const e = estadoInversor(d)
  return e === 'Dormido' ? [e, 'hasta que salga el sol'] : e === 'Parado por la fuga' ? ['Parado', 'por la fuga'] : e === 'Comprobando la red' ? ['Esperando', 'comprueba la red'] : e === 'En espera' ? [e, d.red.presente ? 'nada que mover' : 'sin la calle'] : [e, '']
}
export const haceCalle = (d: Detalle) => (!d.red.presente ? 'se fue la luz' : d.red.potencia >= 5 ? 'comprando' : d.red.potencia <= -5 ? 'mandando' : 'sin uso')
export const haceBateria = (d: Detalle) => { const b = d.bateria; return !b ? '' : !b.comunica ? 'no contesta' : b.potencia >= 5 ? 'dando luz' : b.potencia <= -5 ? 'cargando' : 'en reposo' }

/** ¿Hay algo que devolver a la normalidad? */
export const tocada = (d: Detalle) => d.mandos.redCortada || d.mandos.nubes !== null || d.fallas.length > 0 || d.casa.aparatos.some((a) => a.mano !== null)
