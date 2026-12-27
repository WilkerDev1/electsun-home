/**
 * Lo que la oficina y el técnico cambian desde la ficha de un sistema: sus papeles, quién lo atiende, las garantías de un equipo y su
 * edificio. Y quién cambió qué en la instalación. Lo que se manda se ve al momento en cuanto el servidor lo acepta; si no entra, se dice.
 */
import type { Api } from '@electsun/contratos'
import { deTs, diaDe, fechaDe, corta, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { caduca, conFuente, falloDe, hora, leer, mandar, quien, retocar } from '../fuentes/real/tienda.ts'
import { uuid } from '../fuentes/real/uuid.ts'
import { paraVer } from '../ui/mirar.ts'
import { DATOS } from './flota.ts'
import { TECNICOS } from './negocio.ts'
import { sinEllo, type Falta } from './secciones.ts'
import { fichaDe } from './sistemas.ts'

const porque = (e: unknown) => (e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
const delTs = (t: string) => deTs(t, hora.zona).dia - hora.dia
/** «hoy», «ayer», «12 ene», «3 mar 2025». */
const cuando = (d: number) => (d === 0 ? 'hoy' : d === -1 ? 'ayer' : corta(hora.dia + d, partes(hora.dia + d).anio !== partes(hora.dia).anio))

/** La oficina y el técnico. El cliente tiene sus propias pantallas. */
export const deLaCasa = () => quien.yo?.rol === 'administrador' || quien.yo?.rol === 'tecnico'
export const deOficina = () => quien.yo?.rol === 'administrador'

// ── Papeles ──
export type TipoDoc = Api.Documento['tipo']
export type VeDoc = Api.Documento['ve']
export interface DocFicha { id: string; nombre: string; tipo: TipoDoc; ve: VeDoc; foto: boolean; bytes: number; hace: string; por: string | null; editable: boolean; /** Para abrirlo en otra pestaña. */ abre: string }
export const TIPOS_DOC: TipoDoc[] = ['plano', 'manual', 'garantia', 'contrato', 'permiso', 'factura', 'otro']
/** Quién lo puede ver, con las opciones de quien pregunta: el técnico solo decide si le llega al cliente. */
export const opcionesVe = (): [VeDoc, string][] => (deOficina() ? [['todos', 'El cliente también'], ['equipo', 'Oficina y técnico'], ['con_importes', 'Cliente y oficina'], ['oficina', 'Solo oficina']] : [['todos', 'El cliente lo ve'], ['equipo', 'El cliente no lo ve']])
export const loVeElCliente = (v: VeDoc) => v === 'todos' || v === 'con_importes'
export function documentosFicha(sistema: string): { L: DocFicha[] | null; falta: Falta } {
  const p = { id: sistema }, v = sistema ? leer('documentos', p, 5 * 60_000) : undefined; if (!v) return { L: null, falta: sinEllo(falloDe('documentos', p)) }
  return { falta: null, L: v.map((d) => ({ id: d.id, nombre: d.nombre, tipo: d.tipo, ve: d.ve, foto: d.formato === 'imagen', bytes: d.bytes, hace: cuando(delTs(d.subido)), por: d.subidoPor, editable: d.editable, abre: paraVer(d.url) })) }
}

/** Lo que se eligió para subir y aún no está en el servidor. Se guarda aquí: cerrar la hoja o quedarse sin señal no lo pierde. */
export interface Elegido { archivo: File; nombre: string; tipo: TipoDoc; ve: VeDoc | null; clienteId: string; subiendo: boolean; fallo: string | null; de: string }
const elegidos = new Map<string, Elegido>(), oyen = new Set<() => void>()
export const oyeElegidos = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
/** El de quien está dentro: lo que dejó otro en este aparato no se enseña. */
export const elegidoDe = (sistema: string): Elegido | null => { const e = elegidos.get(sistema); return e && e.de === quien.yo?.id ? e : null }
const pon = (sistema: string, e: Elegido | null) => { if (e) elegidos.set(sistema, e); else elegidos.delete(sistema); oyen.forEach((f) => f()) }
/** Una foto recién hecha llega como «image.jpg»: ese nombre no dice nada y se pide otro. */
const nombreDeArchivo = (n: string) => { const s = n.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim(); return /^(image|img|photo|foto)?[\s\d-]*$/i.test(s) ? '' : s.slice(0, 120) }
export function elige(sistema: string, archivo: File) {
  if (elegidoDe(sistema)?.subiendo) return
  pon(sistema, { archivo, nombre: nombreDeArchivo(archivo.name), tipo: 'otro', ve: null, clienteId: uuid(), subiendo: false, fallo: null, de: quien.yo?.id ?? '' })
}
export const escribeElegido = (sistema: string, p: Partial<Pick<Elegido, 'nombre' | 'tipo' | 've'>>) => { const e = elegidoDe(sistema); if (e && !e.subiendo) pon(sistema, { ...e, ...p, fallo: null }) }
export const suelta = (sistema: string) => { if (!elegidoDe(sistema)?.subiendo) pon(sistema, null) }
export async function sube(sistema: string): Promise<boolean> {
  const e = elegidoDe(sistema), nombre = e?.nombre.trim(); if (!e || e.subiendo || !e.ve || !nombre) return false
  const { tipo, ve, clienteId, archivo } = e
  pon(sistema, { ...e, subiendo: true, fallo: null })
  try {
    let d = await conFuente((f) => f.subirDocumento(sistema, { archivo, nombreArchivo: archivo.name || 'archivo', nombre, tipo, ve, clienteId }))
    // Si un intento que pareció perdido sí llegó, vuelve aquel: se deja como se ha pedido ahora.
    if (d.nombre !== nombre || d.tipo !== tipo || d.ve !== ve) d = await mandar('editarDocumento', { id: d.id, entrada: { nombre, tipo, ve } })
    retocar('documentos', { id: sistema }, (L) => [d, ...L.filter((q) => q.id !== d.id)]); caduca('documentos', sistema)
    pon(sistema, null); return true
  } catch (x) { pon(sistema, { ...e, subiendo: false, fallo: porque(x) }); return false }
}
/** Los dos devuelven el motivo si no se pudo. */
export const corregirDocumento = (sistema: string, id: string, c: { nombre?: string; tipo?: TipoDoc; ve?: VeDoc }): Promise<string | null> =>
  mandar('editarDocumento', { id, entrada: c }).then((d) => { retocar('documentos', { id: sistema }, (L) => L.map((q) => (q.id === id ? d : q))); return null }, porque)
export const quitarDocumento = (sistema: string, id: string): Promise<string | null> =>
  mandar('quitarDocumento', { id }).then(() => { retocar('documentos', { id: sistema }, (L) => L.filter((q) => q.id !== id)); return null }, porque)

// ── Quién lo atiende ──
export interface Encargado { id: string | null; nombre: string | null }
/** Nulo: aún no ha llegado. */
export function encargadoActual(sistema: string): Encargado | null {
  const t = fichaDe(sistema)?.sistema.tecnico, s = DATOS?.sistemas.find((q) => q.id === sistema), x = t !== undefined ? t : s?.tecnico
  return x === undefined ? (s ? { id: null, nombre: null } : null) : { id: x?.id ?? null, nombre: x?.nombre ?? null }
}
export const tecnicosQueHay = () => TECNICOS.map((t) => ({ id: t.id, nombre: t.nombre, ini: t.ini }))
export interface PasaV { id: string; /** «12 ene», o «sin día». */ dia: string; de: string; que: string }
const QUE_V = { preventiva: 'Mantenimiento', correctiva: 'Reparación', puesta_en_marcha: 'Puesta en marcha' } as const
/** Lo que el servidor moverá al cambiar de técnico: todo lo que no ha empezado. Lo empezado lo termina quien lo empezó. */
export function visitasAlCambiar(sistema: string): { pasan: PasaV[]; empezadas: PasaV[] } {
  const L = (DATOS?.agenda ?? []).filter((v) => v.sistemaId === sistema), una = (v: Api.VisitaResumen): PasaV => ({ id: v.id, dia: v.dia ? cuando(diaDe(v.dia) - hora.dia) : v.estado === 'programada' ? 'sin día' : 'hoy', de: v.tecnico ?? 'sin técnico', que: QUE_V[v.tipo] })
  return { pasan: L.filter((v) => v.estado === 'programada').sort((a, b) => (a.dia ?? '9').localeCompare(b.dia ?? '9')).map(una), empezadas: L.filter((v) => v.estado === 'en_curso').map(una) }
}
export const cambiarTecnico = (sistema: string, tecnicoId: string | null): Promise<string | null> =>
  mandar('asignarTecnico', { id: sistema, entrada: { tecnicoId } }).then((r) => {
    retocar('fichaSistema', { id: sistema }, (f) => ({ ...f, sistema: r })); for (const n of ['flota', 'fichaSistema', 'sistema', 'huecos', 'semana', 'listaVisitas'] as const) caduca(n); return null
  }, porque)

// ── Garantías de un equipo ──
export interface GarantiaE { concepto: string; vence: string; condiciones: string | null; da: string | null }
export interface EquipoConGarantias { id: string; serie: string | null; /** Día ISO. */ instalado: string | null; garantias: GarantiaE[] }
export function garantiasDeEquipos(sistema: string, ids: readonly string[]): EquipoConGarantias[] {
  const E = fichaDe(sistema)?.sistema.equipos ?? []
  return ids.flatMap((id) => { const e = E.find((q) => q.id === id); return e ? [{ id, serie: e.serie, instalado: e.instalado, garantias: e.garantias.map((g) => ({ concepto: g.concepto, vence: g.vence, condiciones: g.condiciones, da: g.da ?? null })) }] : [] })
}
export const hoyIso = () => fechaDe(hora.dia)
export const fechaCorta = (iso: string) => cuando(diaDe(iso) - hora.dia)
/** Tantos años después de ese día, o de hoy si no se sabe. */
export const masAnios = (iso: string | null, n: number) => { const p = partes(iso ? diaDe(iso) : hora.dia); return fechaDe(Math.round(Date.UTC(p.anio + n, p.mes, p.n) / 864e5)) }
/** La lista entera en cada equipo de los que se pidió: es lo que admite el servidor. */
export async function anotarGarantias(sistema: string, ids: readonly string[], L: GarantiaE[]): Promise<string | null> {
  const garantias = L.map((g) => ({ concepto: g.concepto.trim(), vence: g.vence, condiciones: g.condiciones?.trim() || null, da: g.da?.trim() || null }))
  try {
    for (const id of ids) { const r = await mandar('editarEquipo', { id, entrada: { garantias } }); retocar('fichaSistema', { id: sistema }, (f) => ({ ...f, sistema: r })) }
    return null
  } catch (x) { return porque(x) } finally { caduca('fichaSistema', sistema); caduca('sistema', sistema); caduca('historial', sistema); caduca('flota') }
}

// ── El edificio ──
export const cambiarEdificio = (sistema: string, escena: Api.Sistema['escena']): Promise<string | null> =>
  mandar('cambiarEscena', { id: sistema, entrada: { escena } }).then(() => {
    retocar('fichaSistema', { id: sistema }, (f) => ({ ...f, sistema: { ...f.sistema, escena } }))
    retocar('flota', {}, (F) => ({ ...F, sistemas: F.sistemas.map((q) => (q.id === sistema ? { ...q, escena } : q)) }))
    caduca('flota'); caduca('sistema', sistema); caduca('fichaSistema', sistema); return null
  }, porque)

// ── Quién cambió qué ──
export interface CambioF { id: string; quien: string; hace: string; que: string; detalle: string[]; deshecho: boolean }
const CLASE: Record<string, string> = { calle: 'Red eléctrica', medidor: 'Medidor', pinza: 'Pinza', transferencia: 'Transferencia', bypass: 'Bypass', generador: 'Generador', transformador: 'Transformador', tablero: 'Tablero', breaker: 'Breaker', fusible: 'Fusible', seccionador: 'Seccionador', protector: 'Protector', tierra: 'Tierra', panel: 'Paneles', string: 'String', bateria: 'Batería', inversor: 'Inversor', monitoreo: 'Link', carga: 'Consumo' }
const si = (v: unknown) => (v ? 'sí' : 'no')
/** Cómo se llama cada campo y cómo se lee lo que trae. Lo que no está aquí es de dibujo y no dice nada. */
const CAMPOS: Record<string, [string, (v: unknown) => string]> = {
  marca: ['Marca', String], modelo: ['Modelo', String], amperios: ['Amperios', (v) => `${v} A`], cuantos: ['Cuántos', String], polos: ['Polos', String],
  al100: ['Al 100 %', si], motor: ['Con motor', si], puesto: ['Puesto', si], sinPinza: ['Sin pinza', si], directo: ['Nada antes del inversor', si], completo: ['Completo', si],
  multiplicador: ['Multiplica por', String], registros: ['El medidor enseña', (v) => (v === 'dos' ? 'dos cifras' : 'una sola')], visto: ['Estado', (v) => ((v as { estado?: string }).estado === 'mal' ? 'mal' : 'bien')],
  calibre: ['Calibre', String], material: ['Material', String], porPolo: ['Cables por polo', String], largoM: ['Largo', (v) => `${v} m`], va: ['Va por', (v) => (v === 'tubo' ? 'tubo' : 'aire')], aguantaA: ['Aguanta', (v) => `${v} A`], tipo: ['Tipo', (v) => ({ inyeccion: 'de inyección', hibrido: 'híbrido', aislado: 'aislado' }[String(v)] ?? String(v))],
  voltaje: ['Voltaje', (v) => `${v} V`], fases: ['Fases', String], medicionNeta: ['Medición neta', si], contrato: ['Contrato eléctrico', String],
  casa: ['Respalda', (v) => (v === 'toda' ? 'toda la casa' : 'una parte')], generador: ['Generador', (v) => ({ no: 'no hay', inversor: 'al inversor', red: 'como la red', transferencia: 'con transferencia' }[String(v)] ?? String(v))], bypass: ['Bypass', si], pinza: ['Pinza', (v) => ({ inversor: 'en el inversor', entrada: 'en la entrada', no: 'no hay' }[String(v)] ?? String(v))],
  cantidad: ['Cantidad', String], serie: ['Serie', String], instalado: ['Instalado', (v) => fechaCorta(String(v))], instaladoPor: ['Por', String],
  mppt: ['MPPT', String], nombre: ['Nombre', String], enSerie: ['En serie', String], azimut: ['Orientación', (v) => `${v}°`], inclinacion: ['Inclinación', (v) => `${v}°`],
}
const dicho = (datos: object | undefined, antes: Record<string, unknown> | null) => Object.entries(datos ?? {}).flatMap(([k, v]) => {
  const c = CAMPOS[k]; if (!c || v === undefined) return []
  const lee = (x: unknown) => (x === null || x === undefined || x === '' ? '—' : c[1](x))
  // Lo que se anota por primera vez no tenía «antes».
  return [`${c[0]}: ${lee(v)}${antes && antes[k] !== null && antes[k] !== undefined ? ` (antes ${lee(antes[k])})` : ''}`]
})
export function cambiosDe(sistema: string): { L: CambioF[] | null; falta: Falta } {
  const p = { id: sistema }, v = leer('cambiosInstalacion', p, 60_000); if (!v) return { L: null, falta: sinEllo(falloDe('cambiosInstalacion', p)) }
  const inst = leer('instalacion', p, 5 * 60_000), equipos = fichaDe(sistema)?.sistema.equipos ?? [], strings = fichaDe(sistema)?.sistema.strings ?? []
  const nombres = new Map<string, string>(inst?.piezas.map((q) => [q.id, q.nombre]) ?? [])
  // Los que ya no están: su nombre lo trae el cambio que los puso, o la clase que lleva su identificador.
  for (const { cambio: c } of v) { if (c.que === 'insertar') nombres.has(c.pieza.id) || nombres.set(c.pieza.id, c.pieza.nombre ?? CLASE[c.pieza.clase] ?? 'Pieza'); if (c.que === 'armar') for (const q of c.piezas) nombres.has(q.id) || nombres.set(q.id, q.nombre ?? CLASE[q.clase] ?? 'Pieza') }
  const pieza = (id: string) => nombres.get(id) ?? CLASE[id.split(':')[0]!] ?? 'Pieza'
  const cable = (id: string) => { const c = inst?.cables.find((q) => q.id === id); return c ? `Cable de ${pieza(c.de).toLowerCase()} a ${pieza(c.a).toLowerCase()}` : 'Un cable' }
  const equipo = (id: string) => { const e = equipos.find((q) => q.id === id); return e ? [e.marca, e.modelo].filter(Boolean).join(' ') : 'Un equipo' }
  return { falta: null, L: v.map(({ cambio: c, quien: q, recibido, deshecho, antes }): CambioF => {
    const [que, detalle]: [string, string[]] =
      c.que === 'pieza' ? [pieza(c.pieza), dicho(c.datos, antes)]
      : c.que === 'cable' ? [cable(c.cable), dicho(c.datos, antes)]
      : c.que === 'servicio' ? ['Acometida', dicho(c.datos, antes)]
      : c.que === 'como' ? ['Cómo está montado', dicho(c.datos, antes)]
      : c.que === 'insertar' ? [`Puso ${pieza(c.pieza.id).toLowerCase()}`, []]
      : c.que === 'armar' ? [c.piezas.length ? `Puso ${c.piezas.map((z) => pieza(z.id).toLowerCase()).slice(0, 3).join(', ')}` : c.quita.length ? 'Quitó piezas o cables' : 'Cambió cables', []]
      : c.que === 'quitar' ? [`Quitó ${pieza(c.pieza).toLowerCase()}`, []]
      : c.que === 'equipo' ? [equipo(c.equipo), dicho(c.datos, antes)]
      : c.que === 'quitar_equipo' ? ['Quitó un equipo', []]
      : c.que === 'string' ? [strings.find((z) => z.id === c.string)?.nombre ?? c.datos.nombre ?? 'Un string', dicho(c.datos, antes)]
      : c.que === 'quitar_string' ? ['Quitó un string', []]
      : c.que === 'deshacer' ? ['Deshizo un cambio', []]
      : ['Un cambio', []]
    return { id: c.id, quien: q, hace: cuando(delTs(c.cuando ?? recibido)), que, detalle, deshecho }
  }) }
}
