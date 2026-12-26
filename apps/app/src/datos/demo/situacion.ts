import type { Api } from '@electsun/contratos'
import { horaDe, mayuscula, RUIDO_W, sitio } from '@/formato'

/**
 * Las mismas reglas que el servidor (`apps/api/src/dominio/situacion.ts`), en pequeño: una decisión, y de ella salen frase, tono,
 * luces y alerta. `test/situacion.test.ts` compara las dos caso por caso; si el servidor cambia una regla, la prueba lo dice.
 */
export interface Medida { pv: number | null; carga: number | null; red: number | null; bateria: number | null; soc: number | null }
const BAJO = 20, MINIMO = 10, LEJOS_MIN = 720

/** « hasta las 3:10 am», de diez en diez porque es una estimación. */
export function hastaCuando(min: number | null, minuto: number): string {
  if (!min) return ''
  if (min > LEJOS_MIN) return ' por muchas horas'
  const h = horaDe(Math.round((minuto + min) / 10) * 10)
  return ` hasta ${h.startsWith('1:') ? 'la' : 'las'} ${h}`
}

export interface Contexto { tipo: Api.TipoSistema; sinLuz: boolean; bateriaKwh: number; nube: number | null; /** Hora local, para decir hasta cuándo alcanza. */ minuto: number; escena?: Api.Escena; falla?: boolean; averiado?: boolean; alertas?: { apagon?: string; baja?: string; falla?: string } }
export function situar(m: Medida, o: Contexto): Api.Situacion {
  const conBateria = o.bateriaKwh > 0, isla = o.tipo === 'aislado' || o.sinLuz, id = o.alertas ?? {}
  const bat = m.bateria ?? 0, pv = m.pv ?? 0, red = m.red ?? 0, hay = (w: number) => w > RUIDO_W
  const agotada = conBateria && isla && m.soc !== null && m.soc <= MINIMO + 1 && !hay(pv), apagada = (o.sinLuz && !conBateria) || agotada
  const fuentes = ([['sol', Math.min(pv, m.carga ?? Infinity)], ['bateria', bat], ['calle', isla ? 0 : red]] as const).filter(([, w]) => hay(w)).sort((a, b) => b[1] - a[1]).map(([k]) => k)
  const neta = (m.carga ?? 0) - pv
  const r: Api.Situacion = {
    frase: '', fraseCampo: '', tono: 'bien', calle: o.tipo === 'aislado' ? 'no_tiene' : o.sinLuz ? 'sin_luz' : 'con_luz', casa: apagada ? 'apagada' : 'encendida', fuentes: apagada ? [] : fuentes,
    bateria: !conBateria ? 'no_tiene' : m.bateria === null ? 'sin_dato' : hay(-bat) ? 'cargando' : hay(bat) ? 'en_uso' : 'en_reposo',
    autonomiaMin: conBateria && isla && !apagada && hay(neta) && m.soc !== null ? Math.round((((Math.max(0, m.soc - MINIMO) / 100) * o.bateriaKwh * 1000) / neta) * 60) : null,
    nubosidad: hay(pv) && !apagada ? o.nube : null, alertaId: null,
  }
  // La misma frase dos veces: al dueño se le tutea; en el campo se nombra el sitio.
  const L = sitio(o.escena), voz = (tuyo: boolean) => ({ tuyo, s: tuyo ? L.suyo : L.del, S: mayuscula(tuyo ? L.suyo : L.del) })
  const di = (f: (v: ReturnType<typeof voz>) => string, tono: Api.Situacion['tono'] = 'bien', alertaId?: string): Api.Situacion => ({ ...r, frase: f(voz(true)), fraseCampo: f(voz(false)), tono, alertaId: alertaId ?? null }), hasta = hastaCuando(r.autonomiaMin, o.minuto)
  if (o.falla) return di((v) => `El inversor reporta una falla${v.tuyo ? '. Escríbenos' : ''}`, 'urgente', id.falla)
  if (o.averiado) return di((v) => (v.tuyo ? 'Tu sistema está averiado. Ya lo sabemos' : 'El sistema está averiado'), 'urgente')
  if (agotada) return di(() => (o.sinLuz ? 'Se fue la luz y no queda batería' : 'Se acabó la batería'), 'urgente', id.baja ?? id.apagon)
  if (conBateria && isla && m.soc !== null && m.soc <= BAJO && !hay(-bat)) return di((v) => `${o.sinLuz ? 'Se fue la luz y queda' : 'Queda'} poca batería${hasta && `: ${v.tuyo ? 'te ' : ''}alcanza${hasta}`}`, 'urgente', id.baja ?? id.apagon)
  const sol = r.fuentes.includes('sol'), bateria = r.fuentes.includes('bateria'), calle = r.fuentes.includes('calle')
  if (o.sinLuz) return di((v) => {
    const va = v.tuyo ? 'Vas' : 'Va'
    return `Se fue la luz. ${apagada ? `${v.S} está sin energía` : sol && bateria ? `${va} con el sol y la batería${hasta}` : bateria ? `${va} con la batería${hasta}` : `${v.S} sigue con ${sol ? 'el sol' : 'energía'}`}`
  }, 'aviso', id.apagon)
  if (red < -150) return di((v) => (hay(pv) ? `El sol cubre ${v.s} y sobra` : v.tuyo ? 'Le mandas luz a la calle' : `${v.S} le manda luz a la calle`))
  if (bat < -150 && !calle && hay(pv)) return di((v) => `El sol cubre ${v.s} y carga la batería`)
  if (bat < -150 && calle && !hay(pv)) return di(() => 'Cargando la batería con la luz de la calle')
  if (sol && bateria) return di((v) => `El sol y la batería mueven ${v.s}`)
  if (bateria) return di((v) => (calle ? `${v.S} va con la batería y la calle` : `${v.S} va con la batería${o.tipo === 'aislado' ? hasta : ''}`))
  if (sol) return di((v) => `${v.S} va con el sol${calle ? ' y la calle' : ''}`)
  return di((v) => (calle ? `${v.S} va con la luz de la calle` : 'Todo tranquilo'))
}
export const sinDatos = (frase: string, tipo: Api.TipoSistema, conBateria: boolean, alertaId: string | null, fraseCampo = frase): Api.Situacion =>
  ({ frase, fraseCampo, tono: 'sin_datos', calle: tipo === 'aislado' ? 'no_tiene' : 'sin_dato', casa: 'sin_dato', fuentes: [], bateria: conBateria ? 'sin_dato' : 'no_tiene', autonomiaMin: null, nubosidad: null, alertaId })
/** El inversor duerme sin sol: ni aviso ni falta de datos. */
export const descansa = (tipo: Api.TipoSistema, conBateria: boolean): Api.Situacion => ({ ...sinDatos('Es de noche. El inversor descansa', tipo, conBateria, null), tono: 'descanso' })

/** Lo que dice una alerta, igual que `textoAlerta` del servidor: al dueño, además, qué hacer; en el campo, solo lo que pasa. */
export function textoAlerta(
  a: { asunto: Api.Asunto; gravedad: Api.Alerta['gravedad']; clase: string; codigo: string },
  escena: Api.Escena = 'casa', ahora?: { s: Api.Situacion; /** Hora local, en minutos. */ minuto: number }, campo = false,
): Pick<Api.Alerta, 'titulo' | 'detalle' | 'accion'> | null {
  const t = (titulo: string, detalle: string, accion: Api.Alerta['accion'] = 'ninguna') => ({ titulo, detalle, accion })
  const quien = a.clase === 'bateria' ? 'La batería' : 'El inversor', la = a.clase === 'bateria' ? 'la' : 'lo', casa = ahora?.s.casa, L = sitio(escena)
  const lugar = mayuscula(campo ? L.del : L.suyo), min = ahora?.s.autonomiaMin ?? null
  const conLuz = casa === 'encendida' ? `${lugar} sigue con energía.` : casa === 'apagada' ? `${lugar} está sin energía.` : ''
  const y = (hecho: string, consejo: string) => (campo ? hecho : `${hecho} ${consejo}`).trim()
  const nada = 'No tienes que hacer nada.'
  const hora = ahora && min !== null && min > 0 && min <= LEJOS_MIN ? horaDe(Math.round((ahora.minuto + min) / 10) * 10) : null
  const hasta = hora ? `${campo ? 'Alcanza' : 'Te alcanza'} hasta ${hora.startsWith('1:') ? 'la' : 'las'} ${hora}.` : ''
  switch (a.asunto) {
    case 'apagon': return t('Se fue la luz', casa === 'encendida' && hasta ? `${conLuz} ${hasta}` : y(casa === 'apagada' ? `${lugar} está sin energía hasta que vuelva.` : conLuz, nada))
    case 'voltaje_calle': return t('La luz de la calle llega mal', y('El voltaje está fuera de lo normal.', nada))
    case 'sin_conexion': return a.codigo === 'sin_comunicacion'
      ? t(campo ? 'Sin conexión con el sistema' : 'Sin conexión con tu sistema', campo ? `No llegan datos. Puede ser el internet ${L.deEl}.` : `No nos llegan datos. Revisa el internet ${L.deEl}.`, 'revisar_breaker')
      : t('No podemos leer el inversor', 'Suele resolverse solo.', 'esperar')
    case 'bateria_baja': return t('Queda poca batería', y(hasta, 'Apaga lo que no necesites.'))
    case 'bateria_caliente': return t('La batería está muy caliente', y('', 'Que tenga aire y no le dé el sol.'))
    case 'bateria_sin_lectura': return t('El inversor no lee la batería', y('', 'Si sigue así, escríbenos.'), 'contactar')
    case 'inversor_caliente': return t('El inversor está muy caliente', y('', 'Revisa que tenga aire libre.'))
    case 'falla_equipo': return t(`${quien} reporta una falla`, y(conLuz, ahora ? `No ${la} toques: escríbenos y ${la} revisamos.` : 'Si vuelve a pasar, escríbenos.'), 'contactar')
    case 'aviso_equipo': return a.gravedad === 'info' ? t(`Aviso ${a.clase === 'bateria' ? 'de la batería' : 'del inversor'}`, y('', nada))
      : t(`${quien} reporta un aviso`, y('', 'Lo estamos vigilando. Si sigue, escríbenos.'), 'contactar')
    default: return null
  }
}
export const dePunto = ({ frase, fraseCampo, tono, calle, casa, bateria }: Api.Situacion): NonNullable<Api.Punto['situacion']> => ({ frase, fraseCampo, tono, calle, casa, bateria })
