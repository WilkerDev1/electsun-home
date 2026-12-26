/**
 * El unifilar en vivo como datos: qué partes tiene este sistema, qué marca cada una y cuál tiene un aviso. Los avisos se
 * deciden por `asunto`, nunca leyendo textos; los sentidos de la energía salen de las mismas reglas que la casa 3D.
 */
import type { Api } from '@electsun/contratos'
import { flujosDe, medidasDe } from '@/escena/flujos'
import { AUSENTE, haciendo, BATERIA, potencia, porciento, RUIDO_W, sitio } from '@/formato'

export type Parte = 'strings' | 'inversor' | 'bateria' | 'casa' | 'calle' | 'generador'
export interface Nodo {
  clave: string
  parte: Parte
  titulo: string
  /** La cifra grande. «—» si no se leyó. */
  principal: string
  /** Lo que lo acompaña: «312 V · 8.1 A». */
  datos: string[]
  /** La alerta activa que señala esta parte, si la hay. */
  alerta: Api.Alerta | null
  /** Energía por su cable, en el sentido del dibujo (hacia abajo); nulo sin lectura. */
  flujo: number | null
}
export interface Unifilar { arriba: Nodo[]; inversor: Nodo; abajo: Nodo[] }

const DE_QUE: Record<Parte, readonly Api.Asunto[]> = {
  strings: [], inversor: ['falla_equipo', 'aviso_equipo', 'inversor_caliente'], bateria: ['bateria_baja', 'bateria_caliente', 'bateria_sin_lectura'], casa: [], calle: ['apagon', 'voltaje_calle', 'suelto_de_calle'], generador: [],
}
const GRAVEDAD: Record<Api.Alerta['gravedad'], number> = { critica: 3, aviso: 2, info: 1 }
export const alertaDe = (parte: Parte, alertas: readonly Api.Alerta[]) =>
  alertas.filter((a) => !a.hasta && DE_QUE[parte].includes(a.asunto)).sort((a, b) => GRAVEDAD[b.gravedad] - GRAVEDAD[a.gravedad])[0] ?? null

const num = (l: Api.Lectura | null | undefined, k: string) => { const v = l?.valores[k]; return typeof v === 'number' ? v : null }
/** Con espacio duro: la cifra y su unidad no se separan al partir un renglón. */
const NB = '\u00a0'
const con = (v: number | null, u: string, dec = 0) => `${v === null ? AUSENTE : v.toFixed(dec)}${NB}${u}`
const cifra = (w: number | null) => { const c = potencia(w); return c.valor === AUSENTE ? AUSENTE : `${c.valor}${NB}${c.unidad}` }

export function unifilar(s: Pick<Api.Sistema, 'tipo' | 'strings' | 'equipos'> & { escena?: Api.Escena }, l: Api.Lectura | null | undefined, alertas: readonly Api.Alerta[]): Unifilar {
  const m = medidasDe(l), f = flujosDe(m, s.tipo)
  const panel = (id: string) => s.equipos.find((q) => q.id === id)
  const mppts = [...new Set(s.strings.map((q) => q.mppt))].sort((a, b) => a - b)
  const arriba: Nodo[] = (mppts.length ? mppts : [0]).map((mppt) => {
    const suyos = s.strings.filter((q) => q.mppt === mppt)
    const paneles = suyos.reduce((a, q) => a + q.enSerie, 0)
    const w = mppt ? num(l, `pv.${mppt}.potencia`) : m.pv, v = num(l, `pv.${mppt}.tension`), i = num(l, `pv.${mppt}.corriente`)
    const porV = w ?? (v !== null && i !== null ? v * i : null)
    return {
      clave: `pv${mppt}`, parte: 'strings' as const,
      titulo: !mppt ? 'Paneles' : suyos.length > 1 ? `MPPT ${mppt}` : suyos[0]!.nombre,
      principal: mppt ? (i === null ? AUSENTE : `${i.toFixed(1)}${NB}A`) : cifra(m.pv),
      datos: mppt ? [con(v, 'V'), ...(paneles ? [`${paneles}${NB}paneles${suyos.length > 1 ? `, ${suyos.length}${NB}strings` : ''}`] : [])] : [panel(suyos[0]?.panelId ?? '')?.modelo ?? 'Sin strings cargados'],
      alerta: null, flujo: porV ?? f.paneles,
    }
  })
  const inv = s.equipos.find((q) => q.tipo === 'inversor')
  const temp = num(l, 'inversor.temperatura')
  const codigos = l ? Object.entries(l.valores).filter(([k, v]) => (k.startsWith('falla.') || k.startsWith('alarma.')) && v !== 0 && v !== '').length : null
  const inversor: Nodo = {
    clave: 'inv', parte: 'inversor', titulo: inv ? `${inv.marca} ${inv.modelo}` : 'Inversor', principal: con(temp, '°C', 0),
    datos: [...(l ? [ESTADO[String(l.valores['inversor.estado'])] ?? 'Sin estado'] : ['Sin lectura']), ...(codigos ? [`${codigos} ${codigos === 1 ? 'código activo' : 'códigos activos'}`] : [])],
    alerta: alertaDe('inversor', alertas), flujo: null,
  }
  const abajo: Nodo[] = []
  if (s.tipo !== 'inyeccion') {
    const soc = num(l, 'bateria.soc'), t = num(l, 'bateria.temperatura'), soh = num(l, 'bateria.soh'), v = num(l, 'bateria.tension')
    const que = m.bateria === null ? 'sin_dato' : m.bateria <= -RUIDO_W ? 'cargando' : m.bateria >= RUIDO_W ? 'en_uso' : 'en_reposo'
    const c = porciento(soc)
    abajo.push({
      clave: 'bat', parte: 'bateria', titulo: 'Batería', principal: c.valor === AUSENTE ? AUSENTE : `${c.valor}%`,
      datos: [`${l?.antigua ? BATERIA[que].antes : BATERIA[que].ahora} ${m.bateria === null || que === 'en_reposo' ? '' : cifra(m.bateria)}`.trim(), [con(t, '°C', 0), soh === null ? null : `salud${NB}${soh.toFixed(0)}%`, v === null ? null : `${v.toFixed(1)}${NB}V`].filter(Boolean).join(' · ')],
      alerta: alertaDe('bateria', alertas), flujo: f.bateria,
    })
  }
  const casa = haciendo('casa', m.carga)
  abajo.push({ clave: 'casa', parte: 'casa', titulo: sitio(s.escena).nombre, principal: cifra(m.carga), datos: [l?.antigua ? casa.antes : casa.ahora], alerta: null, flujo: f.casa })
  if (s.tipo !== 'aislado') {
    const h = haciendo('calle', m.red), v = num(l, 'red.tension'), hz = num(l, 'red.frecuencia')
    abajo.push({ clave: 'red', parte: 'calle', titulo: 'La calle', principal: cifra(m.red), datos: [l?.antigua ? PASADO[h.antes] ?? h.antes : h.ahora, `${con(v, 'V')} · ${con(hz, 'Hz', 1)}`], alerta: alertaDe('calle', alertas), flujo: f.calle })
  }
  const gen = num(l, 'generador.potencia')
  if (gen !== null) abajo.push({ clave: 'gen', parte: 'generador', titulo: 'Generador', principal: cifra(gen), datos: [con(num(l, 'generador.tension'), 'V')], alerta: null, flujo: -gen })
  return { arriba, inversor, abajo }
}

/** La lectura vieja se cuenta en tercera persona: quien revisa no es quien compra la luz. */
const PASADO: Record<string, string> = { comprabas: 'compraba', mandabas: 'mandaba' }

/** Los estados normalizados del inversor, dichos en corto. */
export const ESTADO: Record<string, string> = {
  espera: 'En espera', comprobando: 'Comprobando', en_red: 'En red', autoconsumo: 'Autoconsumo', cargando: 'Cargando', descargando: 'Descargando', respaldo: 'En respaldo', aislado: 'Aislado', falla: 'En falla', actualizando: 'Actualizando',
}
