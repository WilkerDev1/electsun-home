/** Crear un sistema: lo que se va anotando, el catálogo para elegir los equipos y el envío (`POST /sistemas`). */
import type { Api } from '@electsun/contratos'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { ahoraMs, caduca, falloDe, leer, mandar } from '../fuentes/real/tienda.ts'
import { uuid } from '../fuentes/real/uuid.ts'
import { itemPor } from './flota.ts'
import type { EscenaId, Tipo } from './modelo.ts'

export type PlantillaId = 'toda' | 'respaldo' | 'inyeccion' | 'aislado'
export type QueEquipo = 'inversor' | 'panel' | 'bateria'
/** `catalogoId` nulo: no está en el catálogo y se escribió a mano, sin sus datos. */
export interface Elegido { catalogoId: string | null; modelo: string; marca: string | null; /** kW, W o kWh de uno. */ v: number | null; cantidad: number }
export interface Borrador {
  /** Con el que nace el sistema: si se corta la señal al crearlo y se repite, no salen dos. */
  id: string; cliente: string
  plantilla: PlantillaId | null; generador: boolean; bypass: boolean
  nombre: string; lat: number | null; lon: number | null; provincia: string | null; sector: string; referencia: string; escena: EscenaId
  inversor: Elegido | null; panel: Elegido | null; bateria: Elegido | null; /** Para qué está la batería. */ uso: 'respaldo' | 'diario' | null
  tecnico: string; /** `2026-05-31`, o vacío si no se sabe. */ desde: string
}
/** Mientras no se crea vive aquí: se puede ir a otra pantalla y volver. Uno por cliente. */
const borradores = new Map<string, Borrador>()
export const borradorDe = (cliente: string): Borrador => {
  const b = borradores.get(cliente); if (b) return b
  const n: Borrador = { id: uuid(), cliente, plantilla: null, generador: false, bypass: false, nombre: '', lat: null, lon: null, provincia: null, sector: '', referencia: '', escena: 'casa', inversor: null, panel: null, bateria: null, uso: null, tecnico: '', desde: '' }
  borradores.set(cliente, n); return n
}
export const guardaBorrador = (b: Borrador) => { borradores.set(b.cliente, b) }
export const olvidaBorrador = (cliente: string) => { borradores.delete(cliente) }
export const hayBorrador = (cliente: string) => borradores.has(cliente)

export const tipoDe = (p: PlantillaId): Tipo => (p === 'inyeccion' ? 'inyeccion' : p === 'aislado' ? 'aislado' : 'hibrido')

// ── La ubicación ──
const NO_ENLACE: Record<string, string> = { sin_ubicacion: 'No se pudo sacar el punto de ese enlace. Pega las coordenadas', enlace_no_valido: 'Ese enlace no es de Google Maps. Pega las coordenadas', demasiados_intentos: 'Demasiados enlaces seguidos. Espera un rato o pega las coordenadas' }
/** El punto que hay detrás de un enlace de Google Maps que no lo trae escrito: lo abre el servidor. */
export async function ubicaEnlace(enlace: string): Promise<{ lat: number; lon: number } | { mal: string }> {
  try { return await mandar('ubicarEnlace', { entrada: { enlace: enlace.trim().slice(0, 2000) } }) } catch (e) {
    return { mal: e instanceof ErrorDatos && e.estado === 0 ? 'Sin señal no se puede abrir el enlace. Pega las coordenadas' : (e instanceof ErrorDatos && NO_ENLACE[e.codigo]) || NO_ENLACE['sin_ubicacion']! }
  }
}

// ── El catálogo ──
export interface FichaC { id: string; modelo: string; marca: string; v: number | null; /** Es de la clase del sistema que se está creando. */ cabe: boolean }
const CLASE: Record<QueEquipo, 'inverter' | 'panel' | 'battery'> = { inversor: 'inverter', panel: 'panel', bateria: 'battery' }, CIFRA: Record<QueEquipo, string> = { inversor: 'powerKW', panel: 'powerW', bateria: 'capacityKWh' }
const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Nulo mientras no llega. Primero los de su clase; dentro, por marca y tamaño. */
export function buscaEquipo(q: QueEquipo, tipo: Tipo | null, texto: string): FichaC[] | null {
  const C = leer('catalogo', {}, 864e5); if (!C) return null
  const T = llano(texto).split(/\s+/).filter(Boolean)
  return C.filter((c) => c.type === CLASE[q]).map((c): FichaC & { t: string } => {
    const v = c[CIFRA[q]], clase = c['inverterType'], serie = c['modelSeries']
    return { id: c.id, modelo: typeof serie === 'string' && serie ? serie : c.displayName, marca: c.brand, v: typeof v === 'number' ? v : null, cabe: q !== 'inversor' || !tipo || (clase === 'inyeccion') === (tipo === 'inyeccion'), t: llano(`${c.brand} ${c.displayName} ${String(serie ?? '')}`) }
  }).filter((c) => T.every((p) => c.t.includes(p))).sort((a, b) => +b.cabe - +a.cabe || a.marca.localeCompare(b.marca, 'es') || (a.v ?? 0) - (b.v ?? 0)).map(({ t: _t, ...c }) => c)
}
export const falloCatalogo = () => falloDe('catalogo', {})?.message ?? null

// ── Crear ──
/** Lo que se manda. De lo que no se sabe no va nada: ni ceros ni supuestos. */
export function entradaDe(b: Borrador, nombreCliente: string, cuando: string, nuevo: () => string = uuid): Api.EntradaSistema {
  const tipo = tipoDe(b.plantilla!), puestos = (['inversor', 'panel', ...(tipo === 'inyeccion' ? [] : ['bateria' as const])] as QueEquipo[]).flatMap((q) => (b[q] ? [{ q, e: b[q]! }] : []))
  const instalado = b.desde || null
  const cambios: Api.CambioInstalacion[] = [{ id: nuevo(), cuando, que: 'como', datos: {
    tipo, ...(tipo === 'hibrido' ? { casa: b.plantilla === 'respaldo' ? 'respaldo' as const : 'toda' as const } : {}),
    // Sin marcar no es «no lleva»: es que nadie lo ha dicho.
    ...(b.generador ? { generador: tipo === 'inyeccion' ? 'transferencia' as const : 'inversor' as const } : {}), ...(b.bypass && tipo === 'hibrido' ? { bypass: true } : {}),
  } }]
  // Los que no están en el catálogo. Los inversores, de uno en uno.
  for (const { q, e } of puestos) if (!e.catalogoId) for (let i = 0; i < (q === 'inversor' ? e.cantidad : 1); i++) cambios.push({ id: nuevo(), cuando, que: 'equipo', equipo: nuevo(), datos: { es: { tipo: q, modelo: e.modelo }, cantidad: q === 'inversor' ? 1 : e.cantidad, ...(instalado ? { instalado } : {}) } })
  return {
    id: b.id, clienteId: b.cliente, cliente: { nombre: nombreCliente, correo: null, telefono: null }, nombre: b.nombre.trim() || nombreCliente, tipo, escena: b.escena, sector: b.sector.trim(), latitud: b.lat!, longitud: b.lon!, provincia: b.provincia, direccion: b.referencia.trim() || null, instalado, contrato: null, strings: [],
    equipos: puestos.flatMap(({ e }) => (e.catalogoId ? [{ catalogoId: e.catalogoId, cantidad: e.cantidad, serie: null, instalado, garantias: [] }] : [])),
    ...(b.tecnico ? { tecnicoId: b.tecnico } : {}), ...(b.bateria && b.uso && tipo !== 'inyeccion' ? { usoBateria: b.uso } : {}), cambios,
  }
}
export type Creado = { id: string; avisos: { texto: string; grave: boolean }[] } | { mal: string }
export async function creaSistema(b: Borrador, nombreCliente: string): Promise<Creado> {
  try {
    const r = await mandar('crearSistema', { entrada: entradaDe(b, nombreCliente, new Date(ahoraMs()).toISOString()) })
    olvidaBorrador(b.cliente); for (const n of ['flota', 'listaClientes', 'buscar', 'semana'] as const) caduca(n); caduca('fichaCliente', b.cliente)
    // La ficha se abre con lo de la flota: se espera a que llegue, sin quedarse ahí si tarda.
    for (let i = 0; i < 40 && !itemPor(r.sistema.id); i++) { leer('flota', {}, 60_000); await new Promise((f) => setTimeout(f, 150)) }
    return { id: r.sistema.id, avisos: r.avisos.map((a) => ({ texto: a.texto, grave: a.gravedad === 'critica' })) }
  } catch (e) { return { mal: e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para crearlo. Lo que pusiste sigue aquí.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.' } }
}
