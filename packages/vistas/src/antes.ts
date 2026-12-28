/**
 * Lo que cada quien ya había ordenado, en la forma nueva. Eran tres cosas: el inicio de la computadora (en la cuenta,
 * `inicio-<papel>`), el del teléfono (en el aparato, `bloques-<papel>`) y las secciones primero de la ficha (`primero-<papel>`).
 * Cada una pasa a lo suyo sin tocar las otras. Solo nombra las tarjetas que existían entonces: las nuevas siguen llegando.
 */
import type { Cambios } from './compone.ts'
import { ordena, poda } from './cambios.ts'
import type { Forma, Papel } from './catalogo.ts'
import { FICHA, fabricaVista } from './fabrica.ts'

/** Cómo se llamaba en el teléfono lo que en la computadora, y ahora en los dos, se llama de otra manera. */
export const EN_EL_TELEFONO: Record<Papel, Readonly<Record<string, string>>> = {
  cliente: { hoy: 'dia', historia: 'generacion', servicio: 'salud' },
  tecnico: { visita: 'agenda', sistemas: 'tabla' },
  admin: { avisos: 'necesitan', cotizaciones: 'cotizado', sistemas: 'tabla' },
}
const n = (x: string) => x.split(' ')
/** Lo que se podía poner en cada inicio antes de esto. */
export const ANTES: Record<Papel, { ancho: readonly string[]; movil: readonly string[] }> = {
  cliente: { ancho: n('casa ahora bateria batdatos balance dia mes generacion calor ahorro retorno equipos salud link pendiente visita contrato independencia propia clima semana horas calle co2 hoy mejor papeles'), movil: n('dia pendiente bateria mes semana balance equipos propia ahorro generacion clima calle salud') },
  tecnico: { ancho: n('agenda mapa tabla ficha necesitan flota piezas links vence actividad atajos ruta carga saludflota'), movil: n('agenda ruta necesitan atajos flota tabla links vence actividad') },
  admin: { ancho: n('equipo dinero solicitudes cotizado cobros contratos rinde hitos cargaeq mapa tabla ficha necesitan flota piezas links vence actividad saludflota'), movil: n('dinero equipo solicitudes necesitan flota hitos cotizado cobros contratos tabla vence actividad') },
}
/** Las secciones de la ficha de antes, y en qué tarjetas se partieron. */
export const SECCIONES: Readonly<Record<string, readonly string[]>> = {
  analisis: ['analisis', 'strings', 'vatios'], energia: ['historico'], equipos: ['equipos'], historial: ['historial'],
  servicio: ['contrato', 'cliente', 'cotizaciones', 'hallazgos', 'documentos'], monitoreo: ['link', 'llegada', 'senal', 'registros'],
}
const unicas = (L: string[]) => [...new Set(L)]
/** Lo que alguna vez salía sin tocar nada: solo eso puede haberse quitado. Lo que había que ir a buscar no se da por quitado. */
function deSerie(papel: Papel, forma: Forma): string[] {
  const hay = { dias: 0, clima: true, bateria: true, calle: true, link: true, tarifa: true, plan: true, visita: true, papeles: 1 }
  return unicas([0, 1, 30].flatMap((dias) => [true, false].flatMap((si) => fabricaVista(`inicio-${papel}`, forma, { ...hay, dias, bateria: si, clima: si }).map((q) => q.id))))
}
const textos = (x: unknown): string[] => (Array.isArray(x) ? x.filter((q): q is string => typeof q === 'string') : [])

/** `inicio-<papel>`: la lista de la computadora, con su talla. Nulo (o algo que no es lista): como venía de fábrica. */
export function deInicio(papel: Papel, orden: unknown): Cambios {
  if (!Array.isArray(orden)) return {}
  const de = new Set(ANTES[papel].ancho), L = new Map<string, number>()
  for (const q of orden as { id?: unknown; t?: unknown }[]) if (typeof q?.id === 'string' && de.has(q.id) && !L.has(q.id)) L.set(q.id, typeof q.t === 'number' && Number.isInteger(q.t) && q.t >= 0 && q.t <= 9 ? q.t : 0)
  const serie = deSerie(papel, 'ancho')
  return poda({ orden: { ancho: [...L].map(([id, t]) => ({ id, t })) }, en: { ancho: { puestas: [...L.keys()].map((id) => ({ id })), quitadas: serie.filter((id) => !L.has(id)) } }, conocidas: unicas([...L.keys(), ...serie]) })
}
/** Una capa con el inicio de la computadora puesto como lo dejó la app de antes. Lo demás que tuviera, sigue. */
export function conInicio(c: Cambios, papel: Papel, orden: unknown): Cambios {
  const d = deInicio(papel, orden), listadas = new Set((d.en?.ancho?.puestas ?? []).map((q) => q.id))
  // Lo que la app de antes no conoce (una gráfica, lo nuevo) sigue detrás de su vecina.
  const nuevo = d.orden?.ancho ? ordena(c, 'ancho', d.orden.ancho).orden : { ...c.orden, ancho: undefined }
  return poda({ ...c, orden: nuevo, en: { ...c.en, ancho: d.en?.ancho }, quitadas: c.quitadas?.filter((id) => !listadas.has(id)), conocidas: unicas([...(c.conocidas ?? []), ...(d.conocidas ?? [])]) } as Cambios)
}
/**
 * Lo que había en este aparato, sumado a la capa que ya está en la cuenta. Donde la cuenta ya tiene algo de ese aparato
 * (otro lo subió, o ya se ordenó aquí con lo nuevo), manda la cuenta.
 */
export function sumaAntes(cuenta: Cambios, antes: Cambios): Cambios {
  if (!Object.keys(antes).length) return cuenta
  const movil = !!(cuenta.orden?.movil || cuenta.en?.movil), ancho = !!(cuenta.orden?.ancho || cuenta.en?.ancho)
  return poda({
    ...cuenta,
    orden: { movil: movil ? cuenta.orden?.movil : antes.orden?.movil, ancho: ancho ? cuenta.orden?.ancho : antes.orden?.ancho },
    en: { movil: movil ? cuenta.en?.movil : antes.en?.movil, ancho: ancho ? cuenta.en?.ancho : antes.en?.ancho },
    conocidas: unicas([...(cuenta.conocidas ?? []), ...(antes.conocidas ?? [])]),
  } as Cambios)
}
/** `bloques-<papel>`: en qué orden y cuáles fuera, en el teléfono. Allí la lista traía todo lo que había: lo que no está no aplicaba, no se quitó. */
export function deBloques(papel: Papel, g: unknown): Cambios {
  const x = g as { orden?: unknown; fuera?: unknown } | null, de = new Set(ANTES[papel].movil)
  if (!x || !Array.isArray(x.orden)) return {}
  const a = (L: unknown) => unicas(textos(L).map((q) => EN_EL_TELEFONO[papel][q] ?? q).filter((q) => de.has(q))), orden = a(x.orden), fuera = a(x.fuera)
  const puestas = orden.filter((q) => !fuera.includes(q)), serie = deSerie(papel, 'movil')
  return poda({ orden: { movil: orden }, en: { movil: { puestas: puestas.map((id) => ({ id })), quitadas: fuera.filter((id) => !puestas.includes(id)) } }, conocidas: unicas([...orden, ...serie]) })
}
/** `primero-<papel>`: las secciones que iban justo debajo del diagrama, en los dos aparatos. Abiertas, que por eso se pusieron arriba. */
export function dePrimero(primero: unknown): Cambios {
  const L = unicas(textos(primero)).filter((q) => q in SECCIONES)
  if (!L.length) return {}
  const orden = unicas(['diagrama', 'diagnostico', ...L.flatMap((q) => SECCIONES[q]!), ...FICHA])
  return { orden: { movil: orden, ancho: orden.map((id) => ({ id, t: 0 })) }, abiertas: L.flatMap((q) => [...SECCIONES[q]!]), conocidas: [...FICHA] }
}
