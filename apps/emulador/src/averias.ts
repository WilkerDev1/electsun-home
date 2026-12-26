import type { Perfil } from '@electsun/contratos'
import type { Ajustes } from './operacion.ts'
import type { Achaque, Falla, Planta } from './planta.ts'
import { TEXTO_ALARMA } from './valores.ts'

/**
 * Lo que le pasa a la planta cuando el inversor da un código. El registro y el bit salen del perfil; el efecto se deduce de su clase
 * y su gravedad, según el manual: lo crítico del equipo lo para hasta que alguien lo atienda, y lo demás se recupera solo.
 */
export interface Efecto {
  /** Se para, con la luz roja fija. */
  para?: boolean
  /** Lo apagaron a distancia: no es una avería. */
  apagado?: boolean
  /** Hay calle, pero no sirve: el inversor se suelta y da respaldo. Con la tensión (entre líneas) o la frecuencia que la hace mala. */
  malaRed?: { tension?: number; frecuencia?: number }
  /** El aviso no se apaga al arreglarse la causa: dura hasta que vuelve a la calle. */
  hastaVolver?: boolean
  sinCarga?: boolean
  sinDescarga?: boolean
  /** La batería no está: ni se usa ni se sabe de ella. */
  sinBateria?: boolean
  /** Parte de su potencia que puede dar. */
  tope?: number
}
export interface Codigo { codigo: string; texto: string; gravedad: string; clase: string }

/** Los valores son supuestos: lo justo para que el número que se lee explique el aviso. */
export function efectoDe({ texto, gravedad, clase }: Omit<Codigo, 'codigo'>): Efecto {
  const es = (r: RegExp) => r.test(texto)
  if (clase === 'red') {
    // Visto: 130 V y 60 Hz, y el aviso puesto los diez minutos que estuvo suelto.
    if (es(/^red anormal/i)) return { malaRed: {}, hastaVolver: true }
    return { malaRed: es(/tensi[oó]n (media )?de red alta/i) ? { tension: 272 } : es(/tensi[oó]n de red baja/i) ? { tension: 204 } : es(/frecuencia de red alta/i) ? { frecuencia: 60.9 } : es(/frecuencia de red baja/i) ? { frecuencia: 58.9 } : {} }
  }
  if (clase === 'bateria') {
    if (es(/no conectada/i)) return { sinBateria: true }
    if (es(/sobretensi[oó]n/i)) return { sinCarga: true }
    return es(/baja tensi[oó]n|descargar/i) ? { sinDescarga: true } : { sinCarga: true, sinDescarga: true }
  }
  if (es(/apagado a distancia/i)) return { apagado: true }
  if (es(/potencia limitada/i)) return { tope: 0.5 }
  return clase === 'equipo' && gravedad === 'critica' ? { para: true } : {}
}

/** Las averías que la planta sabe tener por dentro. */
const CON_CAUSA = ['string_caido', 'aislamiento', 'sobretemperatura', 'bms_sin_comunicacion'] as const satisfies Falla[]
/** Lo de la batería que puede tener encendido un código sin que nadie lo haya pedido por él: al apagarlo, se quita también. */
const DE_BATERIA = [['celda_floja', TEXTO_ALARMA.celda_floja], ['caliente', TEXTO_ALARMA.bateria_caliente], ['corte', TEXTO_ALARMA.bateria_baja]] as const satisfies [Achaque, RegExp][]

/**
 * Lo que hay que tocar en la planta para que se enciendan o se apaguen esos códigos. Los que tienen causa en ella (un apagón, una fuga,
 * calor…) se provocan por ella; los demás, por lo que le harían.
 */
export function porCodigo(perfil: Perfil, planta: Planta, pedidos: Record<string, boolean>): Ajustes {
  const todos = perfil.registros.flatMap((r) => Object.values(r.bits ?? {})), codigos = new Map<string, Efecto | null>()
  const fallas = new Set(planta.control.fallas), bateria = new Set(planta.control.bateria)
  let redPresente: boolean | undefined
  for (const [codigo, si] of Object.entries(pedidos)) {
    const d = todos.find((x) => x.codigo === codigo)
    if (!d) throw new RangeError(`Este inversor no tiene el código ${codigo}`)
    const causa = CON_CAUSA.find((f) => TEXTO_ALARMA[f].test(d.texto))
    if (d.asunto === 'apagon') redPresente = !si
    else if (causa) { if (si) fallas.add(causa); else fallas.delete(causa) }
    else { codigos.set(codigo, si ? efectoDe(d) : null); if (!si) for (const [a, r] of DE_BATERIA) if (r.test(d.texto)) bateria.delete(a) }
  }
  return { fallas: [...fallas], bateria: [...bateria], codigos, ...(redPresente !== undefined && { redPresente }) }
}
