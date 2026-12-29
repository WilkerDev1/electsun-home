/**
 * Lo que dice cada aviso, escrito para quien lo lee y con lo que hay ahora. Lo que ya no es verdad, quien lo lee ya no puede
 * ver o no quiere, no se escribe: con esto se decide al liberarlo, al mandarlo y otra vez al entregarlo.
 */
import { and, eq, gte, inArray, isNotNull, isNull } from 'drizzle-orm'
import { avisoApagado, type Api } from '@electsun/contratos'
import { episodiosDe, leToca, SIN_COMUNICACION } from '../alertas.ts'
import { alertas, avisos, avisosLeidos, cotizaciones, sistemas, solicitudes, ultimos, visitas } from '../bd/esquema.ts'
import { vanA } from '../consultas/agenda.ts'
import { daLaCasa } from '../consultas/sistemas.ts'
import type { Ctx } from '../contexto.ts'
import { textoAlerta } from '../dominio/situacion.ts'
import { aLas, diaLocal, fechaCorta, ZONA } from '../dominio/tiempo.ts'
import type { Decisor } from './ajustes.ts'
import type { Persona } from './anotar.ts'
import { canalDe, esDeTrabajo, esperaHasta } from './decidir.ts'
import { APAGON_GENERAL, modoDeAviso, queDeAlerta, REGLAS, type SuVisita } from './reglas.ts'

export type FilaAviso = typeof avisos.$inferSelect
type Contenido = Pick<Api.AvisoNuevo, 'titulo' | 'texto' | 'hora' | 'destino'>
export type Ve = (usuarioId: string, sistemaId: string) => boolean

/** Un aviso escrito, y cómo le suena a quien lo lee. */
export interface Dicho {
  contenido: Contenido
  canal: Api.CanalAviso
  modo: 'suena' | 'calla'
  /** Hasta cuándo esperar para mandarlo, por la noche o la pausa. Nulo: ya. */
  espera: Date | null
  mio: boolean
}
/** Lo que se lee de una batería después de esto ya no es «ahora». */
const LECTURA_VIGENTE_MS = 15 * 60_000

const SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const elDia = (dia: string) => `${SEMANA[new Date(`${dia}T00:00:00Z`).getUTCDay()]} ${fechaCorta(dia)}`
const reloj = (min: number) => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')} ${min < 720 ? 'am' : 'pm'}`
const cuando = (v: SuVisita) => (v.desde === null || v.hasta === null ? elDia(v.dia) : `${elDia(v.dia)}, ${reloj(v.desde)} a ${reloj(v.hasta)}`)
const deQue = <T>(filas: FilaAviso[], ...que: Api.QueAviso[]) => [...new Set(filas.filter((f) => que.includes(f.que as Api.QueAviso)).flatMap((f) => (f.ref ? [f.ref] : [])))] as T[]

/** Por su número. El que falta ya no se dice. */
export async function escribir(ctx: Ctx, filas: FilaAviso[], gente: Persona[], ve: Ve, decide: Decisor): Promise<Map<number, Dicho>> {
  const persona = new Map(gente.map((u) => [u.id, u])), hoy = diaLocal(ctx.ahora(), ZONA)
  const leer = <T>(ids: string[], f: () => Promise<T[]>): Promise<T[]> => (ids.length ? f() : Promise.resolve([]))
  const porId = <T extends { id: string }>(L: T[]) => new Map(L.map((x) => [x.id, x]))

  const idAlertas = deQue<string>(filas, 'falla', 'apagon', 'suelto', 'bateria', 'conexion', 'aviso'), idVisitas = deQue<string>(filas, 'visita_puesta', 'visita_asignada', 'visita_cambiada', 'visita_quitada', 'manana')
  const idCotizaciones = deQue<string>(filas, 'cotizacion', 'respuesta'), idSolicitudes = deQue<string>(filas, 'solicitud'), idSistemas = [...new Set(filas.flatMap((f) => f.sistemaId ?? []))]
  const A = porId(await leer(idAlertas, () => ctx.bd.select().from(alertas).where(inArray(alertas.id, idAlertas))))
  const V = porId(await leer(idVisitas, () => ctx.bd.select({
    id: visitas.id, estado: visitas.estado, dia: visitas.dia, desde: visitas.dichoDesde, hasta: visitas.dichoHasta, tecnicoId: visitas.tecnicoId, acompanan: visitas.acompanan, cancelada: visitas.cancelada,
  }).from(visitas).where(inArray(visitas.id, idVisitas))))
  const C = porId(await leer(idCotizaciones, () => ctx.bd.select().from(cotizaciones).where(inArray(cotizaciones.id, idCotizaciones))))
  const P = porId(await leer(idSolicitudes, () => ctx.bd.select({ id: solicitudes.id, estado: solicitudes.estado }).from(solicitudes).where(inArray(solicitudes.id, idSolicitudes))))
  const S = porId(await leer(idSistemas, () => ctx.bd.select({ id: sistemas.id, nombre: sistemas.nombre, sector: sistemas.sector, escena: sistemas.escena }).from(sistemas).where(inArray(sistemas.id, idSistemas))))
  // El porcentaje de ahora de las baterías bajas. Sin una lectura reciente no se dice cuánto.
  const conBateria = [...new Set(filas.flatMap((f) => (f.que === 'bateria' && f.sistemaId ? [f.sistemaId] : [])))]
  const carga = new Map((await leer(conBateria, () => ctx.bd.select({ s: ultimos.sistemaId, v: ultimos.valores }).from(ultimos).where(inArray(ultimos.sistemaId, conBateria)))).flatMap((x) => {
    const soc = x.v['bateria.soc']
    return soc && typeof soc[0] === 'number' && ctx.ahora().getTime() - soc[1] < LECTURA_VIGENTE_MS ? [[x.s, Math.round(soc[0])] as const] : []
  }))

  // Lo que se cuenta entre todos los sistemas, solo si alguien lo pregunta.
  const juntas = filas.some((f) => f.datos.varias), conLuz = filas.filter((f) => f.que === 'luz').flatMap((f) => f.sistemaId ?? [])
  const criticas = juntas ? await ctx.bd.select().from(alertas).where(and(eq(alertas.gravedad, 'critica'), isNull(alertas.hasta))) : []
  // Las que ya leyó en la campana no cuentan. La que venía en el grupo, solo si la leyó después: antes de ponerse grave no era esta.
  const leidas = new Map((await leer(criticas.map((a) => a.id), () => ctx.bd.select().from(avisosLeidos)
    .where(and(inArray(avisosLeidos.usuarioId, [...persona.keys()]), inArray(avisosLeidos.alertaId, criticas.map((a) => a.id)))))).map((x) => [`${x.usuarioId}|${x.alertaId}`, x]))
  const leyo = (f: FilaAviso, a: { id: string; veces: number }) => { const x = leidas.get(`${f.usuarioId}|${a.id}`); return !!x && x.veces === a.veces && (!f.datos.refs?.includes(a.id) || x.leido >= f.creado) }
  const sinRed = filas.some((f) => f.que === 'apagon_general' || f.que === 'luz' || (f.que === 'apagon' && persona.get(f.usuarioId)?.rol === 'administrador'))
    ? (await ctx.bd.select({ s: alertas.sistemaId }).from(alertas).where(and(eq(alertas.asunto, 'apagon'), isNull(alertas.hasta)))).map((x) => x.s) : []
  const apagados = new Set(sinRed), aOscuras = new Set(conLuz.filter((s) => apagados.has(s)))
  // Sistemas con visita ya puesta: de sus fallas la oficina no necesita que le avisen.
  const deFallas = [...new Set([...filas.flatMap((f) => (f.que === 'falla' && f.sistemaId && persona.get(f.usuarioId)?.rol === 'administrador' ? [f.sistemaId] : [])), ...criticas.map((a) => a.sistemaId)])]
  const conVisita = new Set((await leer(deFallas, () => ctx.bd.select({ s: visitas.sistemaId }).from(visitas)
    .where(and(inArray(visitas.sistemaId, deFallas), inArray(visitas.estado, ['programada', 'en_curso']), gte(visitas.dia, hoy), isNotNull(visitas.tecnicoId), isNull(visitas.cancelada))))).map((x) => x.s))
  const tecnicosManana = filas.filter((f) => f.que === 'manana' && !f.ref)
  const deManana = tecnicosManana.length ? await ctx.bd.select({ dia: visitas.dia, sistema: sistemas.nombre, tecnicoId: visitas.tecnicoId, acompanan: visitas.acompanan }).from(visitas)
    .innerJoin(sistemas, eq(visitas.sistemaId, sistemas.id))
    .where(and(inArray(visitas.dia, [...new Set(tecnicosManana.map((f) => f.datos.dice!.dia))]), isNotNull(visitas.tecnicoId), eq(visitas.estado, 'programada'), isNull(visitas.cancelada), isNull(visitas.aparteDe), daLaCasa())).orderBy(visitas.orden) : []

  /** La que la oficina ya atiende: con visita puesta, por la general no le hace falta. */
  const yaAtendida = (u: Persona, sistemaId: string) => u.rol === 'administrador' && conVisita.has(sistemaId) && decide.de(u.id, sistemaId).de === 'general'
  /** De las fallas que se juntaron, las que le cuentan. Las de los míos van aparte, cada una. */
  const juntadas = (f: FilaAviso, u: Persona) => criticas.filter((a) => {
    const d = decide.de(u.id, a.sistemaId)
    return !d.mio && d.modos.fallas !== 'no' && !leyo(f, a) && ve(u.id, a.sistemaId) && leToca(a, u.rol, ctx.funciones.apagadas) && !yaAtendida(u, a.sistemaId)
  })

  const contenido = (f: FilaAviso, u: Persona, que: Api.QueAviso): Contenido | null => {
    const cliente = u.rol === 'cliente', s = f.sistemaId ? S.get(f.sistemaId) : undefined
    const visible = !!f.sistemaId && ve(u.id, f.sistemaId)
    // La visita que ya no es suya es lo único que se le dice de una casa que quizá ya no ve.
    if (f.sistemaId && !visible && que !== 'visita_quitada') return null
    const casa = s ? (cliente ? s.nombre : `${s.nombre} · ${s.sector}`) : ''
    const destino = (pantalla: Api.AvisoNuevo['destino']['pantalla'], id: string | null = null) => ({ pantalla, sistemaId: visible ? f.sistemaId : null, id: visible ? id : null })
    const sale = (titulo: string, texto: string, d: Api.AvisoNuevo['destino'], hora = f.creado): Contenido => ({ titulo, texto, destino: d, hora: hora.toISOString() })
    /** La alerta del aviso, mientras siga diciendo lo mismo que cuando se apuntó. */
    const alerta = () => {
      const a = A.get(f.ref!)
      return a && s && !a.hasta && queDeAlerta(a) === que && leToca(a, u.rol, ctx.funciones.apagadas) ? a : null
    }
    const deLaAlerta = (a: NonNullable<ReturnType<typeof alerta>>, titulo: string, hora = a.desde) => sale(titulo, casa, destino('alerta', a.id), hora)
    const tituloDe = (a: NonNullable<ReturnType<typeof alerta>>) => textoAlerta(a, s!.escena, undefined, !cliente)?.titulo ?? a.titulo

    switch (que) {
      case 'prueba': return sale('Aviso de prueba', '', destino('alertas'))
      case 'falla': {
        if (f.datos.varias) {
          const L = juntadas(f, u), n = new Set(L.map((a) => a.sistemaId)).size
          return n ? sale(`${n} ${n === 1 ? 'sistema' : 'sistemas'} con falla grave`, u.rol === 'administrador' && !L.some((a) => conVisita.has(a.sistemaId)) ? 'Sin visita puesta' : '', destino('alertas')) : null
        }
        const a = alerta()
        return a && !yaAtendida(u, a.sistemaId) ? deLaAlerta(a, tituloDe(a)) : null
      }
      case 'apagon': {
        const a = alerta()
        // En un apagón general, a la oficina ya le llega uno que dice cuántos.
        if (!a || (u.rol === 'administrador' && apagados.size >= APAGON_GENERAL && decide.de(u.id, a.sistemaId).de === 'general')) return null
        return deLaAlerta(a, 'Sin red eléctrica', episodiosDe(a).at(-1)!.desde)
      }
      case 'suelto': {
        const a = alerta()
        return a ? deLaAlerta(a, 'Hay luz, pero el inversor no la toma', episodiosDe(a).at(-1)!.desde) : null
      }
      case 'bateria': {
        const a = alerta(), soc = a && carga.get(a.sistemaId)
        return a ? deLaAlerta(a, soc === undefined || soc === null ? 'Batería baja' : `Batería al ${soc} %`) : null
      }
      case 'conexion': {
        const a = alerta()
        if (!a) return null
        const dia = diaLocal(a.desde, ZONA)
        return deLaAlerta(a, a.codigo === SIN_COMUNICACION ? `Sin datos desde ${dia === hoy ? aLas(a.desde, ZONA) : `el ${elDia(dia)}`}` : tituloDe(a))
      }
      case 'aviso': {
        const a = alerta()
        return a ? deLaAlerta(a, tituloDe(a)) : null
      }
      case 'luz':
        return s && !aOscuras.has(s.id) ? sale('Volvió la luz', casa, destino('sistema')) : null
      case 'apagon_general':
        return apagados.size >= APAGON_GENERAL ? sale(`Apagón en ${apagados.size} sistemas`, '', destino('alertas')) : null
      case 'manana': {
        const dia = f.datos.dice!.dia
        if (f.ref) {
          const v = V.get(f.ref)
          return v && s && v.dia === dia && v.tecnicoId && v.estado === 'programada' && !v.cancelada
            ? sale('Mañana es tu visita', cuando({ dia, desde: v.desde, hasta: v.hasta }), destino('visita', v.id)) : null
        }
        const suyas = deManana.filter((v) => v.dia === dia && vanA(v).includes(u.id))
        return suyas.length ? sale(`Mañana: ${suyas.length} ${suyas.length === 1 ? 'visita' : 'visitas'}`, suyas.slice(0, 3).map((v) => v.sistema).join(', ') + (suyas.length > 3 ? '…' : ''), destino('agenda')) : null
      }
      case 'visita_puesta': case 'visita_asignada': case 'visita_cambiada': case 'visita_quitada': {
        const v = V.get(f.ref!), dice = f.datos.dice ?? null, sabia = f.datos.sabia ?? null
        if (!v || !s || (!v.cancelada && v.estado !== 'programada')) return null
        const suya = !v.cancelada && v.dia && v.tecnicoId && (cliente || vanA(v).includes(u.id)) ? { dia: v.dia, desde: v.desde, hasta: v.hasta } : null
        // Si volvió a cambiar, hablará el aviso siguiente.
        if (dice ? !suya || suya.dia !== dice.dia || suya.desde !== dice.desde || suya.hasta !== dice.hasta : !!suya) return null
        if (que === 'visita_quitada') return sale('Ya no tienes una visita', [sabia && elDia(sabia.dia), visible && s.nombre].filter(Boolean).join(' · '), { pantalla: 'agenda', sistemaId: null, id: null })
        const d = destino('visita', v.id)
        if (!dice) return sale(v.cancelada ? 'Se canceló tu visita' : 'Tu visita quedó sin día', sabia ? elDia(sabia.dia) : '', d)
        const titulo = que === 'visita_puesta' ? 'Visita programada' : que === 'visita_asignada' ? 'Visita asignada' : 'Cambió tu visita'
        return sale(titulo, cliente ? cuando(dice) : `${cuando(dice)} · ${casa}`, d)
      }
      case 'cotizacion': {
        const c = C.get(f.ref!)
        return c && s && c.estado === 'enviada' && c.vence >= hoy ? sale('Cotización por contestar', c.motivo, destino('cotizacion', c.id)) : null
      }
      case 'respuesta': {
        const c = C.get(f.ref!)
        return c && (c.estado === 'aceptada' || c.estado === 'rechazada') ? sale(`Cotización ${c.estado}`, [c.numero, s?.nombre].filter(Boolean).join(' · '), destino('cotizacion', c.id)) : null
      }
      case 'solicitud': {
        const p = P.get(f.ref!)
        return p && s && p.estado !== 'cerrada' ? sale('Solicitud nueva', casa, destino('solicitud', p.id)) : null
      }
    }
  }
  const de = (f: FilaAviso): Dicho | null => {
    const u = persona.get(f.usuarioId), que = f.que as Api.QueAviso
    if (!u || !REGLAS[que]?.a.includes(u.rol) || avisoApagado(que, ctx.funciones.apagadas)) return null
    const tema = REGLAS[que].tema, d = decide.de(u.id, f.sistemaId)
    // La que se pide uno mismo suena siempre; la que junta varias, como la que más de las que junta.
    const varias = que === 'falla' && f.datos.varias
    let modo = que === 'prueba' ? 'suena' : varias ? (juntadas(f, u).some((a) => decide.de(u.id, a.sistemaId).modos.fallas === 'suena') ? 'suena' : 'calla') : modoDeAviso(que, d)
    if (modo === 'no') return null
    const c = contenido(f, u, que), deTrabajo = esDeTrabajo(tema), mio = !deTrabajo && d.mio && que !== 'prueba'
    // Las fallas y la que uno se pide no esperan.
    let espera = modo === 'suena' && que !== 'falla' && que !== 'prueba' ? esperaHasta(decide.suyas(u.id), ctx.ahora(), deTrabajo ? d.noche.trabajo : d.noche.sistema) : null
    // Lo que caducaría esperando llega callado en vez de perderse: lo de mañana, a quien su noche empieza temprano.
    if (espera && espera >= f.caduca) { modo = 'calla'; espera = null }
    return c && { contenido: c, canal: canalDe(que, tema, modo, mio), modo, espera, mio }
  }
  return new Map(filas.flatMap((f) => { const x = de(f); return x ? [[f.numero, x] as const] : [] }))
}
