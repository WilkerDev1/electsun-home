import { conAzar } from '../../ui/reintento.ts'
import { mirando, negar, SOLO_MIRAS } from '../../ui/mirar.ts'
import type { Api } from '@electsun/contratos'
import type { Parche } from './adaptar/cambios.ts'
import { sinClaves, type Datos } from './campo.ts'
import { ErrorDatos, type FotoNueva, type FotoPiezaNueva, type Peticion } from './fuente.ts'
import { uuid } from './uuid.ts'

type Accion =
  /** `hecho`: cuándo se contestó. Decide si pisa a lo de otro aparato. */
  | { tipo: 'respuestas'; visitaId: string; hecho?: string; respuestas: Record<string, Api.Respuesta> }
  | { tipo: 'foto'; visitaId: string; foto: FotoNueva }
  | { tipo: 'quitarFoto'; visitaId: string; id: string }
  | { tipo: 'hallazgo'; visitaId: string; hallazgo: Pick<Api.Hallazgo, 'tipo' | 'severidad' | 'titulo' | 'descripcion'> & { clienteId: string; equipoId?: string; queda?: 'aqui' | 'pendiente' } }
  | { tipo: 'editarHallazgo'; visitaId: string; id: string; cambios: NonNullable<Peticion<'editarHallazgo'>['entrada']> }
  | { tipo: 'quitarHallazgo'; visitaId: string; id: string }
  | { tipo: 'cambios'; visitaId: string; cambios: Api.CambioEquipo[] }
  /** Un equipo que sale o entra, de uno en uno. `descripcion`: cómo se enseña mientras no sube. */
  | { tipo: 'cambio'; visitaId: string; cambio: Api.EntradaCambioEquipo & { clienteId: string }; descripcion: string }
  | { tipo: 'quitarCambio'; visitaId: string; id: string }
  /** Lo anotado fuera de la hoja, dato a dato. `hecho`: cuándo se anotó, que es lo que decide si pisa a lo de otro aparato. */
  | { tipo: 'campo'; visitaId: string; hecho: string; datos: Datos }
  /** Salgo, llegué, no había nadie o terminé, con la hora en que pasó. */
  | { tipo: 'hecho'; visitaId: string; hecho: Api.EntradaHecho }
  | { tipo: 'desmarcar'; visitaId: string; id: string }
  /** `cuando`: a qué hora se tocó, que puede ser mucho antes de que haya señal. */
  | { tipo: 'empezar'; visitaId: string; cuando?: string }
  | { tipo: 'preparar'; visitaId: string; entrada: Api.EntradaPreparacion }
  /** La visita entera, para validar. `termine`: a qué hora acabó de verdad, que puede ser mucho antes de que haya señal. */
  | { tipo: 'enviar'; visitaId: string; termine: Api.EntradaHecho }
  | { tipo: 'soltar'; visitaId: string; soltada: Api.EntradaSoltar }
  | { tipo: 'noPuedo'; visitaId: string; ausencia: Api.EntradaNoPuedo }
  /** Otro día para una visita sin empezar. `era`: cómo se veía al decidirlo; si al subir ya no está así, no se manda. */
  | { tipo: 'mover'; visitaId: string; dia: string; programada: string; era: Puesta }
  /** Una visita nueva; `visitaId` es el nombre que le puso este aparato. `habia`: las abiertas que se le conocían a esa casa: si al subir hay otra, no se duplica. */
  | { tipo: 'agendar'; visitaId: string; dia: string; sistema: string; entrada: NonNullable<Peticion<'crearVisita'>['entrada']>; habia: string[] }
  // En los cuatro que siguen, `visitaId` es el sistema: no hace falta ninguna visita.
  /** Lo anotado, añadido o quitado en su instalación. `repone`: lo que había antes de cada `deshacer`, para verlo aquí mientras no sube. */
  | { tipo: 'instalacion'; visitaId: string; cambios: Api.CambioInstalacion[]; repone?: Record<string, Parche> }
  /** Dónde quedó cada cosa del dibujo: solo sale lo último de cada forma. */
  | { tipo: 'dibujo'; visitaId: string; dibujo: NonNullable<Peticion<'guardarDibujo'>['entrada']> }
  | { tipo: 'lectura'; visitaId: string; lectura: NonNullable<Peticion<'anotarLectura'>['entrada']> }
  | { tipo: 'fotoPieza'; visitaId: string; foto: FotoPiezaNueva }
  /** «Algo va mal», que va en su propia cola (`problemas.ts`). No es de ninguna visita: `visitaId` es su propio nombre. */
  | { tipo: 'problema'; visitaId: string; datos: Api.NuevoProblema; foto?: { clienteId: string; uri: string } }
/** El día de una visita, quién la lleva y lo que el cliente sabe de él. */
export interface Puesta { dia: string | null; tecnico: string | null; dicho: { desde: number; hasta: number } | null; confirmada: boolean }
/** Lo que el técnico hizo y todavía no llegó al servidor. `de`: quién lo hizo; solo sale con su sesión. */
export type Pendiente = Accion & {
  de?: string
  /** No sale antes de esta hora: lo que no tiene vuelta atrás espera a que pase su «Deshacer». */
  desde?: number
  /** Su nombre, que no se repite. Si cambia por dentro es otro: así se juntan las listas de dos pestañas sin mirar qué llevan. */
  n?: string
}
export interface Rechazo { que: Pendiente; motivo: string; /** Cuándo lo dijo el servidor. */ cuando?: string; codigo?: string }
export interface EnDisco { pendientes: readonly Pendiente[]; rechazos: readonly Rechazo[]; /** No había nada escrito, o no se entiende: de ahí no se deduce que algo se quitara. */ nada?: boolean }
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
const JUNTO = 60_000, CABE = 400_000, /** Los que admite una petición. */ CAMBIOS = 300
/** Cuánto se espera a que el servidor conteste antes de soltar el envío y volver a probar. Una conexión muda no avisa. */
const TOPE = 60_000, TOPE_FOTO = 240_000
/** Lo más que algo espera por si se deshace. Si faltara más, es que el reloj del teléfono se corrigió hacia atrás: ya se cumplió. */
const ESPERA_NORMAL = 30_000
export interface Correo {
  enviar: (p: Pendiente, senal: AbortSignal) => Promise<void>
  /** Si no puede escribir, que falle: no se calla. */
  guardar: (d: EnDisco) => Promise<void>
  /** Lo que hay escrito, tal cual. */
  leer: () => Promise<EnDisco>
  /** Deja listo para usar algo que se leyó: la dirección de una foto no sobrevive a recargar. */
  abrir?: (p: Pendiente) => Promise<Pendiente>
  /** Hace algo sin que otra pestaña lo haga a la vez. Escribir espera su turno; enviar, no: falso, ya hay otra enviando. */
  solo?: (que: 'escribir' | 'enviar', f: () => Promise<void>) => Promise<boolean>
  /** Otra pestaña escribió. */
  alCambiar?: (f: () => void) => void
  /** Lo que se veía aquí y ya mandó otra pestaña. */
  salieron?: (L: Pendiente[]) => void
}
/** La foto que lleva, si lleva una: su archivo está en el aparato. */
export const fotoEn = (p: Pendiente) => (p.tipo === 'foto' || p.tipo === 'fotoPieza' || p.tipo === 'problema' ? p.foto ?? null : null)
const nombreDe = (p: Pendiente) => p.n!, deRechazo = (r: Rechazo) => r.que.n!
/** El mismo contenido cambiado es otra cosa. */
const otra = <T extends Pendiente>(p: T): T => ({ ...p, n: uuid() })
/** Las dos listas en una: lo que falta en una y estaba la última vez que se miró, es que la otra lo quitó. Lo nuevo de aquí queda delante de lo que ya llevaba detrás. */
function mezcla<T>(aqui: readonly T[], alli: readonly T[], antes: ReadonlySet<string>, de: (x: T) => string): T[] {
  const M = new Map(aqui.map((x) => [de(x), x])), S = new Set(alli.map(de)), r = alli.flatMap((x) => { const m = M.get(de(x)); return m ? [m] : antes.has(de(x)) ? [] : [x] })
  aqui.forEach((x, i) => {
    if (S.has(de(x)) || antes.has(de(x))) return
    const sigue = aqui.slice(i + 1).find((y) => S.has(de(y))), k = sigue ? r.indexOf(sigue) : -1
    if (k < 0) r.push(x); else r.splice(k, 0, x)
  })
  return r
}

/**
 * Cola de subida. Guarda antes de mandar, manda en orden y se para al primer fallo de red o de sesión sin tirar nada.
 * Cada cosa tiene dueño: solo sale mientras su dueño está dentro, y se puede mandar dos veces sin duplicarla.
 * Las respuestas de una visita se juntan en un solo envío, pero nunca adelantan a lo que ya está saliendo.
 * Manda lo escrito en el aparato: antes de escribir se relee, por si hay otra pestaña abierta.
 */
export function crearCola(c: Correo) {
  let todos: readonly Pendiente[] = [], malos: readonly Rechazo[] = [], dueno: string | null = null, turno = 0
  let e: EstadoCola = { pendientes: [], enviando: false, sinInternet: false, rechazos: [], vencida: false, sinDisco: false }
  let saliendo: Pendiente | null = null, reloj: ReturnType<typeof setTimeout> | undefined, espera = 2000, cerrada = false
  let aLaVista = false, leido = false, lectura: Promise<void> | null = null, escritura: Promise<void> = Promise.resolve(), falloAlEscribir = false
  /** Lo que había escrito la última vez que se miró. */
  let habia: ReadonlySet<string> = new Set(), habiaMalos: ReadonlySet<string> = new Set()
  /** Fotos cuyo archivo no se pudo guardar: mientras no suban, solo viven en la memoria. */
  const sueltas = new Set<string>()
  const oyentes = new Set<() => void>()
  const mio = (p: Pendiente) => dueno !== null && p.de === dueno, sale = (p: Pendiente) => p.n === saliendo?.n
  const poner = (n: Partial<EstadoCola> = {}) => {
    e = { ...e, ...n, pendientes: todos.filter(mio), rechazos: malos.filter((r) => mio(r.que)), sinDisco: falloAlEscribir || todos.some((p) => sueltas.has(fotoEn(p)?.clienteId ?? '')) }
    oyentes.forEach((f) => f())
  }
  // Lo que dejó una versión anterior no tenía nombre: se le pone el del sitio donde está, que en todas las pestañas es el mismo.
  const conNombre = (p: Pendiente, donde: string): Pendiente => (p.n ? p : { ...p, n: `${donde}:${p.tipo}:${p.visitaId}` })
  const lee = async (): Promise<EnDisco> => { const d = await c.leer(); return { ...d, pendientes: d.pendientes.map((p, i) => conNombre(p, `p${i}`)), rechazos: d.rechazos.map((r, i) => (r.que.n ? r : { ...r, que: conNombre(r.que, `r${i}`) })) } }
  /** Junta lo escrito con lo de aquí. De una vez, sin esperas: nada se cuela entre leer y escribir. */
  function junta(d: EnDisco) {
    const antes = todos, nada = new Set<string>()
    if (d.nada) habia = habiaMalos = nada
    const idos = antes.filter((p) => habia.has(nombreDe(p)) && !d.pendientes.some((q) => q.n === p.n) && !d.rechazos.some((r) => r.que.n === p.n))
    todos = mezcla(antes, d.pendientes, habia, nombreDe); malos = mezcla(malos, d.rechazos, habiaMalos, deRechazo)
    habia = new Set(d.pendientes.map(nombreDe)); habiaMalos = new Set(d.rechazos.map(deRechazo)); reclamar()
    const nuevas = todos.filter((p) => !antes.includes(p)), dentro = idos.filter(mio)
    if (dentro.length) c.salieron?.(dentro)
    if (c.abrir) for (const p of [...nuevas, ...malos.map((r) => r.que).filter((p) => !abiertos.has(p.n!))]) { if (abiertos.has(p.n!)) continue; abiertos.add(p.n!); void c.abrir(p).then((q) => { if (q !== p) cambiaDe(p, q) }, () => {}) }
  }
  const abiertos = new Set<string>()
  /** La misma cosa, lista para verse. */
  const cambiaDe = (p: Pendiente, q: Pendiente) => { todos = todos.map((x) => (x.n === p.n ? { ...q, de: x.de } : x)); malos = malos.map((r) => (r.que.n === p.n ? { ...r, que: { ...q, de: r.que.de } } : r)); poner() }
  const enTurno = async (f: () => Promise<void>) => { if (c.solo) await c.solo('escribir', f); else await f() }
  /** Las escrituras van en fila: la última pedida es la que queda. */
  const guardar = () => (escritura = escritura.then(() => {
    // Sin haber podido leer lo de antes, escribir lo pisaría.
    if (!leido) throw new Error('sin leer')
    return enTurno(async () => { junta(await lee()); const d = { pendientes: todos, rechazos: malos }; await c.guardar(d); habia = new Set(d.pendientes.map(nombreDe)); habiaMalos = new Set(d.rechazos.map(deRechazo)) })
  }).then(() => { falloAlEscribir = false; poner() }, () => { falloAlEscribir = true; poner() }))
  const cambiar = (p: readonly Pendiente[], r = malos) => { todos = p.map((x) => (x.n ? x : otra(x))); malos = r; for (const x of todos) abiertos.add(x.n!); poner(); return guardar() }
  /** Lo que quedó de antes, una sola vez y antes de escribir nada. Si falla, se vuelve a intentar a la siguiente. */
  const cargar = () => (lectura ??= lee().then((d) => {
    // Si se apagó a medio apartar algo, está en las dos listas: vale como apartado.
    const P = d.pendientes.filter((p) => !d.rechazos.some((r) => r.que.n === p.n))
    leido = true; todos = [...P, ...todos]; malos = [...d.rechazos, ...malos]; habia = new Set(d.pendientes.map(nombreDe)); habiaMalos = new Set(d.rechazos.map(deRechazo)); reclamar()
    const L = [...P, ...d.rechazos.map((r) => r.que)]; for (const p of L) abiertos.add(p.n!)
    return c.abrir ? Promise.all(L.map((p) => c.abrir!(p).then((q) => { if (q !== p) cambiaDe(p, q) }, () => {}))).then(() => {}) : undefined
  }).then(() => { aLaVista = true; poner() }, () => { lectura = null; falloAlEscribir = true; poner() }))
  // Lo que dejó una versión anterior no tenía dueño: es de quien estaba.
  const reclamar = () => { if (dueno) todos = todos.map((p) => (p.de ? p : { ...p, de: dueno! })) }
  /** Lo escrito ahora mismo, junto con lo de aquí. */
  const relee = () => (escritura = escritura.then(() => (leido ? enTurno(async () => junta(await lee())) : undefined)).then(() => poner(), () => {}))
  c.alCambiar?.(() => { if (!leido || cerrada) return; void relee().then(() => { if (e.pendientes.length && !e.sinInternet) void vaciar() }) })

  /** El envío, con su tope. Al cumplirse se corta y cuenta como no haber llegado. */
  const conTope = (p: Pendiente) => new Promise<void>((si, no) => {
    const corte = new AbortController(), t = setTimeout(() => { no(new ErrorDatos(0, 'sin_respuesta', 'El servidor no contestó.')); corte.abort() }, fotoEn(p) ? TOPE_FOTO : TOPE)
    c.enviar(p, corte.signal).then(si, no).finally(() => clearTimeout(t))
  })
  const luego = (ms: number) => { clearTimeout(reloj); if (!cerrada) reloj = setTimeout(() => void vaciar(), ms) }
  async function vaciar(): Promise<void> {
    // Mirando como otro, lo de quien está dentro ni se lee ni sale.
    if (mirando) return
    await cargar()
    if (e.enviando) return
    if (!c.solo) return manda()
    // Otra pudo mandar algo sin que se supiera aquí: `storage` no siempre llega, y en Android la otra es un WebView sin pantalla.
    await relee()
    if (e.enviando) return
    // Otra pestaña está enviando: lo de aquí ya lo tiene, está en el mismo sitio. Se mira más tarde por si se cerró.
    if (!(await c.solo('enviar', manda)) && !e.enviando && todos.some(mio)) luego(2000)
  }
  async function manda(): Promise<void> {
    if (e.enviando) return
    clearTimeout(reloj); poner({ enviando: true })
    while (!e.vencida && (saliendo = todos.find(mio) ?? null)) {
      const esta = saliendo, mi = turno, falta = (esta.desde ?? 0) - Date.now(), menos = () => todos.filter((p) => p.n !== esta.n)
      if (falta > 0 && falta <= ESPERA_NORMAL) { saliendo = null; poner({ enviando: false }); luego(falta); return }
      try {
        await conTope(esta)
      } catch (x) {
        // Cambió la sesión mientras salía: el fallo no dice nada de esto. Se queda para su dueño.
        if (mi !== turno) continue
        const clase = claseDeFallo(x)
        if (clase === 'sesion') { poner({ vencida: true }); break }
        if (clase === 'red') { saliendo = null; poner({ enviando: false, sinInternet: true }); luego(conAzar(espera)); espera = Math.min(60_000, espera * 2); return }
        // El servidor rechaza el lote entero si una respuesta no vale: de una en una, y solo se aparta la mala.
        if (clase === 'invalido' && esta.tipo === 'respuestas' && Object.keys(esta.respuestas).length > 1) {
          await cambiar(todos.flatMap((p): Pendiente[] => (p.n !== esta.n ? [p] : Object.entries(esta.respuestas).map(([k, v]) => otra({ ...esta, respuestas: { [k]: v } })))))
          continue
        }
        // Lo mismo con lo anotado, y si es que algo no cabe.
        if (esta.tipo === 'campo' && Object.keys(esta.datos).length > 1 && (clase === 'invalido' || (x instanceof ErrorDatos && x.estado === 413))) {
          await cambiar(todos.flatMap((p): Pendiente[] => (p.n !== esta.n ? [p] : Object.entries(esta.datos).map(([k, v]) => otra({ ...esta, datos: { [k]: v } })))))
          continue
        }
        if (esta.tipo === 'instalacion' && esta.cambios.length > 1 && clase === 'invalido') {
          await cambiar(todos.flatMap((p): Pendiente[] => (p.n !== esta.n ? [p] : esta.cambios.map((c) => otra({ ...esta, cambios: [c] })))))
          continue
        }
        await cambiar(menos(), [...malos, { que: esta, motivo: x instanceof Error ? x.message : 'No se pudo guardar.', cuando: new Date().toISOString(), ...(x instanceof ErrorDatos ? { codigo: x.codigo } : {}) }])
        continue
      }
      espera = 2000
      if (e.sinInternet) poner({ sinInternet: false })
      await cambiar(menos())
    }
    saliendo = null; poner({ enviando: false })
  }

  return {
    estado: () => e,
    /** Lo que había guardado ya está en `estado()`: antes de eso, vacía no quiere decir nada. */
    leida: () => aLaVista,
    escuchar: (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } },
    /**
     * Quién está dentro. `null` al salir: lo suyo se queda guardado, sin enseñarse, hasta que vuelva.
     * Entrar (también de nuevo, tras vencer) reanuda el envío.
     */
    sesion(id: string | null) {
      if (mirando) return
      dueno = id; turno++; espera = 2000; clearTimeout(reloj)
      reclamar(); poner({ vencida: false, sinInternet: false })
      if (id) void vaciar()
    },
    /** El servidor no acepta la sesión: se para sin borrar nada. */
    vencer() { clearTimeout(reloj); poner({ vencida: true }) },
    vaciar,
    async agregar(a: Accion & { desde?: number }) {
      if (mirando) { negar(); throw new ErrorDatos(409, 'solo_mirar', SOLO_MIRAS) }
      await cargar()
      if (!dueno) throw new Error('Entra de nuevo para guardar.')
      const p = otra<Pendiente>({ ...a, de: dueno }), suyo = (x: Pendiente) => !sale(x) && x.de === p.de && x.visitaId === p.visitaId
      const cerca = (x: { hecho?: string }, y: { hecho?: string }) => !x.hecho || !y.hecho || Math.abs(Date.parse(x.hecho) - Date.parse(y.hecho)) < JUNTO
      // De cada respuesta y de cada dato anotado solo sale lo último. Lo de un mismo rato va junto; lo demás conserva su hora.
      if (p.tipo === 'respuestas') {
        const resto = todos.flatMap((x): Pendiente[] => { if (!suyo(x) || x.tipo !== 'respuestas' || !Object.keys(x.respuestas).some((k) => k in p.respuestas)) return [x]; const L = Object.entries(x.respuestas).filter(([k]) => !(k in p.respuestas)); return L.length ? [otra({ ...x, respuestas: Object.fromEntries(L) })] : [] }), w = resto.at(-1)
        await cambiar(w?.tipo === 'respuestas' && suyo(w) && cerca(w, p) ? [...resto.slice(0, -1), { ...p, respuestas: { ...w.respuestas, ...p.respuestas } }] : [...resto, p])
      } else if (p.tipo === 'campo') {
        const resto = todos.flatMap((x): Pendiente[] => { if (!suyo(x) || x.tipo !== 'campo' || !Object.keys(x.datos).some((k) => k in p.datos)) return [x]; const datos = sinClaves(x.datos, (k) => k in p.datos); return datos ? [otra({ ...x, datos })] : [] }), w = resto.at(-1)
        const juntas = w?.tipo === 'campo' && suyo(w) && cerca(w, p) && JSON.stringify(w.datos).length + JSON.stringify(p.datos).length < CABE
        await cambiar(juntas ? [...resto.slice(0, -1), { ...p, datos: { ...w.datos, ...p.datos } }] : [...resto, p])
      }
      else if (p.tipo === 'mover') {
        const nueva = todos.find((x) => suyo(x) && x.tipo === 'agendar'), antes = todos.find((x) => suyo(x) && x.tipo === 'mover')
        // La que aún no se creó se crea ya en ese día.
        if (nueva) await cambiar(todos.map((x) => (x === nueva && x.tipo === 'agendar' ? otra({ ...x, dia: p.dia, entrada: { ...x.entrada, programada: p.programada } }) : x)))
        // De dos cambios sin subir sale el último, comparado con lo que había antes del primero. Volver a donde estaba es no haberla movido.
        else { const era = antes?.tipo === 'mover' ? antes.era : p.era, resto = todos.filter((x) => x !== antes); await cambiar(p.dia === era.dia ? resto : [...resto, { ...p, era }]) }
      }
      // Lo de un mismo dibujo va junto y en el orden en que se hizo.
      else if (p.tipo === 'instalacion') {
        const ya = todos.findLast((x) => suyo(x) && x.tipo === 'instalacion')
        await cambiar(ya?.tipo === 'instalacion' && ya.cambios.length + p.cambios.length <= CAMBIOS ? todos.map((x) => (x === ya ? { ...p, cambios: [...ya.cambios, ...p.cambios], repone: { ...ya.repone, ...p.repone } } : x)) : [...todos, p])
      }
      else if (p.tipo === 'dibujo') await cambiar([...todos.filter((x) => !(suyo(x) && x.tipo === 'dibujo' && x.dibujo.forma === p.dibujo.forma)), p])
      // La lista de cambios se manda entera: la última pisa a la que aún no salió.
      else if (p.tipo === 'cambios') await cambiar([...todos.filter((x) => !(suyo(x) && x.tipo === 'cambios')), p])
      // Una avería que se corrige antes de subir sube ya corregida.
      else if (p.tipo === 'editarHallazgo' && todos.some((x) => suyo(x) && (x.tipo === 'hallazgo' ? x.hallazgo.clienteId === p.id : x.tipo === 'editarHallazgo' && x.id === p.id))) {
        const { queda, equipoId, descartar: _d, ...h } = p.cambios
        await cambiar(todos.map((x): Pendiente => (!suyo(x) ? x : x.tipo === 'hallazgo' && x.hallazgo.clienteId === p.id ? otra({ ...x, hallazgo: { ...x.hallazgo, ...h, ...(queda !== undefined ? { queda: queda ?? undefined } : {}), ...(equipoId !== undefined ? { equipoId: equipoId ?? undefined } : {}) } }) : x.tipo === 'editarHallazgo' && x.id === p.id ? otra({ ...x, cambios: { ...x.cambios, ...p.cambios } }) : x)))
      }
      // Una foto que se quita antes de subir no llega a salir.
      else if (p.tipo === 'quitarFoto' && todos.some((x) => suyo(x) && x.tipo === 'foto' && x.foto.clienteId === p.id)) await cambiar(todos.flatMap((x): Pendiente[] => { if (!suyo(x)) return [x]; if (x.tipo === 'foto' && x.foto.clienteId === p.id) return []; if (x.tipo !== 'campo' || !(`marcas.${p.id}` in x.datos)) return [x]; const datos = sinClaves(x.datos, (k) => k === `marcas.${p.id}`); return datos ? [otra({ ...x, datos })] : [] }))
      // Lo que se marca y se quita sin haber salido no llega a contarse.
      else if ((p.tipo === 'desmarcar' || p.tipo === 'quitarCambio') && todos.some((x) => suyo(x) && idDe(x) === p.id)) await cambiar(todos.filter((x) => !(suyo(x) && idDe(x) === p.id)))
      else await cambiar([...todos, p])
      void vaciar()
    },
    /** Retira algo propio que aún no ha salido. Falso: ya salió, o está saliendo. */
    async retirar(cual: (p: Pendiente) => boolean): Promise<boolean> {
      await cargar()
      const fuera = new Set(todos.filter((p) => mio(p) && !sale(p) && cual(p)).map(nombreDe))
      if (fuera.size) { await cambiar(todos.filter((p) => !fuera.has(p.n!))); void vaciar() }
      return fuera.size > 0
    },
    /**
     * Vuelve a mandar lo que no entró, en el orden en que se hizo y antes que lo de después. Primero vuelve a la cola y luego deja de
     * estar apartado: si la app se cierra en medio, está en las dos listas y no en ninguna.
     */
    async reintentar(L: readonly Rechazo[]): Promise<void> {
      await cargar()
      const N = new Set(L.map(deRechazo)), suyos = malos.filter((r) => N.has(deRechazo(r)) && mio(r.que)); if (!suyos.length) return
      const i = todos.findIndex((p) => mio(p) && !sale(p)), k = i < 0 ? todos.length : i, resto = (r: Rechazo) => !suyos.includes(r)
      await cambiar([...todos.slice(0, k), ...suyos.map((r) => r.que), ...todos.slice(k)]); await cambiar(todos, malos.filter(resto)); espera = 2000; void vaciar()
    },
    /** Descarta un rechazo propio, y ningún otro. Falso: ya no estaba. */
    async olvidarRechazo(r: Rechazo): Promise<boolean> {
      await cargar()
      const q = malos.find((x) => deRechazo(x) === deRechazo(r) && mio(x.que)); if (!q) return false
      await cambiar(todos, malos.filter((x) => x !== q)); return true
    },
    /** Cuánto hay guardado de alguien, sin decir qué. */
    async porSubirDe(id: string) { await cargar(); return todos.filter((p) => !p.de || p.de === id).length },
    /** Los archivos de foto que todavía hacen falta, de cualquier cuenta. */
    async fotosEnEspera() {
      await cargar()
      return new Set([...todos, ...malos.map((r) => r.que)].flatMap((p) => fotoEn(p)?.clienteId ?? []))
    },
    /** El archivo de una foto no se pudo guardar en el teléfono. */
    fotoSinDisco(clienteId: string) { sueltas.add(clienteId); poner() },
    cerrar: () => { cerrada = true; clearTimeout(reloj) },
  }
}

const idDe = (p: Pendiente) => (p.tipo === 'hecho' ? p.hecho.id : p.tipo === 'cambio' ? p.cambio.clienteId : null)
/** Lo que hay que llevar, con las marcas que aún no han subido. */
export const conMarcas = (L: readonly Api.ItemLlevar[], pendientes: readonly Pendiente[], visitaId: string): Api.ItemLlevar[] =>
  pendientes.reduce((r, p) => (p.tipo === 'preparar' && p.visitaId === visitaId && p.entrada.llevar ? r.map((l) => { const x = p.entrada.llevar![l.id]; return x?.listo === undefined ? l : { ...l, listo: x.listo } }) : r), [...L])

/** La visita como la ve el técnico: lo del servidor con lo suyo encima, aunque no haya salido. */
/** `id`: con cuál se guardó aquí. La respuesta puede traer otro, si lo suyo se guardó en una visita aparte. */
export function conPendientes(v: Api.Visita, pendientes: readonly Pendiente[], ahora: string, id = v.id): Api.Visita {
  const r = { ...v, respuestas: { ...v.respuestas }, fotos: [...v.fotos], hallazgos: [...v.hallazgos], cambios: [...v.cambios], llevar: v.llevar && conMarcas(v.llevar, pendientes, id) }
  for (const p of pendientes) {
    if (p.visitaId !== id) continue
    // Lo que alguien tocó ya no es del inversor.
    if (p.tipo === 'respuestas') { Object.assign(r.respuestas, p.respuestas); if (r.delInversor) r.delInversor = r.delInversor.filter((k) => !(k in p.respuestas)) }
    else if (p.tipo === 'foto') { if (!r.fotos.some((f) => f.id === p.foto.clienteId)) r.fotos.push({ id: p.foto.clienteId, url: p.foto.uri, tipo: p.foto.tipo, rotulo: p.foto.rotulo, tomada: p.foto.tomada ?? ahora, sha256: '', campo: p.foto.campo || null }) }
    else if (p.tipo === 'quitarFoto') r.fotos = r.fotos.filter((f) => f.id !== p.id)
    else if (p.tipo === 'cambios') r.cambios = p.cambios
    else if (p.tipo === 'cambio') { if (!r.cambios.some((x) => x.id === p.cambio.clienteId)) { const { clienteId, ...x } = p.cambio; r.cambios.push({ ...x, id: clienteId, descripcion: p.descripcion }) } }
    else if (p.tipo === 'quitarCambio') r.cambios = r.cambios.filter((x) => x.id !== p.id)
    else if (p.tipo === 'enviar') r.estado = 'pendiente_validacion'
    else if (p.tipo === 'empezar') { if (r.estado === 'programada') r.estado = 'en_curso' }
    else if (p.tipo === 'hallazgo' && !r.hallazgos.some((x) => x.id === p.hallazgo.clienteId)) { const { clienteId, ...h } = p.hallazgo; r.hallazgos.push({ id: clienteId, ...h, queda: h.queda ?? null, campo: null, estado: 'abierto', fotos: [] }) }
    else if (p.tipo === 'editarHallazgo') { const { descartar: _d, ...h } = p.cambios; r.hallazgos = r.hallazgos.map((x) => (x.id === p.id ? { ...x, ...h } : x)) }
    else if (p.tipo === 'quitarHallazgo') r.hallazgos = r.hallazgos.filter((x) => x.id !== p.id)
  }
  return r
}
