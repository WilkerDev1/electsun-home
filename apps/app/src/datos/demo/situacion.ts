import type { Api } from '@electsun/contratos'
import { horaDe, RUIDO_W } from '@/formato'

/**
 * Las mismas reglas que el servidor (`apps/api/src/dominio/situacion.ts`), en pequeño: una decisión, y de ella salen frase, tono,
 * luces y alerta. `test/situacion.test.ts` compara las dos caso por caso; si el servidor cambia una regla, la prueba lo dice.
 */
export interface Medida { pv: number | null; carga: number | null; red: number | null; bateria: number | null; soc: number | null }
const BAJO = 20, MINIMO = 10

/** « hasta las 3:10 am», de diez en diez porque es una estimación. */
export function hastaCuando(min: number | null, minuto: number): string {
  if (!min) return ''
  if (min > 720) return ' por muchas horas'
  const h = horaDe(Math.round((minuto + min) / 10) * 10)
  return ` hasta ${h.startsWith('1:') ? 'la' : 'las'} ${h}`
}

export interface Contexto { tipo: Api.TipoSistema; sinLuz: boolean; bateriaKwh: number; nube: number | null; /** Hora local, para decir hasta cuándo alcanza. */ minuto: number; falla?: boolean; averiado?: boolean; alertas?: { apagon?: string; baja?: string; falla?: string } }
export function situar(m: Medida, o: Contexto): Api.Situacion {
  const conBateria = o.bateriaKwh > 0, isla = o.tipo === 'aislado' || o.sinLuz, id = o.alertas ?? {}
  const bat = m.bateria ?? 0, pv = m.pv ?? 0, red = m.red ?? 0, hay = (w: number) => w > RUIDO_W
  const agotada = conBateria && isla && m.soc !== null && m.soc <= MINIMO + 1 && !hay(pv), apagada = (o.sinLuz && !conBateria) || agotada
  const fuentes = ([['sol', Math.min(pv, m.carga ?? Infinity)], ['bateria', bat], ['calle', isla ? 0 : red]] as const).filter(([, w]) => hay(w)).sort((a, b) => b[1] - a[1]).map(([k]) => k)
  const neta = (m.carga ?? 0) - pv
  const r: Api.Situacion = {
    frase: '', tono: 'bien', calle: o.tipo === 'aislado' ? 'no_tiene' : o.sinLuz ? 'sin_luz' : 'con_luz', casa: apagada ? 'apagada' : 'encendida', fuentes: apagada ? [] : fuentes,
    bateria: !conBateria ? 'no_tiene' : m.bateria === null ? 'sin_dato' : hay(-bat) ? 'cargando' : hay(bat) ? 'en_uso' : 'en_reposo',
    autonomiaMin: conBateria && isla && !apagada && hay(neta) && m.soc !== null ? Math.round((((Math.max(0, m.soc - MINIMO) / 100) * o.bateriaKwh * 1000) / neta) * 60) : null,
    nubosidad: hay(pv) && !apagada ? o.nube : null, alertaId: null,
  }
  const di = (frase: string, tono: Api.Situacion['tono'] = 'bien', alertaId?: string): Api.Situacion => ({ ...r, frase, tono, alertaId: alertaId ?? null }), hasta = hastaCuando(r.autonomiaMin, o.minuto)
  if (o.falla) return di('El inversor reporta una falla. Escríbenos', 'urgente', id.falla)
  if (o.averiado) return di('Tu sistema está averiado. Ya lo sabemos', 'urgente')
  if (agotada) return di(o.sinLuz ? 'Se fue la luz y no queda batería' : 'Se acabó la batería', 'urgente', id.baja ?? id.apagon)
  if (conBateria && isla && m.soc !== null && m.soc <= BAJO && !hay(-bat)) return di(`${o.sinLuz ? 'Se fue la luz y queda' : 'Queda'} poca batería${hasta && `: te alcanza${hasta}`}`, 'urgente', id.baja ?? id.apagon)
  const sol = r.fuentes.includes('sol'), bateria = r.fuentes.includes('bateria'), calle = r.fuentes.includes('calle')
  if (o.sinLuz) return di(`Se fue la luz. ${apagada ? 'Tu casa está sin energía' : sol && bateria ? `Vas con el sol y la batería${hasta}` : bateria ? `Vas con la batería${hasta}` : sol ? 'Tu casa sigue con el sol' : 'Tu casa sigue con energía'}`, 'aviso', id.apagon)
  if (red < -150) return di(hay(pv) ? 'El sol cubre tu casa y sobra' : 'Le mandas luz a la calle')
  if (bat < -150 && !calle && hay(pv)) return di('El sol cubre tu casa y carga la batería')
  if (bat < -150 && calle && !hay(pv)) return di('Cargando la batería con la luz de la calle')
  if (sol && bateria) return di('El sol y la batería mueven tu casa')
  if (bateria) return di(calle ? 'Tu casa va con la batería y la calle' : `Tu casa va con la batería${o.tipo === 'aislado' ? hasta : ''}`)
  if (sol) return di(calle ? 'Tu casa va con el sol y la calle' : 'Tu casa va con el sol')
  return di(calle ? 'Tu casa va con la luz de la calle' : 'Todo tranquilo')
}
export const sinDatos = (frase: string, tipo: Api.TipoSistema, conBateria: boolean, alertaId: string | null): Api.Situacion =>
  ({ frase, tono: 'sin_datos', calle: tipo === 'aislado' ? 'no_tiene' : 'sin_dato', casa: 'sin_dato', fuentes: [], bateria: conBateria ? 'sin_dato' : 'no_tiene', autonomiaMin: null, nubosidad: null, alertaId })
export const dePunto = ({ frase, tono, calle, casa, bateria }: Api.Situacion): NonNullable<Api.Punto['situacion']> => ({ frase, tono, calle, casa, bateria })
