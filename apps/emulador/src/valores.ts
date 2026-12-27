import type { Alarma, Foto, Planta } from './planta.ts'
import { comoXts } from './xts.ts'

export type Valores = Map<string, number | string | undefined>

/** Lo que mide el inversor, con las claves del contrato. `undefined` = el equipo no tiene el dato. */
export function valores(p: Planta): Valores {
  const { estado: e, foto: f, config: c, ficha } = p
  const v: Valores = new Map()
  const pon = (clave: string, x: number | string | undefined) => v.set(clave, x)
  const isla = f.respaldoW > 0 && !e.conectado
  const calla = f.bateriaMuda
  const { hoy, total } = e.publicado ?? e
  const delBms = <T>(x: T) => (calla ? undefined : x)

  pon('pv.potencia', f.pvW)
  f.pv.forEach((s, k) => {
    pon(`pv.${k + 1}.tension`, s.v); pon(`pv.${k + 1}.corriente`, s.i); pon(`pv.${k + 1}.potencia`, s.p)
    for (const n of [`${k + 1}`, `.${k + 1}`]) {
      pon(`crudo.energia.hoy.pv${n}`, e.hoy.strings[k])
      pon(`crudo.energia.total.pv${n}`, e.total.strings[k])
    }
  })
  if (ficha && e.bateria && f.pila) {
    const b = e.bateria
    pon('bateria.potencia', f.pila.p)
    pon('bateria.tension', f.pila.v)
    pon('bateria.corriente', delBms(f.pila.i))
    pon('bateria.soc', delBms(Math.round(b.soc * 100)))
    pon('bateria.soh', delBms(Math.round(b.soh * 100)))
    pon('bateria.ciclos', delBms(Math.floor(b.ciclos)))
    pon('bateria.temperatura', delBms(b.temperatura))
    pon('bateria.celda.max', delBms(f.pila.celdaMax))
    pon('bateria.celda.min', delBms(f.pila.celdaMin))
    pon('crudo.bateria.bms.soc', delBms(Math.round(b.soc * 100)))
    pon('crudo.bateria.bms.tension', calla ? 0 : f.pila.v)
    pon('crudo.bateria.bms.corriente', calla ? 0 : f.pila.i)
    pon('crudo.bateria.bms.temperatura', delBms(b.temperatura))
    pon('crudo.bateria.celda.temperaturaMax', delBms(b.temperatura + 1))
    pon('crudo.bateria.celda.temperaturaMin', delBms(b.temperatura - 1))
    if (calla && !f.alarmas.has('bms_sin_comunicacion')) pon('bateria.tension', 0) // no está conectada
    pon('config.bateria.capacidad', Math.round(ficha.ah))
    pon('config.bateria.paralelo', c.bateria!.cantidad)
    pon('config.bateria.limiteCargaBms', delBms(f.limites.carga / f.pila.v))
    pon('config.bateria.limiteDescargaBms', delBms(f.limites.descarga / f.pila.v))
    pon('config.bateria.corrienteCarga', Math.round(ficha.iCarga))
    pon('config.bateria.corrienteDescarga', Math.round(ficha.iDescarga))
    pon('config.bateria.socMinimo', c.bateria!.reserva * 100)
    pon('config.bateria.socApagado', c.bateria!.minimo * 100)
    pon('config.bateria.socReinicio', c.bateria!.minimo * 100 + 8)
    pon('config.bateria.socBajo', c.bateria!.reserva * 100)
    pon('config.bateria.profundidadDescargaRed', 100 - c.bateria!.reserva * 100)
    pon('config.bateria.tensionIgualacion', 3.5 * ficha.celdas)
    pon('config.bateria.tensionAbsorcion', 3.5 * ficha.celdas)
    pon('config.bateria.tensionFlotacion', 3.4 * ficha.celdas)
    pon('config.plomo.tensionCarga', 3.5 * ficha.celdas)
    pon('config.plomo.tensionCorte', 2.9 * ficha.celdas)
    pon('config.cargaRed.activa', c.bateria!.cargaRedW > 0 ? 1 : 0)
    pon('config.cargaRed.corriente', Math.round(c.bateria!.cargaRedW / 51.2))
  }
  pon('red.potencia', f.redW)
  pon('crudo.red.ct.potencia', f.redW)
  pon('red.tension', f.red.tension)
  pon('crudo.red.l1l2.tension', f.red.tension)
  pon('red.1.tension', f.red.l1)
  pon('red.2.tension', f.red.l2)
  pon('red.frecuencia', f.red.frecuencia)
  pon('crudo.red.rele', e.conectado ? 1 : 0)
  pon('carga.potencia', f.cargaW)
  pon('respaldo.potencia', isla ? f.respaldoW : 0)
  pon('respaldo.tension', f.respaldoV)
  pon('respaldo.frecuencia', isla ? 60 : f.respaldoV > 0 ? f.red.frecuencia : 0)
  pon('generador.potencia', 0)
  pon('generador.tension', 0)
  pon('inversor.potencia', f.inversorW)
  pon('crudo.inversor.rectificada', Math.max(0, -f.inversorW))
  pon('inversor.temperatura', e.interior)
  pon('inversor.disipador.temperatura', e.disipador)
  pon('inversor.bus.tension', f.inversorW !== 0 || f.pvW > 20 ? Math.max(385, f.red.tension * 1.57, ...f.pv.map((s) => s.v + 8)) : f.red.tension * 1.41)
  for (const x of ['pv', 'carga', 'importada', 'exportada', 'cargaBateria', 'descargaBateria'] as const) {
    if (!ficha && x.endsWith('Bateria')) continue
    pon(`energia.hoy.${x}`, hoy[x])
    pon(`energia.total.${x}`, total[x])
  }
  pon('crudo.energia.hoy.inversor', e.hoy.inversor)
  pon('crudo.energia.hoy.cargaAC', e.hoy.cargaRed)
  pon('crudo.energia.hoy.respaldo', e.hoy.respaldo)

  const { pvPasada: h, picoHoy } = e
  pon('crudo.energia.ayer.pv', h.ayer)
  pon('crudo.energia.mes.pv', h.mes + e.hoy.pv)
  pon('crudo.energia.mesAnterior.pv', h.mesAnterior)
  pon('crudo.energia.anio.pv', h.anio + e.hoy.pv)
  pon('crudo.energia.anioAnterior.pv', h.anioAnterior)
  const amperios = f.red.tension > 0 ? Math.abs(f.inversorW) / f.red.tension : 0
  for (const x of ['1.corriente', '2.corriente', 'corriente']) pon(`crudo.inversor.${x}`, amperios)
  pon('crudo.inversor.potenciaPicoHoy', picoHoy)
  pon('crudo.inversor.potenciaAparente', Math.abs(f.inversorW))
  pon('crudo.inversor.factorPotencia', 1)
  pon('crudo.inversor.eficiencia', f.pvW > 20 && f.inversorW > 0 && !ficha ? f.inversorW / f.pvW * 100 : 0)
  pon('crudo.inversor.aislamiento', f.alarmas.has('aislamiento') ? 0.021 : 2.4) // MΩ
  pon('crudo.inversor.estadoBits.1', { espera: 1, falla: 64, en_red: 6 }[f.estado as string] ?? 0)
  pon('crudo.inversor.estadoBits.2', f.pvW > 0 ? 7 : 5)
  // Medidor en la acometida: corriente positiva al entregar.
  pon('crudo.red.medidor.estado', 1)
  pon('crudo.red.medidor.tipo', 0)
  pon('crudo.red.medidor.tension', f.red.tension)
  pon('crudo.red.medidor.frecuencia', f.red.frecuencia)
  pon('crudo.red.medidor.corriente', f.red.tension > 0 ? -f.redW / f.red.tension : 0)
  pon('crudo.red.ct.corriente', f.red.tension > 0 ? Math.abs(f.redW) / f.red.tension : 0)

  pon('identidad.serie', c.serie)
  pon('identidad.modelo', c.modelo)
  pon('identidad.descripcion', c.modelo)
  pon('identidad.firmware', c.firmware)
  pon('identidad.potenciaNominal', p.asignada)
  pon('identidad.potenciaMaxima', p.nominal)
  pon('identidad.cadenas', c.mppts.length)
  pon('identidad.mppt', c.mppts.length)
  pon('identidad.entradasCc', c.mppts.length)
  if (c.inversor.gemelo === 'weco-xts') comoXts(p, pon)
  for (const [clave, x] of Object.entries(c.registros)) pon(clave, x)
  return v
}

/** Cómo reconocer cada alarma en los textos de un perfil. El apagón no está: lo declara el propio perfil (`asunto`). */
export const TEXTO_ALARMA: Record<Exclude<Alarma, 'red_ausente'>, RegExp> = {
  string_caido: /p[ée]rdida de string|string (perdido|desconectado|anormal)/i,
  aislamiento: /aislamiento/i,
  sobretemperatura: /sobretemperatura|temperatura (del|alta en (el|los)) (disipador|radiador|igbt)|(disipador|igbt|inversor) (demasiado )?caliente/i,
  bms_sin_comunicacion: /comunicaci[oó]n con (el |la )?(bms|bater[ií]a)/i,
  panel_sucio: /panel(es)? suci/i,
  bateria_caliente: /bater[ií]a demasiado caliente|temperatura alta en la bater[ií]a|sobretemperatura de (la )?bater/i,
  celda_floja: /celdas? (desequilibrad|desbalancead|floja)|desequilibrio (de|entre) (las )?celdas/i,
  bateria_baja: /baja tensi[oó]n de bater|bater[ií]a con baja|(capacidad de )?bater[ií]a baja/i,
  sobrecarga: /^sobrecarga$|sobrecarga (de|en) (la )?(salida|respaldo)/i,
}

/** Código de estado de Luxpower: combina de dónde sale y a dónde va la energía. */
export function estadoLux(p: Planta): number {
  const f: Foto = p.foto
  const pv = f.pvW > 30
  const bat = f.pila?.p ?? 0
  if (f.estado === 'falla') return 1
  if (!p.estado.conectado && f.estado !== 'espera') return bat > 50 ? (pv ? 192 : 64) : bat < -50 ? 136 : 128
  if (f.inversorW < 0) return pv ? 40 : 32
  if (bat < -50) return f.inversorW > 0 ? 12 : 8
  if (bat > 50) return pv ? 20 : 16
  return pv ? 4 : 0
}

/** WeCo (Megarevo) sin red: aislado, y dice de dónde sale la energía. */
export function estadoWeco(p: Planta): number | null {
  const f = p.foto
  if (p.estado.conectado || f.estado !== 'respaldo') return null
  const pv = f.pvW > 30
  return !pv ? 35 : (f.pila?.p ?? 0) > 50 ? 36 : 38
}

/** SUN2000: distingue esperar al sol, esperar a la red y las fases del arranque. */
export function estadoHuawei(p: Planta): number {
  const f = p.foto
  if (f.estado === 'falla') return 768
  if (f.estado === 'en_red') return f.inversorW >= f.topeW - 1 ? 514 : 512
  if (f.estado === 'comprobando') return p.estado.comprobado < 25 ? 1 : 256
  return f.sol.elevacion < 0 ? 40960 : f.red.presente ? 2 : 3
}
