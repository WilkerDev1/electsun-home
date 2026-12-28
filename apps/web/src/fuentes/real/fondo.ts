/** Subir todo lo que se pueda, una vez, y decir cómo quedó. Es lo que corre con la app cerrada (`subir.ts`). */
import type { Api, NombreApi } from '@electsun/contratos'
import { claseDeFallo, type EstadoCola, type Pendiente } from './cola.ts'
import { COPIA_DATO, guardarCopia, leerCopia } from './copias.ts'
import { disco } from './disco.ts'
import type { Fuente } from './fuente.ts'
import { allaDe, anotaSubido } from './libreta.ts'
import type { crearAvisos } from './problemas.ts'
import { duenoDe, mismoAcceso, quienEra } from './sesion.ts'
import { enAgenda, enCampo, enFicha, enInstalacion, enVisita, tocaFicha, type Casa } from './subido.ts'
import type { crearSubidas } from './subidas.ts'

/** `queda`: se vuelve a intentar más tarde. `para`: esa sesión no vale, y hasta que alguien entre no hay nada que intentar. */
export type Quedo = 'listo' | 'queda' | 'para'
interface Partes { fuente: Fuente; subidas: ReturnType<typeof crearSubidas>; avisos: ReturnType<typeof crearAvisos> }
/** Ya no va a hacer nada más por su cuenta: acabó, no hay red o la sesión no vale. Esperando a otra que envía, sigue. */
const quieta = (e: EstadoCola) => !e.enviando && (!e.pendientes.length || e.sinInternet || e.vencida)

/** Lo que cambia en las copias al subir algo de una visita, o de una instalación. */
const DE_VISITA: readonly NombreApi[] = ['visita', 'campoVisita'], DE_SISTEMA: readonly NombreApi[] = ['instalacion', 'fichaSistema']
/** Cambia una copia, si la hay. Si mientras tanto salió o entró otra persona, sus copias ya se borraron: no se vuelven a dejar. */
async function toca<T>(yo: string, clave: string, f: (v: T) => T) {
  const v = await leerCopia<T>(COPIA_DATO + clave); if (v === null) return
  const x = f(v); if (x !== v && (await quienEra())?.id === yo) await guardarCopia(COPIA_DATO + clave, x)
}
/** De qué casa es una visita nueva, si la lista de sistemas está guardada. */
async function casaDe(id: string): Promise<Casa> {
  const q = (await leerCopia<Api.Flota>(`${COPIA_DATO}flota||`))?.sistemas.find((x) => x.id === id)
  return q ? { nombre: q.nombre, sector: q.sector, lat: q.latitud, lon: q.longitud } : { nombre: '—', sector: '', lat: 18.7, lon: -70.2 }
}
/**
 * Las copias, como quedan con lo que acaba de entrar. Pasa **antes** de que salga de la cola: si la red se va justo después, la app abierta sin señal
 * sigue enseñando lo hecho. Es lo mismo que hace la app abierta con lo que tiene en memoria.
 */
async function aplica(yo: string, p: Pendiente, r: unknown) {
  const id = p.visitaId, casa = p.tipo === 'agendar' ? await casaDe(p.sistema) : null
  await toca(yo, `visita|${id}|`, (v: Api.Visita) => enVisita(v, p, r))
  if (p.tipo === 'campo') await toca(yo, `campoVisita|${id}|`, (c: Api.CampoVisita) => enCampo(c, p, r, allaDe(yo, id)))
  await toca(yo, 'miAgenda||', (m: Api.MiAgenda) => enAgenda(m, p, r, yo, () => casa!))
  await toca(yo, `instalacion|${id}|`, (i: Api.InstalacionSistema) => enInstalacion(i, p, r))
  if (tocaFicha(p)) await toca(yo, `fichaSistema|${id}|`, (f: Api.FichaSistema) => enFicha(f, p))
}
/** Al terminar, las de verdad: lo que contesta el servidor de lo que se tocó. Solo las que ya estaban. Si no se puede, quedan las de arriba. */
async function refresca(fuente: Fuente, yo: string, subido: readonly Pendiente[]) {
  const pide = new Map<string, () => Promise<unknown>>([['miAgenda||', () => fuente.pedir('miAgenda')]])
  for (const p of subido) for (const n of [...DE_VISITA, ...DE_SISTEMA]) pide.set(`${n}|${p.visitaId}|`, () => fuente.pedir(n, { id: p.visitaId }))
  await Promise.all([...pide].map(async ([k, trae]) => { try {
      if (!(await disco.getItem(COPIA_DATO + k))) return
      const v = await trae()
      // Si mientras tanto salió o entró otra persona, sus copias ya se borraron: no se vuelven a dejar.
      if ((await quienEra())?.id === yo) await guardarCopia(COPIA_DATO + k, v)
    } catch { /* se queda la que había */ } }))
}

export async function subeTodo({ fuente, subidas, avisos }: Partes, token: string): Promise<Quedo> {
  const era = await quienEra(), colas = [subidas.cola, avisos.cola], subido: Pendiente[] = []
  if (!token || !era || !duenoDe(era)) return 'para'
  fuente.ponerToken(token); fuente.alVencer(() => colas.forEach((c) => c.vencer()))
  try {
    // Solo sale con la sesión de su dueño y con el papel que tenía. Si algo de eso cambió, que lo resuelva la app al abrirse.
    if (!mismoAcceso(era, await fuente.pedir('yo'))) return 'para'
  } catch (e) { return claseDeFallo(e) === 'sesion' ? 'para' : 'queda' }
  subidas.alEnviar(async (p, r) => { subido.push(p); if (era.rol === 'tecnico') anotaSubido(era.id, p, r); await aplica(era.id, p, r) })
  await Promise.all(colas.map(async (c) => {
    // Primero se lee lo guardado: antes de eso la cola parece vacía.
    await c.fotosEnEspera(); c.sesion(era.id); await c.vaciar()
    await new Promise<void>((si) => { const mira = () => { if (quieta(c.estado())) { deja(); si() } }, deja = c.escuchar(mira); mira() })
    c.cerrar()
  }))
  const E = colas.map((c) => c.estado())
  if (E.some((e) => e.vencida)) return 'para'
  if (subido.length) await refresca(fuente, era.id, subido)
  return E.some((e) => e.pendientes.length || e.sinDisco) ? 'queda' : 'listo'
}
