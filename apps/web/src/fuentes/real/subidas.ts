/** La cola de verdad: lo que el técnico hizo, guardado en el teléfono y subido cuando se puede. Base de las visitas. */
import type { Api } from '@electsun/contratos'
import { deNota } from '../../datos/visita.ts'
import { diaDe as numeroDe, larga } from './adaptar/tiempo.ts'
import { almacen } from './almacen.ts'
import { entradaDe } from './campo.ts'
import { claseDeFallo, crearCola, fotoEn, type Correo, type Pendiente, type Puesta, type Rechazo } from './cola.ts'
import { COPIA_VISITA, escribir, guardarCopia, leerCopia } from './copias.ts'
import { disco } from './disco.ts'
import { ErrorDatos, type Fuente } from './fuente.ts'

const COLA = 'electsun.cola', RECHAZOS = 'electsun.rechazos', NOMBRES = 'electsun.hallazgos'
/** Una lista guardada. Si está rota se aparta, no se pisa: ahí puede haber trabajo recuperable a mano. Nula: no hay nada que leer. */
async function lista<T>(clave: string): Promise<T[] | null> {
  const t = await disco.getItem(clave)
  if (!t) return null
  try { return JSON.parse(t) as T[] } catch { await escribir(`${clave}.rota`, t); return null }
}
const conArchivo = async (p: Pendiente): Promise<Pendiente> => { const f = fotoEn(p); if (!f) return p; const uri = await almacen.leer(f.clienteId, f.uri); return uri === f.uri ? p : { ...p, foto: { ...f, uri } } as Pendiente }
/** Una pestaña a la vez. `navigator.locks` solo existe con https: sin él se escribe igual, y dos envíos a la vez no duplican nada. */
const unaALaVez = (de: string) => async (que: 'escribir' | 'enviar', f: () => Promise<void>): Promise<boolean> => {
  const L = globalThis.navigator?.locks; if (!L) { await f(); return true }
  return L.request(`${de}.${que}`, { ifAvailable: que === 'enviar' }, async (q) => { if (!q) return false; await f(); return true })
}
/** Dónde guarda una cola lo que espera y lo que no entró, y cómo se entera de lo que hace otra pestaña. */
export const cajon = (espera: string, noEntro: string): Omit<Correo, 'enviar'> => ({
  // Lo apartado, antes: si la app se cierra entre las dos, está dos veces y no ninguna.
  async guardar({ pendientes, rechazos }) { await escribir(noEntro, JSON.stringify(rechazos)); await escribir(espera, JSON.stringify(pendientes)) },
  async leer() { const [p, r] = await Promise.all([lista<Pendiente>(espera), lista<Rechazo>(noEntro)]); return { pendientes: p ?? [], rechazos: r ?? [], nada: !p } },
  abrir: conArchivo, solo: unaALaVez(espera),
  alCambiar(f) { if (typeof addEventListener === 'function') addEventListener('storage', (e) => { if (e.key === espera || e.key === noEntro) f() }) },
})
/** Cómo se llama en el servidor lo que nació en este aparato. Se guardan los últimos: solo hace falta mientras quede algo suyo en la cola. */
const apuntados = async () => JSON.parse((await disco.getItem(NOMBRES)) ?? '{}') as Record<string, string>
const apunta = async (aqui: string, alli: string) => { await disco.setItem(NOMBRES, JSON.stringify(Object.fromEntries([...Object.entries(await apuntados()), [aqui, alli]].slice(-400)))) }
/** La foto de una avería suelta se hace antes de que el servidor le ponga nombre: se guarda con el del teléfono, y al subir se cambia por el suyo. */
export const DE_AQUI = 'hallazgo:@'
async function conNombre(p: Pendiente & { tipo: 'foto' }, noEntro: (hallazgo: string) => boolean): Promise<Pendiente & { tipo: 'foto' }> {
  if (!p.foto.campo.startsWith(DE_AQUI)) return p
  const suya = p.foto.campo.slice(DE_AQUI.length)
  // Su avería no entró: la foto sube igual, sin ella.
  return { ...p, foto: { ...p.foto, campo: noEntro(suya) ? '' : `hallazgo:${(await apuntados())[suya] ?? suya}` } }
}
const siDice = (...codigos: (string | number)[]) => (e: unknown) => { if (!(e instanceof ErrorDatos && codigos.some((q) => q === e.codigo || q === e.estado))) throw e; return null }
/** El servidor no quiso ese cambio de la instalación, y no lo va a querer. */
export const NO_VALE = 'cambio_no_vale'
/** Ya estaba enviada, o la oficina ya la cerró: un envío que llegó pero cuya respuesta se perdió. */
const yaEnviada = siDice('enviada', 'bloqueada'), /** Quitar lo que ya no está es haberlo quitado. */ yaNo = siDice(404)

/** La oficina ya la había tocado: no se pisa, se dice cómo está. */
const choque = (dice: string) => new ErrorDatos(409, 'cambio', dice)
const elDia = (d: string) => `el ${larga(numeroDe(d)).toLowerCase()}`
const comoQuedo = (v: Api.VisitaResumen) => `${v.dia ? `${elDia(v.dia)}` : 'sin día'}${v.tecnico ? `, con ${v.tecnico}` : ''}`
const ABIERTA = (v: Api.VisitaResumen) => v.estado !== 'cerrada' && v.estado !== 'cancelada'

export function crearSubidas(fuente: Fuente) {
  /** La oficina la había tocado: se mira cómo quedó, para decirlo. */
  async function porQueNo(id: string, era: Puesta, senal: AbortSignal): Promise<never> {
    const v = await fuente.pedir('visita', { id, senal }).catch(siDice(404, 'no_es_tu_visita'))
    if (!v) throw choque('No se cambió de día: la oficina la quitó de tu agenda.')
    if (v.estado === 'cancelada') throw choque(`No se cambió de día: la oficina la canceló${v.cancelada?.motivo ? ` (${v.cancelada.motivo})` : ''}.`)
    if (v.estado === 'cerrada') throw choque('No se cambió de día: la oficina ya la cerró.')
    // Con el mismo día y la misma persona, lo que cambió es lo que sabe el cliente.
    if ((v.dia ?? null) === era.dia && (v.tecnicoId === undefined || v.tecnicoId === era.tecnico)) throw choque(`No se cambió de día: la oficina habló con el cliente sobre ${v.dia ? elDia(v.dia) : 'esta visita'}${v.confirmada ? ' y lo confirmó' : ''}.`)
    throw choque(`No se cambió de día: la oficina ya la cambió. Ahora está ${comoQuedo(v)}.`)
  }
  /** Otro día para una visita. Con `era` va cómo se veía al decidirlo: si ya no está así, el servidor no la toca. */
  async function mueve(p: Pendiente & { tipo: 'mover' }, senal: AbortSignal) {
    const id = (await apuntados())[p.visitaId] ?? p.visitaId
    // La visita nueva de la que hablaba no llegó a crearse: ya está dicho en la suya.
    if (cola.estado().rechazos.some((r) => r.que.tipo === 'agendar' && r.que.visitaId === p.visitaId)) return null
    const { dia, tecnico, dicho, confirmada } = p.era
    try {
      return await fuente.pedir('moverVisita', { id, senal, entrada: { programada: p.programada, era: { dia, tecnicoId: tecnico, dicho: dicho && { desde: dicho.desde, hasta: dicho.hasta }, confirmada } } })
    } catch (e) {
      if (e instanceof ErrorDatos && ['cambio', 'bloqueada', 'no_es_tu_visita', 404].some((q) => q === e.codigo || q === e.estado)) return porQueNo(id, p.era, senal)
      throw e
    }
  }
  /** La visita nueva, si la casa no tiene ya otra que no se conocía. Va con el nombre puesto aquí: repetir el envío no la crea dos veces. */
  async function agenda(p: Pendiente & { tipo: 'agendar' }, senal: AbortSignal) {
    const L = await fuente.pedir('visitas', { id: p.sistema, senal }), otra = L.find((v) => ABIERTA(v) && v.id !== p.visitaId && !p.habia.includes(v.id))
    if (otra && !L.some((v) => v.id === p.visitaId)) throw choque(`No se creó: la oficina ya le puso una visita, ${comoQuedo(otra)}.`)
    const v = await fuente.pedir('crearVisita', { id: p.sistema, senal, entrada: { ...p.entrada, clienteId: p.visitaId } })
    await apunta(p.visitaId, v.id)
    return v
  }
  /** El servidor abre solo la avería de una pregunta contestada mal, sin saber lo que el técnico dijo de ella: va en la nota, en palabras. Se le dice con sus campos. */
  async function conLoDicho(v: Api.Visita, senal: AbortSignal): Promise<Api.Visita> {
    let L = v.hallazgos
    for (const h of v.hallazgos) {
      const n = h.campo && h.estado === 'abierto' ? v.respuestas[`${h.campo}:nota`] : null; if (typeof n !== 'string' || !n) continue
      const z = deNota(n), entrada = { ...(z.queda !== (h.queda ?? null) ? { queda: z.queda } : {}), ...(z.severidad && z.severidad !== h.severidad ? { severidad: z.severidad } : {}), ...(z.nota && z.nota !== h.descripcion ? { descripcion: z.nota.slice(0, 2000) } : {}) }
      if (!Object.keys(entrada).length) continue
      // Si no se puede corregir, la respuesta ya entró con su nota: no se aparta por esto.
      const x = await fuente.pedir('editarHallazgo', { id: h.id, senal, entrada }).catch((e: unknown) => { if (['red', 'sesion'].includes(claseDeFallo(e))) throw e; return null }); if (x) L = L.map((q) => (q.id === x.id ? x : q))
    }
    return { ...v, hallazgos: L }
  }
  const oyeEnvio = new Set<(p: Pendiente, r: unknown) => unknown>(), oyeSalida = new Set<(L: Pendiente[]) => void>(), oyeChoque = new Set<(p: Pendiente) => void>()
  /** Lo que la agenda no aceptó: se avisa para pedir de nuevo cómo quedó. */
  const choco = (p: Pendiente) => (e: unknown): never => { if (claseDeFallo(e) === 'rechazo' || claseDeFallo(e) === 'invalido') oyeChoque.forEach((f) => f(p)); throw e }
  const cola = crearCola({
    async enviar(p, senal) {
      const id = p.visitaId; let r: unknown = null, noEntro: Error | null = null
      switch (p.tipo) {
        case 'respuestas': r = await fuente.pedir('responder', { id, senal, entrada: { hecho: p.hecho, respuestas: p.respuestas } }); if (Object.keys(p.respuestas).some((k) => k.endsWith(':nota'))) r = await conLoDicho(r as Api.Visita, senal); break
        case 'campo': r = await fuente.pedir('guardarCampo', { id, senal, entrada: entradaDe(p.datos, p.hecho) }); break
        case 'foto': { const q = await conArchivo(p) as typeof p, f = await fuente.subirFoto(id, (await conNombre(q, (h) => cola.estado().rechazos.some((x) => x.que.tipo === 'hallazgo' && x.que.hallazgo.clienteId === h))).foto, senal).finally(() => { if (q !== p) URL.revokeObjectURL(q.foto.uri) }); await almacen.pasar(p.foto.clienteId, f.id).catch(() => {}); await apunta(p.foto.clienteId, f.id); r = f; break }
        case 'quitarFoto': await fuente.pedir('borrarFoto', { id: (await apuntados())[p.id] ?? p.id, senal }).catch(yaNo); break
        case 'cambios': r = await fuente.pedir('guardarCambios', { id, senal, entrada: p.cambios.map(({ descripcion: _d, ...c }) => c) }); break
        case 'cambio': r = await fuente.pedir('agregarCambio', { id, senal, entrada: p.cambio }); break
        case 'quitarCambio': r = await fuente.pedir('quitarCambio', { id: p.id, senal }).catch(yaNo); break
        case 'mover': r = await mueve(p, senal).catch(choco(p)); break
        case 'agendar': r = await agenda(p, senal).catch(choco(p)); break
        case 'hecho': await fuente.pedir('marcar', { senal, entrada: p.hecho }); break
        case 'desmarcar': await fuente.pedir('desmarcar', { id: p.id, senal }).catch(yaNo); break
        case 'empezar': r = await fuente.pedir('empezarVisita', { id, senal, entrada: { cuando: p.cuando } }); break
        // Qué llevar a una visita que ya es de otro no es trabajo hecho: no hay nada que guardar.
        case 'preparar': r = await fuente.pedir('prepararVisita', { id, senal, entrada: p.entrada }).catch(siDice('no_es_tu_visita')); break
        // Si la oficina ya le cambió el día o se la dio a otro, no hay nada que soltar.
        case 'soltar': await fuente.pedir('soltarVisita', { id, senal, entrada: p.soltada }).catch(siDice('cambio', 'no_es_tu_visita', 404)); break
        case 'noPuedo': await fuente.pedir('noPuedo', { senal, entrada: p.ausencia }); break
        // La hora y lo que quedó sin resolver son los del técnico, no los de cuando hubo señal. Si ya estaba enviada, se dice aparte.
        case 'enviar': r = await fuente.pedir('enviarVisita', { id, senal, entrada: { termine: p.termine } }).catch(yaEnviada); if (!r) await fuente.pedir('marcar', { senal, entrada: p.termine }); break
        case 'hallazgo': { const h = await fuente.pedir('anotarHallazgo', { id, senal, entrada: p.hallazgo }); await apunta(p.hallazgo.clienteId, h.id); r = h; break }
        case 'editarHallazgo': r = await fuente.pedir('editarHallazgo', { id: (await apuntados())[p.id] ?? p.id, senal, entrada: p.cambios }); break
        case 'quitarHallazgo': await fuente.pedir('quitarHallazgo', { id: (await apuntados())[p.id] ?? p.id, senal }).catch(yaNo); break
        case 'instalacion': {
          const x = await fuente.pedir('cambiarInstalacion', { id, senal, entrada: { cambios: p.cambios } }); r = x
          // Los demás ya están guardados: solo se dice de estos, y volver a mandarlos no sirve.
          if (x.rechazados.length) noEntro = new ErrorDatos(409, NO_VALE, [...new Set(x.rechazados.map((q) => q.mensaje))].join(' '))
          break
        }
        case 'dibujo': r = await fuente.pedir('guardarDibujo', { id, senal, entrada: p.dibujo }); break
        case 'lectura': r = await fuente.pedir('anotarLectura', { id, senal, entrada: p.lectura }); break
        case 'fotoPieza': { const q = await conArchivo(p) as typeof p, f = await fuente.subirFotoPieza(id, q.foto, senal).finally(() => { if (q !== p) URL.revokeObjectURL(q.foto.uri) }); await almacen.pasar(p.foto.clienteId, f.id).catch(() => {}); r = f; break }
      }
      // Ya está en el servidor: un fallo al refrescar la pantalla no lo devuelve a la cola.
      await Promise.all([...oyeEnvio].map((f) => f(p, r))).catch(() => {})
      if (noEntro) throw noEntro
    },
    ...cajon(COLA, RECHAZOS),
    salieron: (L) => oyeSalida.forEach((f) => f(L)),
  })
  return {
    cola,
    /** Avisa de cada envío que llegó, para traer la versión del servidor antes de que lo pendiente deje de verse. */
    alEnviar(f: (p: Pendiente, r: unknown) => unknown) { oyeEnvio.add(f); return () => { oyeEnvio.delete(f) } },
    /** Lo que mandó otra pestaña: aquí ya no espera, y lo que se sabe del servidor es de antes. */
    alSalir(f: (L: Pendiente[]) => void) { oyeSalida.add(f); return () => { oyeSalida.delete(f) } },
    /** Cómo se llama en el servidor algo que nació en este aparato. */
    async alla(id: string) { return (await apuntados())[id] ?? id },
    /** Un cambio de día o una visita nueva que no entró. */
    alChocar(f: (p: Pendiente) => void) { oyeChoque.add(f); return () => { oyeChoque.delete(f) } },
    /** La visita del servidor, guardada en el teléfono; sin señal, la copia. */
    async pedirVisita(id: string): Promise<Api.Visita> {
      try { const v = await fuente.pedir('visita', { id }); void guardarCopia(COPIA_VISITA + id, v); return v } catch (e) {
        const v = valeLaCopia(e) ? await leerCopia<Api.Visita>(COPIA_VISITA + id) : null
        if (v) return { ...v, fotos: await Promise.all(v.fotos.map(async (f) => ({ ...f, url: await almacen.leer(f.id, f.url) }))) }
        throw e
      }
    },
    /** Alguien decidió perderlo: la foto que no entró ya no se guarda. */
    async olvidarRechazo(r: Rechazo): Promise<void> { const f = fotoEn(r.que); if (await cola.olvidarRechazo(r) && f) await almacen.borrar(f.clienteId) },
  }
}
/** Sin señal, o con la sesión vencida, vale lo guardado en el teléfono. */
const valeLaCopia = (e: unknown) => ['red', 'sesion'].includes(claseDeFallo(e))
