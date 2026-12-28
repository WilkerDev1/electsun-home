/**
 * Lo que dice cada aviso, escrito para quien lo lee y con lo que hay ahora. Lo que ya no es verdad, o quien lo lee ya no
 * puede ver, no se escribe: con esto se decide al mandarlo y otra vez al entregarlo.
 */
import { and, eq, gte, inArray, isNotNull, isNull } from 'drizzle-orm'
import { avisoApagado, type Api } from '@electsun/contratos'
import { episodiosDe, leToca } from '../alertas.ts'
import { alertas, avisos, avisosLeidos, cotizaciones, preferencias, sistemas, solicitudes, visitas } from '../bd/esquema.ts'
import { vanA } from '../consultas/agenda.ts'
import { daLaCasa } from '../consultas/sistemas.ts'
import type { Ctx } from '../contexto.ts'
import { textoAlerta } from '../dominio/situacion.ts'
import { diaLocal, fechaCorta, ZONA } from '../dominio/tiempo.ts'
import type { Persona } from './anotar.ts'
import { APAGON_GENERAL, REGLAS, type SuVisita } from './reglas.ts'

export type FilaAviso = typeof avisos.$inferSelect
export type Contenido = Pick<Api.AvisoNuevo, 'titulo' | 'texto' | 'hora' | 'destino'>
export type Ve = (usuarioId: string, sistemaId: string) => boolean

/** Los canales que cada uno calló, de `preferencias`. */
export const CLAVE_CALLADOS = 'avisos.callados'
export async function calladosDe(ctx: Ctx, usuarios: string[]): Promise<Map<string, Set<string>>> {
  if (!usuarios.length) return new Map()
  const filas = await ctx.bd.select().from(preferencias).where(and(eq(preferencias.clave, CLAVE_CALLADOS), inArray(preferencias.usuarioId, usuarios)))
  return new Map(filas.map((f) => [f.usuarioId, new Set(Array.isArray(f.valor.canales) ? f.valor.canales as string[] : [])]))
}

const SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const elDia = (dia: string) => `${SEMANA[new Date(`${dia}T00:00:00Z`).getUTCDay()]} ${fechaCorta(dia)}`
const reloj = (min: number) => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')} ${min < 720 ? 'am' : 'pm'}`
const cuando = (v: SuVisita) => (v.desde === null || v.hasta === null ? elDia(v.dia) : `${elDia(v.dia)}, ${reloj(v.desde)} a ${reloj(v.hasta)}`)
const deQue = <T>(filas: FilaAviso[], ...que: Api.QueAviso[]) => [...new Set(filas.filter((f) => que.includes(f.que as Api.QueAviso)).flatMap((f) => (f.ref ? [f.ref] : [])))] as T[]

/** Por su número. El que falta ya no se dice. */
export async function escribir(ctx: Ctx, filas: FilaAviso[], gente: Persona[], ve: Ve): Promise<Map<number, Contenido>> {
  const persona = new Map(gente.map((u) => [u.id, u])), hoy = diaLocal(ctx.ahora(), ZONA)
  const leer = <T>(ids: string[], f: () => Promise<T[]>): Promise<T[]> => (ids.length ? f() : Promise.resolve([]))
  const porId = <T extends { id: string }>(L: T[]) => new Map(L.map((x) => [x.id, x]))

  const idAlertas = deQue<string>(filas, 'falla', 'apagon'), idVisitas = deQue<string>(filas, 'visita_puesta', 'visita_asignada', 'visita_cambiada', 'visita_quitada', 'manana')
  const idCotizaciones = deQue<string>(filas, 'cotizacion', 'respuesta'), idSolicitudes = deQue<string>(filas, 'solicitud'), idSistemas = [...new Set(filas.flatMap((f) => f.sistemaId ?? []))]
  const A = porId(await leer(idAlertas, () => ctx.bd.select().from(alertas).where(inArray(alertas.id, idAlertas))))
  const V = porId(await leer(idVisitas, () => ctx.bd.select({
    id: visitas.id, estado: visitas.estado, dia: visitas.dia, desde: visitas.dichoDesde, hasta: visitas.dichoHasta, tecnicoId: visitas.tecnicoId, acompanan: visitas.acompanan, cancelada: visitas.cancelada,
  }).from(visitas).where(inArray(visitas.id, idVisitas))))
  const C = porId(await leer(idCotizaciones, () => ctx.bd.select().from(cotizaciones).where(inArray(cotizaciones.id, idCotizaciones))))
  const P = porId(await leer(idSolicitudes, () => ctx.bd.select({ id: solicitudes.id, estado: solicitudes.estado }).from(solicitudes).where(inArray(solicitudes.id, idSolicitudes))))
  const S = porId(await leer(idSistemas, () => ctx.bd.select({ id: sistemas.id, nombre: sistemas.nombre, sector: sistemas.sector, escena: sistemas.escena }).from(sistemas).where(inArray(sistemas.id, idSistemas))))

  // Lo que se cuenta entre todos los sistemas, solo si alguien lo pregunta.
  const juntas = filas.some((f) => f.datos.varias), conLuz = filas.filter((f) => f.que === 'luz').flatMap((f) => f.sistemaId ?? [])
  const criticas = juntas ? await ctx.bd.select().from(alertas).where(and(eq(alertas.gravedad, 'critica'), isNull(alertas.hasta))) : []
  // Las que ya leyó en la campana no cuentan. La que venía en el grupo, solo si la leyó después: antes de ponerse grave no era esta.
  const leidas = new Map((await leer(criticas.map((a) => a.id), () => ctx.bd.select().from(avisosLeidos)
    .where(and(inArray(avisosLeidos.usuarioId, [...persona.keys()]), inArray(avisosLeidos.alertaId, criticas.map((a) => a.id)))))).map((x) => [`${x.usuarioId}|${x.alertaId}`, x]))
  const leyo = (f: FilaAviso, a: { id: string; veces: number }) => { const x = leidas.get(`${f.usuarioId}|${a.id}`); return !!x && x.veces === a.veces && (!f.datos.refs?.includes(a.id) || x.leido >= f.creado) }
  const sinRed = filas.some((f) => f.que === 'apagon_general' || f.que === 'luz')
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

  const de = (f: FilaAviso): Contenido | null => {
    const u = persona.get(f.usuarioId), que = f.que as Api.QueAviso
    if (!u || !REGLAS[que]?.a.includes(u.rol) || avisoApagado(que, ctx.funciones.apagadas)) return null
    const cliente = u.rol === 'cliente', s = f.sistemaId ? S.get(f.sistemaId) : undefined
    const visible = !!f.sistemaId && ve(u.id, f.sistemaId)
    // La visita que ya no es suya es lo único que se le dice de una casa que quizá ya no ve.
    if (f.sistemaId && !visible && que !== 'visita_quitada') return null
    const casa = s ? (cliente ? s.nombre : `${s.nombre} · ${s.sector}`) : ''
    const destino = (pantalla: Api.AvisoNuevo['destino']['pantalla'], id: string | null = null) => ({ pantalla, sistemaId: visible ? f.sistemaId : null, id: visible ? id : null })
    const sale = (titulo: string, texto: string, d: Api.AvisoNuevo['destino'], hora = f.creado): Contenido => ({ titulo, texto, destino: d, hora: hora.toISOString() })

    switch (que) {
      case 'falla': {
        if (f.datos.varias) {
          const n = new Set(criticas.filter((a) => !leyo(f, a) && ve(u.id, a.sistemaId) && leToca(a, u.rol, ctx.funciones.apagadas) && (u.rol !== 'administrador' || !conVisita.has(a.sistemaId))).map((a) => a.sistemaId)).size
          return n ? sale(`${n} ${n === 1 ? 'sistema' : 'sistemas'} con falla grave`, u.rol === 'administrador' ? 'Sin visita puesta' : '', destino('alertas')) : null
        }
        const a = A.get(f.ref!)
        if (!a || !s || a.hasta || a.gravedad !== 'critica' || !leToca(a, u.rol, ctx.funciones.apagadas) || (u.rol === 'administrador' && conVisita.has(a.sistemaId))) return null
        return sale(textoAlerta(a, s.escena, undefined, !cliente)?.titulo ?? a.titulo, casa, destino('alerta', a.id), a.desde)
      }
      case 'apagon': {
        const a = A.get(f.ref!)
        return a && s && !a.hasta && a.asunto === 'apagon' ? sale('Sin red eléctrica', casa, destino('alerta', a.id), episodiosDe(a).at(-1)!.desde) : null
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
  return new Map(filas.flatMap((f) => { const c = de(f); return c ? [[f.numero, c] as const] : [] }))
}
