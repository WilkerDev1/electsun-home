/** Presenta un escaneo profundo por secciones y deduce qué hay, para completar o corregir el perfil. */
import { CATALOGO, equipo as delCatalogo, type EquipoCatalogo } from '@electsun/catalogo'
import { metricaDe, type Api, type MsgEquipo, type MsgRespuesta, type Perfil as PerfilRegistros } from '@electsun/contratos'
import { equiposPosibles } from '@electsun/perfiles'
import { REGLAS } from '../alertas.ts'
import { inversoresDe, nombreDe, type Perfil } from './equipos.ts'
import { nombreEquipo } from './vivo.ts'

const SECCIONES: [string, (clave: string) => boolean][] = [
  ['Paneles', (k) => k.startsWith('pv.')],
  ['Batería', (k) => k.startsWith('bateria.')],
  ['Red', (k) => k.startsWith('red.')],
  ['Casa', (k) => k.startsWith('carga.')],
  ['Respaldo', (k) => k.startsWith('respaldo.')],
  ['Generador', (k) => k.startsWith('generador.')],
  ['Inversor', (k) => k.startsWith('inversor.')],
  ['Energía', (k) => k.startsWith('energia.')],
  ['Alarmas y fallas', (k) => k.startsWith('alarma.') || k.startsWith('falla.')],
  ['Identidad', (k) => k.startsWith('identidad.')],
  ['Configuración', (k) => k.startsWith('config.')],
  ['Sin procesar', (k) => k.startsWith('crudo.')],
]

function fila(clave: string, v: number | string | undefined, perfil: PerfilRegistros | undefined, socBajo: number): Api.Escaneo['secciones'][number]['filas'][number] {
  const m = metricaDe(clave)
  const numero = clave.match(/^\w+\.(\d+)\./)?.[1]
  const registro = perfil?.registros.find((r) => r.clave === clave)
  const etiqueta = m ? `${m.etiqueta}${numero ? ` ${numero}` : ''}` : (registro?.descripcion ?? clave.slice(clave.indexOf('.') + 1))
  const unidad = m?.unidad ?? registro?.unidad ?? null
  const valor = v === undefined ? null : typeof v === 'number' && m ? `${v.toFixed(m.decimales)}${unidad ? ` ${unidad}` : ''}` : `${v}${unidad && typeof v === 'number' ? ` ${unidad}` : ''}`
  const activa = v !== undefined && v !== 0 && v !== ''
  let nivel: 'normal' | 'aviso' | 'critica' = activa && clave.startsWith('falla.') ? 'critica' : activa && clave.startsWith('alarma.') ? 'aviso' : 'normal'
  const regla = REGLAS.find((r) => r.clave === clave)
  if (typeof v === 'number' && ((regla && v >= regla.abre) || (clave === 'bateria.soc' && v <= socBajo))) nivel = 'aviso'
  return { clave, etiqueta, valor, nivel }
}

type Filas = Api.Escaneo['secciones'][number]['filas']
/** `previo`: el escaneo con el que se compara. `limites`: lo que aguanta cada medida. */
export function secciones(
  r: MsgRespuesta, perfil: PerfilRegistros | undefined, socBajo: number, o: { previo?: Api.Escaneo | null; limites?: Map<string, NonNullable<Filas[number]['limite']>> } = {},
): Api.Escaneo['secciones'] {
  const antes = o.previo && new Map(o.previo.secciones.flatMap((s) => s.filas).map((f) => [f.clave, f.valor]))
  const completa = (f: Filas[number]): Filas[number] => ({ ...f, ...(antes ? { antes: antes.get(f.clave) ?? null } : {}), limite: o.limites?.get(f.clave) ?? null })

  const valores = r.valores ?? {}
  const claves = [...new Set([...Object.keys(valores), ...(r.fallidas ?? [])])].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
  return SECCIONES.map(([titulo, es]) => ({ titulo, filas: claves.filter(es).map((k) => completa(fila(k, valores[k], perfil, socBajo))) })).filter((s) => s.filas.length)
}

const plano = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** El equipo del catálogo que corresponde a lo que dice el inversor. */
export function enCatalogo(marcaModelo: string): EquipoCatalogo | undefined {
  const t = plano(marcaModelo)
  return CATALOGO.filter((c) => c.type === 'inverter' && t.includes(plano(c.modelSeries)))
    .sort((a, b) => b.modelSeries.length - a.modelSeries.length)[0]
}

/**
 * Qué entradas del catálogo puede ser lo detectado. Si el texto nombra un modelo, ese; si no, las que diga el perfil
 * (que pueden ser varias: «SUN2000» no dice cuál). Vacío: no se sabe.
 */
export function posibles(dice: MsgEquipo, perfil: PerfilRegistros | undefined, valores: MsgRespuesta['valores']): string[] {
  const c = enCatalogo(nombreEquipo(dice) ?? '')
  return c ? [c.id] : perfil ? equiposPosibles(perfil, valores ?? {}) : []
}

/** Verdadero si el instalado está entre lo posible; falso si no lo está o la marca es otra; nulo si no se sabe. */
export function esElInstalado(dice: MsgEquipo, inversor: { marca: string; catalogoId: string | null }, candidatos: string[]): boolean | null {
  if (candidatos.length && inversor.catalogoId) return candidatos.includes(inversor.catalogoId)
  const [marca, puesta] = [plano(dice.marca ?? ''), plano(inversor.marca)]
  // «Luxpower» y «LuxpowerTek» son la misma.
  return marca && !puesta.startsWith(marca) && !marca.startsWith(puesta) ? false : null
}

export const CAMPO_MODELO = 'Modelo del inversor'
export const CAMPO_SERIE = 'Serie del inversor'
export const CAMPO_USO = 'Uso de la batería'
export const USO_DICHO: Record<Api.UsoBateria, string> = { respaldo: 'Solo de respaldo', diario: 'A diario' }

/** Lo que el modo que tiene puesto sugiere sobre la batería, según el perfil. Nulo: no sugiere nada, o dos registros se contradicen. */
export function usoSugerido(perfil: PerfilRegistros | undefined, valores: MsgRespuesta['valores']): Api.UsoBateria | null {
  const dicen = new Set((perfil?.registros ?? []).flatMap((r) => {
    const uso = r.usoBateria && Object.entries(r.enums ?? {}).find(([, texto]) => texto === valores?.[r.clave])
    const suyo = uso && r.usoBateria![uso[0]]
    return suyo ? [suyo] : []
  }))
  return dicen.size === 1 ? [...dicen][0]! : null
}

/** `lee`: el inversor que contestó. Nulo con varios: no se sabe cuál, y no se propone corregir ninguno. `uso`: lo anotado de la batería. */
export function deducir(r: MsgRespuesta, equipo: MsgEquipo | null, p: Perfil, perfil: PerfilRegistros | undefined, lee: string | null, uso: Api.UsoBateria | null = null): Api.Escaneo['deducido'] {
  const valores = r.valores ?? {}
  const inversor = p.equipos.find((e) => e.id === lee), varios = inversoresDe(p).length > 1
  const deducido: Api.Escaneo['deducido'] = []
  const detectado = nombreEquipo(equipo)
  if (detectado) {
    const candidatos = posibles(equipo!, perfil, valores)
    const coincide = inversor ? esElInstalado(equipo!, inversor, candidatos) : null
    // Solo se propone cuando no hay duda de cuál es; entonces se nombra como en el catálogo.
    const c = candidatos.length === 1 && coincide !== true ? delCatalogo(candidatos[0]!) : undefined
    deducido.push({ campo: CAMPO_MODELO, valor: c ? `${c.brand} ${c.modelSeries}` : detectado, coincide, ficha: inversor ? nombreDe(inversor) : null, aplicable: !!c && (!varios || !!inversor) })
  }
  const serie = equipo?.serie ?? (typeof valores['identidad.serie'] === 'string' ? valores['identidad.serie'] : null)
  if (serie) {
    const coincide = inversor?.serie ? inversor.serie === serie : null
    deducido.push({ campo: CAMPO_SERIE, valor: serie, coincide, ficha: inversor?.serie ?? null, aplicable: !!inversor && coincide !== true })
  }
  const tension = valores['bateria.tension']
  if (typeof tension === 'number') {
    const hay = tension > 10
    deducido.push({ campo: 'Batería', valor: hay ? `Detectada (${tension.toFixed(1)} V)` : 'No detectada', coincide: hay === p.conBateria, ficha: p.equipos.filter((e) => e.tipo === 'bateria').map((e) => `${e.cantidad > 1 ? `${e.cantidad} × ` : ''}${nombreDe(e)}`).join(', ') || null, aplicable: false })
  }
  // Lo propone, no lo pone: el modo es una pista, y cómo se usa lo sabe quien mira la casa.
  const sugiere = p.conBateria ? usoSugerido(perfil, valores) : null
  if (sugiere) deducido.push({ campo: CAMPO_USO, valor: USO_DICHO[sugiere], coincide: uso === null ? null : uso === sugiere, ficha: uso && USO_DICHO[uso], aplicable: uso !== sugiere })
  const activos = Object.entries(valores).filter(([k, v]) => /^pv\.\d+\.tension$/.test(k) && typeof v === 'number' && v > 50).length
  // De noche no hay tensión en los paneles: no se puede contar.
  const suyos = varios ? p.strings.filter((s) => s.inversorId === lee) : p.strings, seSabe = !varios || (!!inversor && p.strings.every((s) => s.inversorId))
  if (activos) deducido.push({ campo: 'Strings con tensión', valor: String(activos), coincide: seSabe ? activos === suyos.length : null, ficha: seSabe && suyos.length ? String(suyos.length) : null, aplicable: false })
  return deducido
}
