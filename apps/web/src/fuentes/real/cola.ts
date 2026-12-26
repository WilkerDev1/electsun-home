import type { Api } from '@electsun/contratos'
import { sinClaves, type Datos } from './campo.ts'
import { ErrorDatos, type FotoNueva } from './fuente.ts'

type Accion =
  | { tipo: 'respuestas'; visitaId: string; respuestas: Record<string, Api.Respuesta> }
  | { tipo: 'foto'; visitaId: string; foto: FotoNueva }
  | { tipo: 'quitarFoto'; visitaId: string; id: string }
  | { tipo: 'hallazgo'; visitaId: string; hallazgo: Pick<Api.Hallazgo, 'tipo' | 'severidad' | 'titulo' | 'descripcion'> & { clienteId: string; equipoId?: string } }
  | { tipo: 'cambios'; visitaId: string; cambios: Api.CambioEquipo[] }
  /** Un equipo que sale o entra, de uno en uno. `descripcion`: cómo se enseña mientras no sube. */
  | { tipo: 'cambio'; visitaId: string; cambio: Api.EntradaCambioEquipo & { clienteId: string }; descripcion: string }
  | { tipo: 'quitarCambio'; visitaId: string; id: string }
  /** Lo anotado fuera de la hoja, dato a dato. `hecho`: cuándo se anotó, que es lo que decide si pisa a lo de otro aparato. */
  | { tipo: 'campo'; visitaId: string; hecho: string; datos: Datos }
  /** Salgo, llegué, no había nadie o terminé, con la hora en que pasó. */
  | { tipo: 'hecho'; visitaId: string; hecho: Api.EntradaHecho }
  | { tipo: 'desmarcar'; visitaId: string; id: string }
  | { tipo: 'empezar'; visitaId: string }
  | { tipo: 'preparar'; visitaId: string; entrada: Api.EntradaPreparacion }
  /** La visita entera, para validar. `termine`: a qué hora acabó de verdad, que puede ser mucho antes de que haya señal. */
  | { tipo: 'enviar'; visitaId: string; termine: Api.EntradaHecho }
  | { tipo: 'noPuedo'; visitaId: string; ausencia: Api.EntradaNoPuedo }
/** Lo que el técnico hizo y todavía no llegó al servidor. `de`: quién lo hizo; solo sale con su sesión. */
export type Pendiente = Accion & { de?: string; /** No sale antes de esta hora: lo que no tiene vuelta atrás espera a que pase su «Deshacer». */ desde?: number }
export interface Rechazo { que: Pendiente; motivo: string; /** Cuándo lo dijo el servidor. */ cuando?: string }
export interface EnDisco { pendientes: readonly Pendiente[]; rechazos: readonly Rechazo[] }
export interface EstadoCola {
  /** Lo de quien está usando la app. Lo de otras cuentas se guarda, pero no se enseña ni se manda. */
  pendientes: readonly Pendiente[]
  enviando: boolean
  /** El último intento no llegó. */
  sinInternet: boolean
  /** Lo que el servidor no aceptó: queda guardado hasta que se da por visto. */
  rechazos: readonly Rechazo[]
  /** El servidor ya no acepta la sesión: nada sale hasta volver a entrar. */
  vencida: boolean
  /** El teléfono no pudo escribirlo: solo está en la memoria, cerrar la app lo perdería. */
  sinDisco: boolean
}
/** Qué hacer con un envío que falla: volver a intentarlo, parar hasta que se entre de nuevo, revisar el dato o apartarlo. */
export type Fallo = 'red' | 'sesion' | 'invalido' | 'rechazo'
export function claseDeFallo(e: unknown): Fallo {
  if (!(e instanceof ErrorDatos)) return 'red'
  if (e.estado === 401) return 'sesion'
  if (e.estado === 400) return 'invalido'
  return e.estado === 0 || e.estado === 408 || e.estado === 429 || e.estado >= 500 ? 'red' : 'rechazo'
}
/** Lo anotado con menos de esto entre medias sale junto, mientras quepa en una petición (el servidor admite 1 MB). */
const JUNTO = 60_000, CABE = 400_000
export interface Correo {
  enviar: (p: Pendiente) => Promise<void>
  /** Si no puede escribir, que falle: no se calla. */
  guardar: (d: EnDisco) => Promise<void>
  leer: () => Promise<EnDisco>
}

/**
 * Cola de subida. Guarda antes de mandar, manda en orden y se para al primer fallo de red o de sesión sin tirar nada.
 * Cada cosa tiene dueño: solo sale mientras su dueño está dentro, y se puede mandar dos veces sin duplicarla.
 * Las respuestas de una visita se juntan en un solo envío, pero nunca adelantan a lo que ya está saliendo.
 */
export function crearCola(c: Correo) {
  let todos: readonly Pendiente[] = [], malos: readonly Rechazo[] = [], dueno: string | null = null, turno = 0
  let e: EstadoCola = { pendientes: [], enviando: false, sinInternet: false, rechazos: [], vencida: false, sinDisco: false }
  let saliendo: Pendiente | null = null, reloj: ReturnType<typeof setTimeout> | undefined, espera = 2000
  let leido = false, lectura: Promise<void> | null = null, escritura: Promise<void> = Promise.resolve(), falloAlEscribir = false
  /** Fotos cuyo archivo no se pudo guardar: mientras no suban, solo viven en la memoria. */
  const sueltas = new Set<string>()
  const oyentes = new Set<() => void>()
  const mio = (p: Pendiente) => dueno !== null && p.de === dueno
  const poner = (n: Partial<EstadoCola> = {}) => {
    e = { ...e, ...n, pendientes: todos.filter(mio), rechazos: malos.filter((r) => mio(r.que)), sinDisco: falloAlEscribir || todos.some((p) => p.tipo === 'foto' && sueltas.has(p.foto.clienteId)) }
    oyentes.forEach((f) => f())
  }
  /** Las escrituras van en fila: la última pedida es la que queda. */
  const guardar = () => (escritura = escritura.then(async () => {
    // Sin haber podido leer lo de antes, escribir lo pisaría.
    if (!leido) throw new Error('sin leer')
    await c.guardar({ pendientes: todos, rechazos: malos })
  }).then(() => { falloAlEscribir = false; poner() }, () => { falloAlEscribir = true; poner() }))
  const cambiar = (p: readonly Pendiente[], r = malos) => { todos = p; malos = r; poner(); return guardar() }
  /** Lo que quedó de antes, una sola vez y antes de escribir nada. Si falla, se vuelve a intentar a la siguiente. */
  const cargar = () => (lectura ??= c.leer().then((d) => {
    leido = true; todos = [...d.pendientes, ...todos]; malos = [...d.rechazos, ...malos]; reclamar(); poner()
  }, () => { lectura = null; falloAlEscribir = true; poner() }))
  // Lo que dejó una versión anterior no tenía dueño: es de quien estaba.
  const reclamar = () => { if (dueno) todos = todos.map((p) => (p.de ? p : { ...p, de: dueno! })) }

  async function vaciar(): Promise<void> {
    await cargar()
    if (e.enviando) return
    clearTimeout(reloj); poner({ enviando: true })
    while (!e.vencida && (saliendo = todos.find(mio) ?? null)) {
      const esta = saliendo, mi = turno, falta = (esta.desde ?? 0) - Date.now()
      if (falta > 0) { saliendo = null; poner({ enviando: false }); reloj = setTimeout(() => void vaciar(), falta); return }
      try {
        await c.enviar(esta)
      } catch (x) {
        // Cambió la sesión mientras salía: el fallo no dice nada de esto. Se queda para su dueño.
        if (mi !== turno) continue
        const clase = claseDeFallo(x)
        if (clase === 'sesion') { poner({ vencida: true }); break }
        if (clase === 'red') { saliendo = null; poner({ enviando: false, sinInternet: true }); clearTimeout(reloj); reloj = setTimeout(() => void vaciar(), espera); espera = Math.min(60_000, espera * 2); return }
        // El servidor rechaza el lote entero si una respuesta no vale: de una en una, y solo se aparta la mala.
        if (clase === 'invalido' && esta.tipo === 'respuestas' && Object.keys(esta.respuestas).length > 1) {
          await cambiar(todos.flatMap((p): Pendiente[] => (p !== esta ? [p] : Object.entries(esta.respuestas).map(([k, v]) => ({ ...esta, respuestas: { [k]: v } })))))
          continue
        }
        // Lo mismo con lo anotado, y si es que algo no cabe.
        if (esta.tipo === 'campo' && Object.keys(esta.datos).length > 1 && (clase === 'invalido' || (x instanceof ErrorDatos && x.estado === 413))) {
          await cambiar(todos.flatMap((p): Pendiente[] => (p !== esta ? [p] : Object.entries(esta.datos).map(([k, v]) => ({ ...esta, datos: { [k]: v } })))))
          continue
        }
        await cambiar(todos.filter((p) => p !== esta), [...malos, { que: esta, motivo: x instanceof Error ? x.message : 'No se pudo guardar.', cuando: new Date().toISOString() }])
        continue
      }
      espera = 2000
      if (e.sinInternet) poner({ sinInternet: false })
      await cambiar(todos.filter((p) => p !== esta))
    }
    saliendo = null; poner({ enviando: false })
  }

  return {
    estado: () => e,
    escuchar: (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } },
    /**
     * Quién está dentro. `null` al salir: lo suyo se queda guardado, sin enseñarse, hasta que vuelva.
     * Entrar (también de nuevo, tras vencer) reanuda el envío.
     */
    sesion(id: string | null) {
      dueno = id; turno++; espera = 2000; clearTimeout(reloj)
      reclamar(); poner({ vencida: false, sinInternet: false })
      if (id) void vaciar()
    },
    /** El servidor no acepta la sesión: se para sin borrar nada. */
    vencer() { clearTimeout(reloj); poner({ vencida: true }) },
    vaciar,
    async agregar(a: Accion & { desde?: number }) {
      await cargar()
      if (!dueno) throw new Error('Entra de nuevo para guardar.')
      const p: Pendiente = { ...a, de: dueno }, u = todos.at(-1)
      const suyo = (x: Pendiente) => x !== saliendo && x.de === p.de
      if (p.tipo === 'respuestas' && u?.tipo === 'respuestas' && u.visitaId === p.visitaId && suyo(u)) await cambiar([...todos.slice(0, -1), { ...u, respuestas: { ...u.respuestas, ...p.respuestas } }])
      // De cada dato anotado solo sale lo último. Lo de un mismo rato va junto; lo demás conserva su hora.
      else if (p.tipo === 'campo') {
        const resto = todos.flatMap((x): Pendiente[] => { if (!suyo(x) || x.tipo !== 'campo' || x.visitaId !== p.visitaId) return [x]; const datos = sinClaves(x.datos, (k) => k in p.datos); return datos ? [{ ...x, datos }] : [] }), w = resto.at(-1)
        const juntas = w?.tipo === 'campo' && w !== saliendo && w.de === p.de && w.visitaId === p.visitaId && Math.abs(Date.parse(p.hecho) - Date.parse(w.hecho)) < JUNTO && JSON.stringify(w.datos).length + JSON.stringify(p.datos).length < CABE
        await cambiar(juntas ? [...resto.slice(0, -1), { ...p, datos: { ...w.datos, ...p.datos } }] : [...resto, p])
      }
      // La lista de cambios se manda entera: la última pisa a la que aún no salió.
      else if (p.tipo === 'cambios') await cambiar([...todos.filter((x) => !(suyo(x) && x.tipo === 'cambios' && x.visitaId === p.visitaId)), p])
      // Una foto que se quita antes de subir no llega a salir.
      else if (p.tipo === 'quitarFoto' && todos.some((x) => suyo(x) && x.tipo === 'foto' && x.foto.clienteId === p.id)) await cambiar(todos.flatMap((x): Pendiente[] => { if (!suyo(x)) return [x]; if (x.tipo === 'foto' && x.foto.clienteId === p.id) return []; if (x.tipo !== 'campo') return [x]; const datos = sinClaves(x.datos, (k) => k === `marcas.${p.id}`); return datos ? [{ ...x, datos }] : [] }))
      // Lo que se marca y se quita sin haber salido no llega a contarse.
      else if ((p.tipo === 'desmarcar' || p.tipo === 'quitarCambio') && todos.some((x) => suyo(x) && idDe(x) === p.id)) await cambiar(todos.filter((x) => !(suyo(x) && idDe(x) === p.id)))
      else await cambiar([...todos, p])
      void vaciar()
    },
    /** Retira algo propio que aún no ha salido. Falso: ya salió, o está saliendo. */
    async retirar(cual: (p: Pendiente) => boolean): Promise<boolean> {
      await cargar()
      const fuera = todos.filter((p) => mio(p) && p !== saliendo && cual(p))
      if (fuera.length) { await cambiar(todos.filter((p) => !fuera.includes(p))); void vaciar() }
      return fuera.length > 0
    },
    /** Da por vistos los rechazos propios y los devuelve, para soltar lo que ocupaban. */
    async olvidarRechazos() {
      const vistos = malos.filter((r) => mio(r.que))
      await cambiar(todos, malos.filter((r) => !mio(r.que)))
      return vistos
    },
    /** Descarta un rechazo propio, y ningún otro. Falso: ya no estaba. */
    async olvidarRechazo(r: Rechazo): Promise<boolean> {
      await cargar()
      if (!malos.includes(r) || !mio(r.que)) return false
      await cambiar(todos, malos.filter((q) => q !== r)); return true
    },
    /** Cuánto hay guardado de alguien, sin decir qué. */
    async porSubirDe(id: string) { await cargar(); return todos.filter((p) => !p.de || p.de === id).length },
    /** Los archivos de foto que todavía hacen falta, de cualquier cuenta. */
    async fotosEnEspera() {
      await cargar()
      return new Set([...todos, ...malos.map((r) => r.que)].flatMap((p) => (p.tipo === 'foto' ? [p.foto.clienteId] : [])))
    },
    /** El archivo de una foto no se pudo guardar en el teléfono. */
    fotoSinDisco(clienteId: string) { sueltas.add(clienteId); poner() },
    cerrar: () => clearTimeout(reloj),
  }
}

const idDe = (p: Pendiente) => (p.tipo === 'hecho' ? p.hecho.id : p.tipo === 'cambio' ? p.cambio.clienteId : null)
/** Lo que hay que llevar, con las marcas que aún no han subido. */
export const conMarcas = (L: readonly Api.ItemLlevar[], pendientes: readonly Pendiente[], visitaId: string): Api.ItemLlevar[] =>
  pendientes.reduce((r, p) => (p.tipo === 'preparar' && p.visitaId === visitaId && p.entrada.llevar ? r.map((l) => { const x = p.entrada.llevar![l.id]; return x?.listo === undefined ? l : { ...l, listo: x.listo } }) : r), [...L])

/** La visita como la ve el técnico: lo del servidor con lo suyo encima, aunque no haya salido. */
export function conPendientes(v: Api.Visita, pendientes: readonly Pendiente[], ahora: string): Api.Visita {
  const r = { ...v, respuestas: { ...v.respuestas }, fotos: [...v.fotos], hallazgos: [...v.hallazgos], cambios: [...v.cambios], llevar: v.llevar && conMarcas(v.llevar, pendientes, v.id) }
  for (const p of pendientes) {
    if (p.visitaId !== v.id) continue
    if (p.tipo === 'respuestas') Object.assign(r.respuestas, p.respuestas)
    else if (p.tipo === 'foto') { if (!r.fotos.some((f) => f.id === p.foto.clienteId)) r.fotos.push({ id: p.foto.clienteId, url: p.foto.uri, tipo: p.foto.tipo, rotulo: p.foto.rotulo, tomada: p.foto.tomada ?? ahora, sha256: '', campo: p.foto.campo || null }) }
    else if (p.tipo === 'quitarFoto') r.fotos = r.fotos.filter((f) => f.id !== p.id)
    else if (p.tipo === 'cambios') r.cambios = p.cambios
    else if (p.tipo === 'cambio') { if (!r.cambios.some((x) => x.id === p.cambio.clienteId)) { const { clienteId, ...x } = p.cambio; r.cambios.push({ ...x, id: clienteId, descripcion: p.descripcion }) } }
    else if (p.tipo === 'quitarCambio') r.cambios = r.cambios.filter((x) => x.id !== p.id)
    else if (p.tipo === 'enviar') r.estado = 'pendiente_validacion'
    else if (p.tipo === 'empezar') { if (r.estado === 'programada') r.estado = 'en_curso' }
    else if (p.tipo === 'hallazgo' && !r.hallazgos.some((x) => x.id === p.hallazgo.clienteId)) { const { clienteId, ...h } = p.hallazgo; r.hallazgos.push({ id: clienteId, ...h, estado: 'abierto', fotos: [] }) }
  }
  return r
}
