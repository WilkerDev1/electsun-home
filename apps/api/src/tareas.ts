/** Lo que el servidor hace solo, con su reloj. */
import { abrirCallado, abrirSinComunicacion, MINUTOS_SIN_COMUNICACION } from './alertas.ts'
import type { Ctx } from './contexto.ts'
import { cargarFunciones } from './funciones.ts'
import { cargarCuotas } from './consultas/cuotas.ts'
import { revisarVencimientos } from './consultas/equipos.ts'
import { lectores } from './consultas/enlaces.ts'
import { consolidar, purgar, rehacerRepartos } from './consultas/historia.ts'
import { anotarPronosticos } from './consultas/pronostico.ts'
import { anotarConexion } from './consultas/conexion.ts'
import { compararATiempo } from './consultas/iguales.ts'
import { rehacerSaludes } from './consultas/salud.ts'
import { traerSol } from './clima/nasa.ts'
import { duermeAhora } from './consultas/situacion.ts'
import { alimentarFlota } from './datos/flota-demo.ts'
import { purgarAvisos } from './avisos/enviar.ts'

/** Cada cuánto se rehace la salud de todos. Un aviso nuevo adelanta la de su sistema. */
const MINUTOS_SALUD = 10
export const avisar = (e: Error) => console.error('tarea periódica:', e.message)

export function tareas(ctx: Ctx, despachar: () => Promise<unknown>) {
  /** Lo que no depende de que llegue nada: silencios, vencimientos y limpieza. */
  async function vigilar() {
    // Otro proceso sobre la misma base (el de respaldo al devolverla) pudo cambiarlas.
    await cargarFunciones(ctx)
    await alimentarFlota(ctx)
    const todos = await lectores(ctx, undefined)
    const alguno = (l: (typeof todos)[number], limite: number) => todos.some((x) => x !== l && x.link.sistemaId === l.link.sistemaId && !!x.link.ultimaLectura && x.link.ultimaLectura.getTime() > limite)
    // Con el servidor parado no había quien los oyera: los minutos de silencio cuentan desde que atiende.
    const callado = (desde: Date) => ctx.ahora().getTime() - Math.max(desde.getTime(), ctx.arranque.getTime()) > MINUTOS_SIN_COMUNICACION * 60_000
    // Los cortes son del Link, lea uno o varios.
    for (const { link: l } of new Map(todos.map((x) => [x.link.linkId, x])).values()) {
      // Se fue sin que nadie lo viera (con el servidor parado, por ejemplo): el corte se cuenta desde que dejó de verse.
      if (!l.enLinea && l.registradoDesde && l.visto && callado(l.visto)) await anotarConexion(ctx, l, false, l.visto)
    }
    for (const x of todos) {
      const { link: l, canal } = x
      // De varios en un cable, uno puede no haber contestado nunca: cuenta desde que se vinculó, si los demás sí.
      const desde = l.ultimaLectura ?? (canal ? l.vinculado : null)
      if (!l.sistemaId || !desde || !callado(desde)) continue
      // Con otro que sí se lee, el sistema no se ha quedado sin conexión: es ese inversor el que no contesta.
      if (alguno(x, desde.getTime())) {
        if (alguno(x, ctx.ahora().getTime() - MINUTOS_SIN_COMUNICACION * 60_000) && !(await duermeAhora(ctx, l.sistemaId, l))) await abrirCallado(ctx, l.sistemaId, l.linkId, desde, canal)
        continue
      }
      if (l.ultimaLectura && !(await duermeAhora(ctx, l.sistemaId, l))) await abrirSinComunicacion(ctx, l.sistemaId, l.ultimaLectura)
    }
    await consolidar(ctx)
    await compararATiempo(ctx)
    await rehacerRepartos(ctx)
    await rehacerSaludes(ctx)
  }
  async function mantener() {
    await revisarVencimientos(ctx)
    await cargarCuotas(ctx)
    await purgar(ctx)
    await purgarAvisos(ctx)
  }
  const relojes: NodeJS.Timeout[] = []
  // La salud de todos se rehace aparte y en fila: la lista solo la lee.
  let ronda = Promise.resolve()
  const rondaDeSalud = () => { ronda = ronda.then(() => rehacerSaludes(ctx, true)).catch(avisar) }
  // Puede esperar a un servicio de fuera: va detrás, sin frenar el arranque.
  const rondaDePronosticos = () => { ronda = ronda.then(() => anotarPronosticos(ctx)).catch(avisar) }
  // El sol de los días pasados, una vez al día. Por su cuenta: depende de un servicio de fuera. Si falla, a la siguiente.
  const corte = new AbortController()
  let solTraido = 0, sol = Promise.resolve()
  const rondaDeSol = () => {
    sol = sol.then(async () => {
      if (corte.signal.aborted || ctx.ahora().getTime() - solTraido < 20 * 3_600_000) return
      const nuevos = await traerSol(ctx, corte.signal)
      solTraido = ctx.ahora().getTime()
      // Lo que llegó de días atrás puede cambiar la salud de hoy.
      if (nuevos) rondaDeSalud()
    }).catch((e: Error) => { if (!corte.signal.aborted) avisar(e) })
  }
  async function empezar() {
    // Antes que nada, para que la flota de la demostración no arranque «sin conexión».
    await alimentarFlota(ctx).catch(avisar)
    await mantener().catch(avisar)
    rondaDeSalud()
    rondaDePronosticos()
    rondaDeSol()
    relojes.push(setInterval(() => void vigilar().catch(avisar), 30_000), setInterval(() => void mantener().catch(avisar), 6 * 3_600_000), setInterval(rondaDeSol, 6 * 3_600_000),
      setInterval(rondaDeSalud, MINUTOS_SALUD * 60_000), setInterval(rondaDePronosticos, 3 * 3_600_000),
      setInterval(() => void despachar().catch(avisar), 15_000))
  }

  return {
    vigilar, empezar,
    /** Deja de mirar el reloj y espera al servicio de fuera. */
    async parar() { relojes.forEach(clearInterval); corte.abort(); await sol },
    /** Lo que quedara a medias en la fila de la salud. */
    acabar: () => ronda,
  }
}
