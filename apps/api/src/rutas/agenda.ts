/** La agenda del equipo. Lo que calcula sale de `@electsun/agenda`; aquí se carga, se reparte a cada quien lo suyo y se guarda. */
import { randomUUID } from 'node:crypto'
import { and, eq, inArray, isNull, ne } from 'drizzle-orm'
import { z } from 'zod'
import { decidir, descartar, diaDe, feriado, huecosDe, jornada, mensajeCliente, mensajeTecnico, poner, porAgendar, proponer, remedios, aplicar, type Agenda, type Decision, type Opcion, type Visita } from '@electsun/agenda'
import type { Api } from '@electsun/contratos'
import { clientes, hallazgos, hechosVisita, sistemas, usuarios, visitas } from '../bd/esquema.ts'
import { limitador } from '../claves.ts'
import { ubicar } from '../consultas/enlace-mapa.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { anotarHecho, anotarTermine, cargar, conHora, decidirEn, enAgenda, ponerTerminada, puestasDe, SEMANA, YA_NO_VA, soltadaDe, vanA, llegoDe, type Cargada } from '../consultas/agenda.ts'
import { proximoMantenimiento } from '../consultas/motivos.ts'
import { origenDe } from '../consultas/motivos.ts'
import { puedeMandar } from '../consultas/quien-va.ts'
import { puedeVer, sistemasDe } from '../consultas/sistemas.ts'
import { llevanDe, resumenesDe } from '../consultas/visitas.ts'
import { redondo } from '../dominio/dato.ts'
import { diaLocal, rangoDias, sumarDias, ZONA } from '../dominio/tiempo.ts'
import { enlaceA } from '../whatsapp.ts'
import type { Manejadores, Peticion } from './tipos.ts'

const con = (ctx: Ctx) => cargar(ctx, { lluvia: true })
/** El identificador que va en la ruta y no es de un sistema ni de lo suyo. */
function delCamino(p: Pick<Peticion<'desmarcar'>, 'req'>, nombre: string): string {
  const x = z.uuid().safeParse((p.req.params as Record<string, string>)[nombre])
  if (!x.success) throw noExiste()
  return x.data
}
const exigir = <T>(x: T | null | undefined): T => { if (x === null || x === undefined) throw noExiste(); return x }
const casaDe = (a: Agenda, id: string) => exigir(a.casas.find((x) => x.id === id))
const tecnicoEn = (a: Agenda, id: string) => exigir(a.tecnicos.find((x) => x.id === id))
const CAMBIO = () => new ErrorHttp(409, 'cambio', 'La visita ya no es la que veías. Mira cómo quedó.')
const abierta = (a: Agenda, id: string) => a.visitas.find((v) => v.id === id && !v.cancelada && !a.hechos.some((h) => h.visita === id && h.que === 'termine'))
/** Una visita que aún se puede tocar. */
const abiertaEn = (a: Agenda, id: string): Visita => { const v = abierta(a, id); if (!v) throw CAMBIO(); return v }
const mismo = (x: Api.DiaDicho, v: Pick<Visita, 'dia' | 'dicho'>) => x.dia === v.dia && x.dicho?.desde === v.dicho?.desde && x.dicho?.hasta === v.dicho?.hasta

/** Las que llevaba y dejan de tener día por decisión suya: la oficina ve quién y por qué. */
async function anotarSoltadas(tx: Ctx, d: Decision, u: { id: string; nombre: string }, id: string, motivo: string): Promise<void> {
  for (const { antes, despues } of d.visitas) {
    if (!antes?.dia || antes.tecnico !== u.id || !despues || despues.dia) continue
    await tx.bd.update(visitas).set({ soltada: { id, quien: u.nombre, motivo, dia: antes.dia, fecha: tx.ahora().toISOString() } }).where(eq(visitas.id, antes.id))
  }
}

/** Lunes de esa semana. */
const lunesDe = (dia: string) => sumarDias(dia, -((new Date(`${dia}T00:00:00Z`).getUTCDay() + 6) % 7))

async function semanaDe(ctx: Ctx, { agenda: a, filas, trabajan }: Cargada, desde: string): Promise<Api.SemanaDeAgenda> {
  const hoy = diaDe(a.ahora, a.zona), dias = rangoDias(desde, sumarDias(desde, 6))
  const jornadas = a.tecnicos.flatMap((t) => dias.map((dia) => jornada(a, t.id, dia))).filter((j) => j.paradas.length || j.avisos.length || trabajan.has(j.tecnico))
  const faltan = porAgendar(a)
  const conVisitas = [...new Set([hoy, ...a.visitas.flatMap((v) => (v.dia && v.dia > hoy && !v.cancelada ? [v.dia] : []))])].sort()
  const nombradas = new Set([...jornadas.flatMap((j) => [...j.paradas, ...j.avisos]).map((p) => p.visita), ...faltan.flatMap((f) => [f.visita, f.vuelve?.visita])])
  const avisos = conVisitas.flatMap((dia) => a.tecnicos.flatMap((t) => jornada(a, t.id, dia).avisos.map((x) => ({ ...x, tecnico: t.id, dia }))))
  for (const x of avisos) nombradas.add(x.visita)
  const suyas = a.visitas.filter((v) => nombradas.has(v.id)), casas = new Set([...suyas.map((v) => v.casa), ...faltan.map((f) => f.casa)])
  const motivo = new Map(a.motivos.map((m) => [m.id, m]))
  const donde = casas.size ? await ctx.bd.select({ id: sistemas.id, sector: sistemas.sector, provincia: sistemas.provincia, cliente: clientes.nombre, telefono: clientes.telefono })
    .from(sistemas).innerJoin(clientes, eq(sistemas.clienteId, clientes.id)).where(inArray(sistemas.id, [...casas])) : []
  return {
    ahora: new Date(a.ahora).toISOString(), hoy, zona: a.zona, semana: SEMANA,
    dias: dias.map((dia) => ({ dia, feriado: feriado(dia) })),
    tecnicos: a.tecnicos.map((t) => ({ ...t, trabaja: trabajan.has(t.id) })), jornadas, porAgendar: faltan, avisos,
    visitas: suyas.map((v) => ({ ...v, tipo: filas.get(v.id)!.tipo, informe: filas.get(v.id)!.estado, soltada: soltadaDe(filas.get(v.id)!), llego: llegoDe(filas.get(v.id)!) })),
    casas: donde.map((s) => { const c = casaDe(a, s.id); return { ...s, nombre: c.nombre, lugar: c.lugar, instalo: c.instalo } }),
    ausencias: a.ausencias,
    descartes: a.descartes.flatMap((x) => { const m = motivo.get(x.id); return m && !m.resuelto ? [{ ...x, texto: m.texto }] : [] }),
  }
}

/** Lo de una visita que ve su cliente: lo suyo, y nada de a quién más se visita. */
async function delCliente(ctx: Ctx, sistemaId: string): Promise<Api.ProximaDelCliente> {
  const { agenda: a } = await cargar(ctx), nombre = (t: string) => a.tecnicos.find((x) => x.id === t)!.nombre
  const [puesta] = [...puestasDe(a).values()].filter((p) => p.parada.casa === sistemaId && ['puesta', 'en_camino', 'en_curso'].includes(p.parada.estado)).sort((x, y) => (x.dia < y.dia ? -1 : 1))
  if (!puesta) return { visita: null, toca: await proximoMantenimiento(ctx, sistemaId) }
  const { parada, dia, tecnico } = puesta, v = a.visitas.find((x) => x.id === parada.visita)!
  // Una avería descartada no se le nombra, aunque la visita saliera por ella.
  const descartadas = new Set((await ctx.bd.select({ id: hallazgos.id }).from(hallazgos).innerJoin(visitas, eq(hallazgos.visitaId, visitas.id))
    .where(and(eq(visitas.sistemaId, sistemaId), eq(hallazgos.estado, 'descartado')))).map((h) => `hallazgo:${h.id}`))
  return {
    toca: null,
    visita: {
      id: v.id, dia, dicho: v.dicho, estado: parada.estado as 'puesta' | 'en_camino' | 'en_curso', tecnico: nombre(tecnico), con: vanA({ tecnicoId: v.tecnico, acompanan: v.acompanan ?? null }).filter((t) => t !== tecnico).map(nombre),
      motivos: parada.motivos.filter((m) => !descartadas.has(m.id)).map((m) => m.texto), confirmada: !!v.confirmada, llega: parada.estado === 'puesta' ? null : parada.llega,
    },
  }
}
/** Los días que caben, sin nada de los demás: el día, el tramo y la decisión que lo haría. */
function otrosDias(a: Agenda, id: string): { cuando: Api.DiaDicho; opcion: Opcion }[] {
  // Con el técnico de camino ya no se cambia desde aquí: se le llama.
  if (!abierta(a, id) || puestasDe(a).get(id)?.parada.estado === 'en_camino') return []
  return remedios(a, { que: 'otro_dia', visita: id }, id).flatMap((opcion) => {
    const x = opcion.decision.visitas.find((c) => c.despues?.id === id)?.despues
    return x?.dia ? [{ cuando: { dia: x.dia, dicho: x.dicho }, opcion }] : []
  })
}

const ENLACES_POR_HORA = 60
const frenos = new WeakMap<Ctx, ReturnType<typeof limitador>>()

export const agendaRutas: Manejadores<
  'semana' | 'propuestas' | 'remedios' | 'ponerVisita' | 'descartarMotivos' | 'decidir' | 'detallarVisita' | 'ajustarTecnico' | 'textoTecnico' | 'textoCliente' |
  'miAgenda' | 'marcar' | 'desmarcar' | 'noPuedo' | 'soltarVisita' | 'proximaVisita' | 'confirmarVisita' | 'otrosDias' | 'pedirOtroDia' | 'huecos' | 'ubicarEnlace'
> = {
  async ubicarEnlace({ ctx, u, entrada }) {
    const freno = frenos.get(ctx) ?? limitador(ENLACES_POR_HORA, 3_600_000, ctx.ahora)
    frenos.set(ctx, freno)
    if (freno.agotado(u!.id)) throw new ErrorHttp(429, 'demasiados_intentos', 'Demasiados enlaces seguidos. Espera un rato.')
    freno.anotar(u!.id)
    return ubicar(entrada.enlace)
  },
  async huecos({ ctx, u, s, consulta }) {
    const { agenda: a } = await cargar(ctx)
    return huecosDe(a, s.id, { nueva: randomUUID(), minutos: consulta.minutos, tecnico: u!.rol === 'tecnico' ? u!.id : undefined })
      .map((h) => ({ ...h, km: h.km === null ? null : redondo(h.km, 1) }))
  },
  // ── Oficina: preguntar no guarda nada; aceptar, siempre por `decidir` ──
  async semana({ ctx, consulta }) {
    return semanaDe(ctx, await con(ctx), consulta.desde ?? lunesDe(diaLocal(ctx.ahora(), ZONA)))
  },
  async propuestas({ ctx, entrada }) {
    const { agenda: a } = await con(ctx)
    return proponer(a, casaDe(a, entrada.casa).id, randomUUID())
  },
  async remedios({ ctx, entrada: p }) {
    const { agenda: a } = await con(ctx)
    if (p.que === 'urgencia') casaDe(a, p.casa)
    else if (p.que === 'no_viene') tecnicoEn(a, p.ausencia.tecnico)
    else abiertaEn(a, p.visita)
    return remedios(a, p, randomUUID())
  },
  async ponerVisita({ ctx, entrada: { casa, ...sitio } }) {
    const { agenda: a, fuera } = await con(ctx)
    casaDe(a, casa)
    tecnicoEn(a, sitio.tecnico)
    if (fuera.has(sitio.tecnico)) throw new ErrorHttp(409, 'ya_no_va', YA_NO_VA)
    const opcion = poner(a, casa, sitio, randomUUID()), r = opcion && aplicar(a, opcion.decision)
    if (!opcion || !r?.ok) throw new ErrorHttp(409, 'no_se_puede', 'Ahí ya no puede ser: el técnico ya está en esa casa o el día pasó.')
    return { opcion, jornada: jornada(r.agenda, sitio.tecnico, sitio.dia) }
  },
  async descartarMotivos({ ctx, u, entrada: { casa, motivos, nota } }) {
    const { agenda: a } = await con(ctx), o = descartar(a, casaDe(a, casa).id, motivos, { quien: u.nombre, nota })
    if (!o) throw new ErrorHttp(409, 'cambio', 'Eso ya no estaba pendiente.')
    return o
  },
  async decidir({ ctx, entrada }) {
    return { deshacer: (await decidirEn(ctx, () => entrada as Decision)).deshacer }
  },
  async detallarVisita(p) {
    const { ctx, u, entrada: e } = p, id = delCamino(p, 'visita')
    const { deshacer } = await decidirEn(ctx, ({ agenda: a }) => {
      const v = abiertaEn(a, id), dicho = e.dicho === undefined ? v.dicho : e.dicho
      const sigue = e.confirmada ?? (!!v.confirmada && mismo({ dia: v.dia ?? '', dicho }, v))
      return decidir(a, [{
        ...v, dicho, confirmada: !sigue ? null : v.confirmada && e.confirmada === undefined ? v.confirmada : { cuando: a.ahora, quien: u.nombre },
        ...(e.minutos !== undefined && { minutos: e.minutos }), ...(e.acompanan && { acompanan: e.acompanan }), ...(e.deja && { deja: e.deja }),
      }])
    })
    return { deshacer }
  },
  async ajustarTecnico(p) {
    const { ctx, entrada: { base, semana } } = p, id = delCamino(p, 'tecnico')
    // `rol` no cambia: está para que un cuerpo vacío también conteste.
    const [t] = await ctx.bd.update(usuarios).set({ rol: 'tecnico', ...(base !== undefined && { baseLatitud: base?.latitud ?? null, baseLongitud: base?.longitud ?? null }), ...(semana !== undefined && { semana }) })
      .where(and(eq(usuarios.id, id), eq(usuarios.rol, 'tecnico'), isNull(usuarios.sinAcceso))).returning()
    if (!t) throw noExiste()
    return { id: t.id, nombre: t.nombre, base: t.baseLatitud === null || t.baseLongitud === null ? null : { latitud: t.baseLatitud, longitud: t.baseLongitud }, semana: t.semana, trabaja: true }
  },
  async textoTecnico({ ctx, consulta: { tecnico, dia } }) {
    const { agenda: a } = await cargar(ctx)
    tecnicoEn(a, tecnico)
    const suyas = jornada(a, tecnico, dia).paradas.map((p) => p.visita)
    const filas = suyas.length ? await ctx.bd.select({ v: visitas, direccion: sistemas.direccion }).from(visitas).innerJoin(sistemas, eq(visitas.sistemaId, sistemas.id)).where(inArray(visitas.id, suyas)) : []
    const detalles: Record<string, { direccion: string | null; llevar: string[] }> = {}, llevan = await llevanDe(ctx, filas.map((f) => f.v))
    for (const { v, direccion } of filas) detalles[v.id] = { direccion, llevar: (llevan.get(v.id) ?? []).map((x) => (x.cantidad > 1 ? `${x.cantidad} ${x.nombre}` : x.nombre)) }
    const texto = mensajeTecnico(a, tecnico, dia, detalles)
    return { texto, whatsapp: enlaceA(null, texto) }
  },
  async textoCliente({ ctx, consulta: { visita } }) {
    const { agenda: a } = await cargar(ctx), v = abiertaEn(a, visita)
    const [c] = await ctx.bd.select({ nombre: clientes.nombre, telefono: clientes.telefono }).from(clientes).innerJoin(sistemas, eq(sistemas.clienteId, clientes.id)).where(eq(sistemas.id, v.casa))
    const texto = mensajeCliente(a, visita, c?.nombre.split(' ')[0])
    if (!texto) throw new ErrorHttp(409, 'sin_dia', 'Aún no tiene día: no hay nada que decirle.')
    return { texto, whatsapp: enlaceA(c?.telefono ?? null, texto) }
  },

  // ── Técnico ──
  async miAgenda({ ctx, u }) {
    const { agenda: entera } = await con(ctx), hoy = diaDe(entera.ahora, entera.zona), ve = new Set((await sistemasDe(ctx, u)).map((s) => s.id))
    // De una casa que ya no atiende, y donde acaba lo suyo, solo aquello por lo que iba: no lo que pase allí ahora.
    const iba = new Set(entera.visitas.filter((v) => [v.tecnico, ...(v.acompanan ?? [])].includes(u.id)).flatMap((v) => v.motivos.map(origenDe)))
    const a = { ...entera, motivos: entera.motivos.filter((m) => ve.has(m.casa) || iba.has(origenDe(m.id))) }
    const dias = rangoDias(hoy, sumarDias(hoy, 6)).map((dia) => jornada(a, u.id, dia)).filter((j) => j.dia === hoy || j.paradas.length)
    const suyas = new Set([...dias.flatMap((j) => [...j.paradas, ...j.avisos]).map((p) => p.visita)]), casas = new Set(a.visitas.filter((v) => suyas.has(v.id)).map((v) => v.casa))
    const filas = suyas.size ? await ctx.bd.select().from(visitas).where(inArray(visitas.id, [...suyas])) : [], nombre = (t: string) => a.tecnicos.find((x) => x.id === t)!.nombre
    const resumidas = await resumenesDe(ctx, await conHora(ctx, filas, entera), u.rol), llevan = await llevanDe(ctx, filas)
    const detalles = filas.map((v, i): Api.VisitaDelDia => {
      const r = resumidas[i]!
      return { id: v.id, tipo: v.tipo, informe: v.estado, avance: r.avance, sistema: r.sistema, sector: r.sector, contacto: ve.has(v.sistemaId) ? r.contacto : null, con: vanA(v).filter((t) => t !== u.id).map(nombre), confirmada: !!v.confirmada, llevar: llevan.get(v.id) ?? [] }
    })
    const deCasa = <T extends { casa: string }>(L: T[]) => L.filter((x) => casas.has(x.casa))
    return {
      ahora: new Date(a.ahora).toISOString(), hoy, dias, visitas: detalles,
      agenda: {
        ahora: a.ahora, zona: a.zona, semana: SEMANA, tecnicos: a.tecnicos.filter((t) => t.id === u.id), ausencias: a.ausencias.filter((x) => x.tecnico === u.id),
        casas: a.casas.filter((x) => casas.has(x.id)), motivos: deCasa(a.motivos), visitas: a.visitas.filter((v) => suyas.has(v.id)), descartes: deCasa(a.descartes),
        hechos: a.hechos.filter((h) => suyas.has(h.visita)), lluvia: deCasa(a.lluvia),
      },
    }
  },
  async marcar({ ctx, u, entrada: h }) {
    await enAgenda(ctx, async (tx) => {
      let [v] = await tx.bd.select().from(visitas).where(eq(visitas.id, h.visita))
      // La suya, la que fue suya hasta que la oficina la movió sin que él tuviera señal, o la de una casa que atiende.
      if (!v || !(u.rol === 'administrador' || (await puedeVer(tx, u, v.sistemaId)) || (await puedeMandar(tx, v, u)))) throw noExiste()
      const tecnicoId = u.rol === 'tecnico' ? u.id : h.tecnico ?? v.tecnicoId
      if (!tecnicoId || (u.rol === 'administrador' && !(await tx.bd.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.id, tecnicoId), ne(usuarios.rol, 'cliente')))).length)) throw new ErrorHttp(400, 'no_es_tecnico', 'Falta decir qué técnico fue.')
      // Si lo suyo quedó aparte porque la visita ya es de otro, lo que marca también.
      const [aparte] = await tx.bd.select().from(visitas).where(and(eq(visitas.aparteDe, v.id), eq(visitas.tecnicoId, tecnicoId)))
      if (aparte && (!vanA(v).includes(tecnicoId) || aparte.estado === 'en_curso')) v = aparte
      const dijo = u.rol === 'tecnico' ? 'tecnico' as const : 'oficina' as const, cuando = new Date(h.cuando), nota = h.nota ?? null
      if (h.que === 'termine') await anotarTermine(tx, v, { id: h.id, tecnicoId, cuando, nota, dijo, resueltos: h.resueltos! })
      else await anotarHecho(tx, { id: h.id, visitaId: v.id, tecnicoId, que: h.que, cuando, nota, dijo })
    })
    await ctx.vivo.revisar()
    return null
  },
  async desmarcar(p) {
    const { ctx, u } = p, id = delCamino(p, 'hecho')
    await enAgenda(ctx, async (tx) => {
      const [h] = await tx.bd.select({ visitaId: hechosVisita.visitaId, tecnicoId: hechosVisita.tecnicoId, que: hechosVisita.que, informe: visitas.estado }).from(hechosVisita).innerJoin(visitas, eq(hechosVisita.visitaId, visitas.id)).where(eq(hechosVisita.id, id))
      // Repetida: ya no estaba.
      if (!h) return
      if (u.rol === 'tecnico' && h.tecnicoId !== u.id) throw noExiste()
      if (h.que === 'termine' && (h.informe === 'pendiente_validacion' || h.informe === 'cerrada')) throw new ErrorHttp(409, 'enviada', 'El informe ya se envió: la visita terminó.')
      await tx.bd.delete(hechosVisita).where(eq(hechosVisita.id, id))
      if (h.que === 'termine') await ponerTerminada(tx, h.visitaId)
    })
    return null
  },
  async noPuedo({ ctx, u, entrada: { id, desde, hasta, nota } }) {
    const ausencia = { id, tecnico: u.id, desde, hasta, ...(nota && { nota }) }
    await decidirEn(ctx, ({ agenda: a }) => {
      // Repetido: ya está anotado.
      if (a.ausencias.some((x) => x.id === id)) return decidir(a, [])
      // La última es dejarlo por agendar; si no tenía nada, solo se anota.
      return remedios(a, { que: 'no_viene', ausencia }, id).at(-1)!.decision
    }, false, async (tx, d) => { if (nota) await anotarSoltadas(tx, d, u, id, nota) })
    return null
  },
  async soltarVisita({ ctx, u, id, entrada: { id: envio, dia, motivo } }) {
    await decidirEn(ctx, ({ agenda: a, filas }) => {
      const f = filas.get(id), v = a.visitas.find((x) => x.id === id)
      // Repetida: ya la soltó, aunque la oficina se la haya vuelto a poner.
      if (f?.soltada?.id === envio) return decidir(a, [])
      if (!f || !v || !abierta(a, id)) throw CAMBIO()
      if (v.tecnico !== u.id) throw new ErrorHttp(403, 'no_es_tu_visita', 'Solo la suelta quien la lleva.')
      if (v.dia !== dia) throw CAMBIO()
      if ((f.estado !== 'programada' && f.trabajada) || puestasDe(a).get(id)?.parada.estado === 'en_curso') throw new ErrorHttp(409, 'ya_empezada', 'Ya empezaste esta visita: termínala o di qué quedó pendiente.')
      return decidir(a, [{ ...v, tecnico: null, dia: null, orden: 0, dicho: null, confirmada: null }])
    }, false, async (tx, d) => {
      await anotarSoltadas(tx, d, u, envio, motivo)
      // Iba de camino y ya no.
      if (d.visitas.length) await tx.bd.delete(hechosVisita).where(and(eq(hechosVisita.visitaId, id), eq(hechosVisita.tecnicoId, u.id), eq(hechosVisita.que, 'salgo')))
    })
    return null
  },

  // ── Cliente ──
  async proximaVisita({ ctx, s }) {
    return delCliente(ctx, s.id)
  },
  async confirmarVisita({ ctx, u, s, id, entrada }) {
    await decidirEn(ctx, ({ agenda: a }) => {
      const v = abiertaEn(a, id)
      if (!mismo(entrada, v) || !puestasDe(a).has(id)) throw CAMBIO()
      return decidir(a, [v.confirmada ? v : { ...v, confirmada: { cuando: a.ahora, quien: u.nombre } }])
    })
    return delCliente(ctx, s.id)
  },
  async otrosDias({ ctx, id }) {
    return otrosDias((await cargar(ctx)).agenda, id).map((x) => x.cuando)
  },
  async pedirOtroDia({ ctx, u, s, id, entrada: { de, a: pide } }) {
    await decidirEn(ctx, ({ agenda: a }) => {
      if (!mismo(de, abiertaEn(a, id))) throw CAMBIO()
      const o = otrosDias(a, id).find((x) => mismo(pide, x.cuando))
      if (!o) throw new ErrorHttp(409, 'ocupado', 'Ese día ya no cabe. Elige otro.')
      // Lo eligió él: queda confirmada.
      const visitas = o.opcion.decision.visitas.map((c) => (c.despues?.id === id ? { ...c, despues: { ...c.despues, confirmada: { cuando: a.ahora, quien: u.nombre } } } : c))
      return { ...o.opcion.decision, visitas }
    })
    return delCliente(ctx, s.id)
  },
}
