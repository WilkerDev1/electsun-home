/**
 * Todo lo que se puede medir de un sistema, por partes, a partir del diccionario de métricas. Lo que no llegó sale como
 * ausente; los códigos del inversor se señalan por su prefijo. Ningún umbral se inventa aquí.
 */
import { METRICAS, type Api, type Grupo } from '@electsun/contratos'
import { mayuscula, potencia, sitio } from '@/formato'
import { ESTADO, type Parte } from './unifilarDatos'

type Seccion = Api.Escaneo['secciones'][number]
type Fila = Seccion['filas'][number]
export type Bloque = Seccion & { parte: Parte | 'energia' | 'codigos' }

const TITULO: Record<Grupo, { titulo: string; parte: Bloque['parte'] }> = {
  pv: { titulo: 'Paneles', parte: 'strings' }, bateria: { titulo: 'Batería', parte: 'bateria' }, red: { titulo: 'La calle', parte: 'calle' }, carga: { titulo: 'La casa', parte: 'casa' },
  respaldo: { titulo: 'Respaldo', parte: 'casa' }, generador: { titulo: 'Generador', parte: 'generador' }, inversor: { titulo: 'Inversor', parte: 'inversor' }, energia: { titulo: 'Energía de hoy', parte: 'energia' },
}
const ORDEN: Grupo[] = ['pv', 'bateria', 'red', 'carga', 'respaldo', 'generador', 'inversor', 'energia']

/** Qué partes tiene sentido esperar de cada tipo de sistema. Lo demás solo sale si el equipo lo manda. */
function espera(g: Grupo, clave: string, tipo: Api.TipoSistema) {
  if (g === 'generador') return false
  if (g === 'bateria') return tipo !== 'inyeccion'
  if (g === 'red') return tipo !== 'aislado' && !clave.includes('*')
  if (g === 'respaldo') return tipo === 'hibrido'
  if (g === 'energia') return clave.startsWith('energia.hoy.') && !(tipo === 'inyeccion' && /Bateria/.test(clave)) && !(tipo === 'aislado' && /(importada|exportada)/.test(clave))
  return true
}

function texto(v: number | string | undefined | null, unidad: string | null, decimales: number) {
  if (typeof v !== 'number') return typeof v === 'string' && v ? v : null
  if (unidad === 'W') { const c = potencia(v); return `${c.valor} ${c.unidad}` }
  return `${v.toFixed(decimales)}${unidad ? `${unidad === '%' ? '' : ' '}${unidad}` : ''}`
}

export function lecturas(s: Pick<Api.Sistema, 'tipo' | 'strings'> & { escena?: Api.Escena }, l: Api.Lectura | null | undefined): Bloque[] {
  const v = l?.valores ?? {}
  const mppts = [...new Set(s.strings.map((q) => q.mppt))].sort((a, b) => a - b)
  const bloques: Bloque[] = ORDEN.map((grupo) => {
    const filas: Fila[] = []
    for (const m of METRICAS) {
      if (m.grupo !== grupo) continue
      const llegadas = Object.keys(v).filter((k) => (m.clave.includes('*') ? new RegExp(`^${m.clave.replace(/\./g, '\\.').replace('*', '\\d+')}$`).test(k) : k === m.clave))
      const esperadas = !espera(grupo, m.clave, s.tipo) ? [] : m.clave.includes('*') ? mppts.map((n) => m.clave.replace('*', String(n))) : [m.clave]
      for (const clave of [...new Set([...esperadas, ...llegadas])].sort()) {
        if (clave.startsWith('energia.total.')) continue
        const n = m.clave.includes('*') ? clave.split('.')[1] : null
        const etiqueta = n ? `${m.etiqueta.replace(/ del string| por fase/, '')} ${grupo === 'pv' ? `MPPT ${n}` : `fase ${n}`}` : m.etiqueta
        filas.push({ clave, etiqueta, valor: texto(v[clave], m.unidad, m.decimales), nivel: 'normal' })
      }
    }
    if (grupo === 'pv') filas.sort((a, b) => (a.clave.split('.').length > 2 ? Number(a.clave.split('.')[1]) : 0) - (b.clave.split('.').length > 2 ? Number(b.clave.split('.')[1]) : 0))
    if (grupo === 'inversor') filas.unshift({ clave: 'inversor.estado', etiqueta: 'Estado', valor: ESTADO[String(v['inversor.estado'])] ?? null, nivel: v['inversor.estado'] === 'falla' ? 'critica' : 'normal' })
    // El sitio se llama como su edificio: una fábrica no es «la casa».
    return { ...TITULO[grupo], ...(grupo === 'carga' ? { titulo: mayuscula(sitio(s.escena).del) } : {}), filas }
  }).filter((b) => b.filas.length)

  const codigos: Fila[] = Object.entries(v).flatMap(([k, x]) => {
    const falla = k.startsWith('falla.'), alarma = k.startsWith('alarma.')
    return (falla || alarma) && x !== 0 && x !== '' ? [{ clave: k, etiqueta: falla ? 'Falla' : 'Alarma', valor: String(x), nivel: falla ? ('critica' as const) : ('aviso' as const) }] : []
  })
  if (l) {
    if (l.fallidas.length) codigos.push({ clave: 'fallidas', etiqueta: 'Registros sin respuesta', valor: String(l.fallidas.length), nivel: 'aviso' })
    bloques.unshift({ titulo: 'Códigos del inversor', parte: 'codigos', filas: codigos.length ? codigos : [{ clave: 'sin', etiqueta: 'Fallas y alarmas', valor: 'Ninguna', nivel: 'normal' }] })
  }
  return bloques
}
