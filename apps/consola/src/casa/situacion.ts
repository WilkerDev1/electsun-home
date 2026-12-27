import type { Api } from '@electsun/contratos'
import { horaDe, mayuscula, RUIDO_W, sitio } from '@/formato'

/**
 * Las mismas reglas que el servidor (`apps/api/src/dominio/situacion.ts`), en pequeño: una decisión, y de ella salen frase, tono,
 * luces y alerta. `test/situacion.test.ts` de la consola compara las dos caso por caso; si el servidor cambia una regla, la prueba lo dice.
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
  if (o.averiado) return di((v) => (v.tuyo ? 'Tu sistema tiene una avería. Ya estamos al tanto' : 'El sistema tiene una avería'), 'urgente')
  if (agotada) return di(() => (o.sinLuz ? 'Sin red eléctrica y batería agotada' : 'Batería agotada'), 'urgente', id.baja ?? id.apagon)
  if (conBateria && isla && m.soc !== null && m.soc <= BAJO && !hay(-bat)) return di((v) => `${o.sinLuz ? 'Sin red eléctrica y batería baja' : 'Batería baja'}${hasta && `: ${v.tuyo ? 'te ' : ''}alcanza${hasta}`}`, 'urgente', id.baja ?? id.apagon)
  const sol = r.fuentes.includes('sol'), bateria = r.fuentes.includes('bateria'), calle = r.fuentes.includes('calle')
  if (o.sinLuz) return di((v) => {
    return `Sin red eléctrica. ${apagada ? `${v.S} está sin energía` : sol && bateria ? `Con energía solar y la batería${hasta}` : bateria ? `Con la batería${hasta}` : sol ? 'Con energía solar' : `${v.S} sigue con energía`}`
  }, 'aviso', id.apagon)
  if (red < -150) return di(() => (hay(pv) ? 'Con energía solar y exportando a la red' : 'Exportando a la red'))
  if (bat < -150 && !calle && hay(pv)) return di(() => 'Con energía solar y cargando la batería')
  if (bat < -150 && calle && !hay(pv)) return di(() => 'Cargando la batería desde la red')
  if (sol && bateria) return di(() => 'Con energía solar y la batería')
  if (bateria) return di(() => (calle ? 'Con la batería y la red' : `Con la batería${o.tipo === 'aislado' ? hasta : ''}`))
  if (sol) return di(() => (calle ? 'Con energía solar y la red' : 'Con energía solar'))
  return di(() => (calle ? 'Con la red eléctrica' : 'Todo en orden'))
}
