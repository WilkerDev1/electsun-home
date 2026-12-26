/**
 * Tres visitas que el técnico ya envió y la oficina no ha validado, todo inventado: un mantenimiento sin nada pendiente, una
 * reparación a medias y una que se hizo sin señal cuando ya estaba cancelada.
 *
 * Se hacen con las mismas funciones que atienden a la app, cada paso con el reloj de su momento: lo que la API no dejaría
 * hacer tampoco se puede sembrar.
 */
import { and, eq } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import * as t from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { perfilDe } from '../consultas/equipos.ts'
import { cargar, enAgenda, escribirVisita } from '../consultas/agenda.ts'
import type { Quien, Sistema } from '../consultas/sistemas.ts'
import { CUBO_MS } from '../dominio/energia.ts'
import { diaLocal, inicioDia, sumarDias, ZONA } from '../dominio/tiempo.ts'
import { serviciosRutas } from '../rutas/servicios.ts'
import type { Manejadores } from '../rutas/tipos.ts'
import { programarVisita, visitasRutas } from '../rutas/visitas.ts'
import { contestar, fotoEjemplo } from './hoja-demo.ts'
import { idDemo } from './id-demo.ts'

const MIN = 60_000, HORA = 60 * MIN
const RUTAS = { ...visitasRutas, ...serviciosRutas }
type Nombre = keyof typeof RUTAS
type Entrada<N extends Nombre> = Parameters<Manejadores<N>[N]>[0]['entrada']

/** Lo que hace el técnico en la casa, en orden. */
interface Hecha {
  clave: string
  sistema: Sistema
  quien: Quien
  llega: Date
  termina: Date
  /** Cuándo entra en el servidor lo que hace a esa hora: con señal, a la vez. */
  entra: (cuando: Date) => Date
  respuestas: Record<string, Api.Respuesta>
  /** Preguntas y fotos que deja sin contestar. */
  deja?: string[]
  campo: Omit<Api.EntradaCampoVisita, 'hecho'>
  /** Cómo quedan las averías que salen de la hoja, por su pregunta. Cada una lleva su foto. */
  averias?: Record<string, Entrada<'editarHallazgo'>>
  cambios?: Entrada<'agregarCambio'>[]
  resueltos: string[]
  nota?: string
}

async function hacer(ctx: Ctx, h: Hecha): Promise<void> {
  const { sistema: s, quien: u } = h, id = idDemo(h.clave), dura = h.termina.getTime() - h.llega.getTime()
  const a = (parte: number) => new Date(h.llega.getTime() + dura * parte)
  const pedir = <N extends Nombre>(nombre: N, cuando: Date, entrada: Entrada<N>, de = id) => {
    const reloj = h.entra(cuando)
    return (RUTAS[nombre] as (p: unknown) => ReturnType<Manejadores<N>[N]>)({ ctx: { ...ctx, ahora: () => reloj }, u, s, id: de, entrada })
  }

  // La hoja se rellena con lo que el inversor decía al llegar, no con lo de ahora: por eso el servidor se entera un poco después.
  const v = await pedir('empezarVisita', new Date(h.llega.getTime() + 11 * MIN), { cuando: h.llega.toISOString() })
  const [tramo] = await ctx.bd.select().from(t.cubos).where(and(eq(t.cubos.sistemaId, s.id), eq(t.cubos.ts, new Date(Math.floor(h.llega.getTime() / CUBO_MS) * CUBO_MS))))
  const pantalla = Object.fromEntries([['energia_hoy', 'energia.hoy.pv'], ['energia_total', 'energia.total.pv']].flatMap(([k, de]) => { const x = tramo?.contadores[de!]; return x === undefined ? [] : [[k, Math.round(x * 10) / 10]] }))
  const { respuestas, fotos } = await contestar(ctx, s.id, s.tipo, { ...pantalla, ...h.respuestas }), deja = new Set(h.deja)
  // Lo que ya puso el inversor se queda. Sin sol no puso nada que valga.
  const conSol = Number(v.lecturaInversor?.valores['pv.potencia'] ?? 0) > 1000, puestas = new Set(conSol ? v.delInversor : [])
  // La irradiancia de la hoja no es la de esa lectura.
  if (puestas.size) deja.add('irradiancia')
  await pedir('responder', a(0.7), { hecho: a(0.7).toISOString(), respuestas: Object.fromEntries(Object.entries(respuestas).filter(([k]) => !deja.has(k) && !puestas.has(k))) })

  const lleva = [...fotos.filter((f) => !deja.has(f.clave)), ...Object.entries(h.averias ?? {}).map(([clave, x]) => ({ clave, rotulo: x.titulo ?? '' }))]
  for (const [i, { clave, rotulo }] of lleva.entries()) {
    const tipo = clave in (h.averias ?? {}) ? 'danio' : clave.startsWith('antes') ? 'antes' : clave.startsWith('despues') ? 'despues' : 'otro'
    const tomada = a(tipo === 'antes' ? 0.05 + i * 0.01 : tipo === 'despues' ? 0.85 + i * 0.005 : 0.3 + i * 0.01)
    await ctx.bd.insert(t.fotos).values({ id: idDemo(`${h.clave}:foto:${i}`), visitaId: id, campo: clave, tipo, rotulo, tomada, recibida: h.entra(tomada), ...(await fotoEjemplo(ctx.config.datos, clave, rotulo, '#3b4a63')) })
  }
  for (const { id: hallazgo, campo } of await ctx.bd.select().from(t.hallazgos).where(eq(t.hallazgos.visitaId, id))) {
    const queda = h.averias?.[campo!]
    if (queda) await pedir('editarHallazgo', a(0.75), queda, hallazgo)
  }
  for (const cambio of h.cambios ?? []) await pedir('agregarCambio', a(0.8), cambio)
  await pedir('guardarCampo', a(0.95), { hecho: a(0.95).toISOString(), ...h.campo })
  await pedir('enviarVisita', h.termina, { termine: { id: idDemo(`${h.clave}:termine`), visita: id, que: 'termine', cuando: h.termina.toISOString(), resueltos: h.resueltos, ...(h.nota && { nota: h.nota }) } })
}

/** Con la flota y sus cobros ya sembrados: se va con sus sistemas, así que sembrar otra vez las rehace. */
export async function sembrarPorValidar(ctx: Ctx, o: { rafael: string; daniela: string; oficina: string }): Promise<void> {
  const ahora = ctx.ahora().getTime(), hoy = diaLocal(ctx.ahora(), ZONA), en = (cuando: Date): Ctx => ({ ...ctx, ahora: () => cuando })
  const a = (dia: string, hora: number) => new Date(inicioDia(dia, ZONA).getTime() + hora * HORA)
  const [rafael, daniela, oficina] = await Promise.all([o.rafael, o.daniela, o.oficina].map(async (id) => (await ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.id, id)))[0] as Quien)) as [Quien, Quien, Quien]
  const casa = async (clave: string) => (await ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, idDemo(`flota:${clave}`))))[0]!
  const enElActo = (cuando: Date) => cuando
  // Los domingos no se trabaja.
  let ayer = sumarDias(hoy, -1)
  if (new Date(`${ayer}T12:00:00Z`).getUTCDay() === 0) ayer = sumarDias(ayer, -1)

  // ── 1. El mantenimiento que tocaba hoy, sin nada pendiente ──
  {
    const s = await casa('samana'), clave = 'validar:mantenimiento'
    // De la mañana; si aún no ha dado tiempo, acaba de terminar.
    const termina = new Date(Math.max(inicioDia(hoy, ZONA).getTime(), Math.min(a(hoy, 11).getTime(), ahora - 20 * MIN))), llega = new Date(termina.getTime() - 105 * MIN)
    const v = await programarVisita(en(a(sumarDias(hoy, -8), 10)), s, { id: idDemo(clave), tipo: 'preventiva', programada: a(hoy, 9), motivo: 'Mantenimiento periódico', tecnicoId: daniela.id })
    await hacer(ctx, {
      clave, sistema: s, quien: daniela, llega, termina, entra: enElActo, resueltos: v.motivos,
      respuestas: { resumen_cliente: 'Limpiamos los paneles, reapretamos las conexiones y probamos las baterías. Todo quedó funcionando.' },
      campo: {
        notas: { paneles: 'Polvo del camino en la fila de abajo.' }, piezas: { mc4: 0, terminales: 2 },
        firma: { trazos: ['M18 52Q34 12 46 42Q56 64 70 34Q82 14 92 46', 'M100 50Q116 22 124 44Q134 62 168 36'], nombre: 'Julio Demo Reyes', cuando: new Date(termina.getTime() - 6 * MIN).toISOString() },
      },
    })
  }

  // ── 2. Una reparación por dos cosas: una quedó y la otra no ──
  {
    const s = await casa('romana'), clave = 'validar:reparacion', panel = (await perfilDe(ctx, s.id)).equipos.find((e) => e.tipo === 'panel')!
    const roto = idDemo(`${clave}:roto`), salta = idDemo(`${clave}:salta`)
    await ctx.bd.insert(t.solicitudes).values([
      { id: roto, sistemaId: s.id, tipo: 'problema', detalle: 'Hay un panel con el cristal roto.', creada: a(sumarDias(ayer, -4), 9), equipoId: panel.id },
      { id: salta, sistemaId: s.id, tipo: 'problema', detalle: 'El breaker de la azotea se dispara.', creada: a(sumarDias(ayer, -3), 17) },
    ])
    await enAgenda(en(a(sumarDias(ayer, -2), 11)), async (tx) => escribirVisita(tx, await cargar(tx), idDemo(clave), {
      id: idDemo(clave), casa: s.id, tecnico: rafael.id, dia: ayer, orden: 13 * 60, dicho: { desde: 13 * 60, hasta: 15 * 60 }, confirmada: null, cancelada: null,
      motivos: [`solicitud:${roto}`, `solicitud:${salta}`], minutos: null, sigue: null,
    }))
    await hacer(ctx, {
      clave, sistema: s, quien: rafael, llega: a(ayer, 13.5), termina: a(ayer, 16.25), entra: enElActo, resueltos: [`solicitud:${roto}`],
      nota: 'Falta el breaker de la azotea: el que llevaba no era de su medida.',
      respuestas: {
        reporte_cliente: 'Un panel roto y un breaker que se dispara.', sin_danos: false, breakers_ok: false,
        resumen_cliente: 'Cambiamos el panel roto. El breaker de la azotea hay que cambiarlo: volveremos con la pieza.',
      },
      averias: {
        sin_danos: { titulo: 'Un panel con el cristal roto', descripcion: 'El tercero de la primera fila. Se cambió por uno igual.', queda: 'aqui', equipoId: panel.id },
        breakers_ok: { titulo: 'El breaker de la azotea se dispara', descripcion: 'Salta con sol fuerte aunque la corriente es la normal.', queda: 'pendiente' },
      },
      cambios: [{ accion: 'reemplazado', equipoId: panel.id, catalogoId: panel.catalogoId, cantidad: 1, serie: null, nota: 'Cristal roto', clienteId: idDemo(`${clave}:cambio`) }],
      campo: { notas: { tablero: 'Medir el hueco del breaker antes de comprarlo.' }, piezas: { mc4: 2 }, firma: { ausente: true, cuando: a(ayer, 16.1).toISOString() } },
    })
  }

  // ── 3. La oficina la canceló cuando ella ya estaba allí, sin señal ──
  {
    const s = await casa('puertoplata'), clave = 'validar:sin-senal', dentro = new Date(ahora - 10 * MIN)
    await programarVisita(en(a(sumarDias(ayer, -4), 15)), s, { id: idDemo(clave), tipo: 'correctiva', programada: a(ayer, 9), motivo: 'Cambio de conectores de los paneles', tecnicoId: daniela.id })
    const cancela = visitasRutas.cancelarVisita as (p: unknown) => Promise<unknown>
    await cancela({ ctx: en(a(ayer, 10.5)), u: oficina, s, id: idDemo(clave), entrada: { motivo: 'El cliente pidió otro día' } })
    await hacer(ctx, {
      clave, sistema: s, quien: daniela, llega: a(ayer, 9.25), termina: a(ayer, 11.5), entra: () => dentro, resueltos: [`visita:${idDemo(clave)}`],
      respuestas: { cables_ok: true, resumen_cliente: 'Cambiamos los conectores de los paneles. El sistema quedó funcionando.' }, deja: ['terminales_ok', 'despues_equipos'],
      campo: { piezas: { mc4: 8 } },
    })
  }
}
