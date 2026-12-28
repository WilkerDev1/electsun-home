/** El informe que recibe el cliente. Un solo objeto: lo arma la visita al cerrarla y lo leen el técnico (mientras escribe), quien firma y el cliente. */
import type { Item } from './flota.ts'
import type { Equipo } from './sistemas.ts'
import { num } from './modelo.ts'
import { camposDe, noMedido, puestosDe, type Contexto, type FotoV, type HallazgoV, type PasoV, type Trabajo } from './visita.ts'

/** Un grupo de paneles que da menos que esto, contra el mejor, no está produciendo: el informe no lo da por bueno. Entre esto y el mejor no se juzga, que con otra orientación es lo normal; si es una avería, la anota el técnico. */
export const MUERTO = 0.1
interface RevisadoI { id: string; nombre: string; dice: string; nota: 'bien' | 'aviso' | 'mal' | 'sin' }
export interface DatosInforme {
  titulo: string; fecha: string; tecnico: { nombre: string; ini: string }; item: Item; equipos: Equipo[]; dura: number | null
  /** De un vistazo: `bien`, o cuántas cosas quedan. */
  pendientes: number; apagado: string | null; resumen: string; revisado: RevisadoI[]
  parejas: { t: string; antes: FotoV; despues: FotoV }[]; averias: (HallazgoV & { fotos: FotoV[] })[]
  /** Corriente de cada grupo de paneles, para ver si van parejos. */
  strings: number[]; piezas: { t: string; n: number }[]; cambios: { que: string; sale: string; entra: string; serie: string }[]; propuestas: { que: string; por: string }[]; proxima: string | null; firma: Trabajo['firma']
}
const DESPUES: Record<string, string> = { antes_paneles: 'despues_paneles', antes_falla: 'despues_falla', antes_inversor: 'despues_equipos' }, NOMBRE_FOTO: Record<string, string> = { antes_paneles: 'Paneles', antes_falla: 'El arreglo', antes_inversor: 'Equipos' }
/** Lo peor de varias baterías: con dos, cada una contesta con su nombre. */
const delBanco = (r: Trabajo['r'], c: Contexto, campo: string, de: (...v: number[]) => number) => { const V = c.bateria.map((b) => r[`${campo}#${b.id}`]).filter((v): v is number => typeof v === 'number'); return V.length ? de(...V) : null }
export function informeDe(o: { t: Trabajo; P: PasoV[]; c: Contexto; item: Item; equipos: Equipo[]; tipo: string; fecha: string; tecnico: { nombre: string; ini: string }; resumen: string; piezas: { valor: string; etiqueta: string }[]; proxima: (v: string) => string; /** Lo que no se hizo porque nadie ha revisado el corte: queda pendiente, y se dice. */ aplazado?: { puesto: string; nombre: string; que: string[] }[] | null }): DatosInforme {
  const { t, P, c, item } = o, r = t.r, n = (k: string) => (typeof r[k] === 'number' ? (r[k] as number) : null), si = (k: string) => r[k] === true, L = puestosDe(P, c), soh = delBanco(r, c, 'soh', Math.min), celda = delBanco(r, c, 'temp_max_celda', Math.max), primera = (campo: string) => t.fotos.find((f) => f.campo === campo), str = P.flatMap((p) => camposDe(p, c)).filter((h) => h.campo.id === 'string_corriente').map((h) => n(h.clave)).filter((v): v is number => v !== null)
  const mal = (id: string) => t.hallazgos.filter((h) => { const q = L.find((z) => z.id === id); return h.campo?.startsWith(`+${id}:`) || (h.campo === 'flojo' && id === 'strings') || !!q && [...q.H, ...q.V, ...q.K].some((z) => z.clave === h.campo) }), nota = (id: string): RevisadoI['nota'] => { const M = mal(id); return M.some((h) => h.queda === 'pendiente') ? 'mal' : M.length ? 'aviso' : 'bien' }
  const pon = (id: string, nombre: string, dice: (string | false | null)[]): RevisadoI[] => { const q = L.find((z) => z.id === id), H = q ? [...q.H, ...q.V, ...q.K] : [], toco = H.some((h) => (r[h.clave] !== undefined && r[h.clave] !== null && !noMedido(r[h.clave])) || primera(h.clave)), no = !toco && H.some((h) => noMedido(r[h.clave])); if (!q) return []; const M = mal(id); return [{ id, nombre, nota: toco || M.length ? nota(id) : 'sin', dice: M.length ? (M[0]!.queda === 'pendiente' ? 'Queda pendiente' : 'Arreglado') : dice.filter(Boolean).slice(0, 2).join(', ') || (toco ? 'Revisado' : no ? 'No se pudo revisar' : '') }] }
  const revisado = [
    ...pon('paneles', 'Paneles', [si('limpieza_hecha') && 'Lavados', r.suciedad === 'limpio' && !si('limpieza_hecha') && 'Limpios', si('sin_danos') && 'sin daños']),
    ...pon('strings', 'Grupos de paneles', [str.length > 1 && Math.max(...str) > 0 && Math.min(...str) > Math.max(...str) * 0.88 && 'Rinden igual', str.length > 0 && `${str.length} medidos`]),
    ...pon('inversor', 'Inversor', [n('temp_inversor') !== null && `${num(n('temp_inversor'), 0)} °C`, si('sin_fallas') && 'sin fallas']),
    ...pon('bateria', 'Batería', [soh !== null && `Salud ${num(soh, 0)} %`, celda !== null && `${num(celda, 0)} °C`]),
    ...pon('tablero', 'Protecciones', [si('tierra_ok') && 'Tierra bien', si('reapriete_hecho') && 'conexiones apretadas']),
    ...pon('medidor', 'Red eléctrica', [n('v_l1_l2') !== null && `${num(n('v_l1_l2'), 0)} V`, n('frecuencia') !== null && `${num(n('frecuencia'), 0)} Hz`]),
    ...pon('link', 'Electsun Link', [(si('monitoreo_en_linea') || t.lecturas.length > 0) && 'En línea']),
  ].map((q): RevisadoI => (q.id !== 'strings' || q.nota !== 'bien' || str.length < 2 || Math.min(...str) >= Math.max(...str) * MUERTO ? q : { ...q, nota: 'mal', dice: 'Uno no produce' })).map((q): RevisadoI => { const z = o.aplazado?.find((w) => w.puesto === q.id); return !z ? q : { ...q, nota: q.nota === 'mal' ? 'mal' : 'sin', dice: `Pendiente: ${z.que.join(', ').toLowerCase()}` } }).filter((q) => q.dice)
  return {
    titulo: o.tipo === 'Preventiva' ? 'Mantenimiento' : o.tipo === 'Correctiva' ? 'Reparación' : o.tipo, fecha: o.fecha, tecnico: o.tecnico, item, equipos: o.equipos, dura: t.llego !== undefined && t.termino !== undefined ? t.termino - t.llego : null,
    pendientes: t.hallazgos.filter((h) => h.queda === 'pendiente').length + (o.aplazado ?? []).reduce((a, q) => a + q.que.length, 0), apagado: t.apagado ?? null, resumen: o.resumen, revisado,
    parejas: Object.entries(DESPUES).flatMap(([a, b]) => { const x = primera(a), y = primera(b); return x && y ? [{ t: NOMBRE_FOTO[a]!, antes: x, despues: y }] : [] }), averias: t.hallazgos.map((h) => ({ ...h, fotos: t.fotos.filter((f) => f.campo === h.campo) })), strings: str,
    piezas: o.piezas.filter((p) => t.piezas[p.valor]).map((p) => ({ t: p.etiqueta, n: t.piezas[p.valor]! })), cambios: t.cambios.map((x) => ({ que: x.que, sale: x.sale, entra: x.entra, serie: x.serie })), propuestas: t.propuestas.map((p) => ({ que: p.que, por: p.por })), proxima: typeof r.proxima_visita === 'string' ? o.proxima(r.proxima_visita) : null, firma: t.firma,
  }
}
