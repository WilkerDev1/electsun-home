/**
 * La cola: lo que ya toca se libera (desde ahí la app lo puede pedir) y por cada persona con algo nuevo se despierta su
 * teléfono con un número. Se apunta como mandado antes de mandarlo: tras un corte a mitad no se repite, y lo que no llegó
 * sigue en la lista para cuando la app pregunte. Lo que suena y no es grave espera a que acabe la noche o la pausa.
 */
import { and, count, eq, gt, gte, inArray, isNotNull, isNull, like, lt, lte, ne, notInArray, or, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { alertas, aparatos, avisos, avisosLeidos, sesiones } from '../bd/esquema.ts'
import { aparatosVivos, olvidarFichas, type Aparato } from '../consultas/aparatos.ts'
import { quienesVen } from '../consultas/sistemas.ts'
import type { Ctx } from '../contexto.ts'
import { diaLocal, horaDelDia, inicioDia, ZONA } from '../dominio/tiempo.ts'
import { decisor, type Decisor } from './ajustes.ts'
import { anotar, apuntarAvisos, repasar, type Persona } from './anotar.ts'
import { esDeTrabajo } from './decidir.ts'
import type { Mensajero } from './mensajero.ts'
import { FALLAS_SUELTAS, modoDeAviso, REGLAS, TOPE_AL_DIA } from './reglas.ts'
import { escribir, type Dicho, type FilaAviso } from './textos.ts'

const LOTE = 2000
/** Personas que se apuntan como mandadas de una vez, y envíos a la vez. */
const TANDA = 200, A_LA_VEZ = 20
/** Cuánto se espera antes de cada reintento, en minutos. Después se deja: queda en la lista. */
const REINTENTOS = [1, 5, 15, 60]
/** Lo que se guarda después de caducar, para que su llave siga impidiendo repetirlo. */
const DIAS_GUARDADO = 7

/** Lo que se escribe de esas filas, mirando qué ve cada quien ahora. */
async function dichoDe(ctx: Ctx, filas: FilaAviso[], personas: Persona[], decide: Decisor): Promise<Map<number, Dicho>> {
  if (!filas.length) return new Map()
  // La que cuenta varias fallas habla de sistemas que no van en su fila.
  const deVarias = filas.some((f) => f.datos.varias) ? await ctx.bd.selectDistinct({ s: alertas.sistemaId }).from(alertas).where(and(eq(alertas.gravedad, 'critica'), isNull(alertas.hasta))) : []
  const ven = await quienesVen(ctx, [...new Set([...filas.flatMap((f) => f.sistemaId ?? []), ...deVarias.map((x) => x.s)])], personas)
  return escribir(ctx, filas, personas, (u, s) => !!ven.get(s)?.has(u), decide)
}

/** Para que no se vuelvan a mirar hasta que acabe la noche o la pausa de cada uno. */
async function aplazar(ctx: Ctx, numeros: number[], hasta: Map<string, Date>): Promise<void> {
  if (!numeros.length) return
  await ctx.bd.update(avisos).set({
    para: sql`(${JSON.stringify(Object.fromEntries([...hasta].map(([u, t]) => [u, t.toISOString()])))}::jsonb ->> ${avisos.usuarioId}::text)::timestamptz`,
    datos: sql`${avisos.datos} || '{"aplazado":true}'::jsonb`,
  }).where(inArray(avisos.numero, numeros))
}

/** Cambió lo que quiere: lo que esperaba a la mañana se vuelve a mirar. */
export async function volverAMirar(ctx: Ctx, usuarioId: string): Promise<void> {
  await ctx.bd.update(avisos).set({ para: ctx.ahora(), datos: sql`${avisos.datos} - 'aplazado'` })
    .where(and(eq(avisos.usuarioId, usuarioId), isNull(avisos.empujado), isNull(avisos.descartado), sql`${avisos.datos} ? 'aplazado'`))
}

async function liberar(ctx: Ctx, gente: Persona[]): Promise<void> {
  await ctx.bd.transaction(async (bd) => {
    const tx = { ...ctx, bd }, ahora = ctx.ahora()
    await bd.execute(sql`select pg_advisory_xact_lock(7003)`)
    const debidas = await bd.select().from(avisos)
      .where(and(isNull(avisos.liberado), isNull(avisos.descartado), lte(avisos.para, ahora), inArray(avisos.usuarioId, gente.map((u) => u.id))))
      .orderBy(avisos.creado, avisos.numero).limit(LOTE)
    if (!debidas.length) return
    const quienes = [...new Set(debidas.map((f) => f.usuarioId))], suyos = new Set(quienes), personas = gente.filter((u) => suyos.has(u.id))
    const deHoy = await bd.select({ u: avisos.usuarioId, que: avisos.que, s: avisos.sistemaId, n: count() }).from(avisos)
      .where(and(inArray(avisos.usuarioId, quienes), gte(avisos.liberado, inicioDia(diaLocal(ahora, ZONA), ZONA)), notInArray(avisos.que, ['repasar', 'prueba']))).groupBy(avisos.usuarioId, avisos.que, avisos.sistemaId)
    const decide = await decisor(tx, personas), dicho = await dichoDe(tx, debidas, personas, decide)

    // Cada bolsa lleva su cuenta: lo grave, lo que suena y lo que llega callado, y lo de los míos aparte.
    const bolsa = (u: string, que: FilaAviso['que'], calla: boolean, mio: boolean) => ({ k: `${u}|${mio}|${calla ? 'calla' : que === 'falla' ? 'grave' : 'normal'}`, tope: calla ? TOPE_AL_DIA.calla : que === 'falla' ? TOPE_AL_DIA.grave : TOPE_AL_DIA.normal })
    const van = new Map<string, number>()
    for (const x of deHoy) {
      const que = x.que as Api.QueAviso, d = decide.de(x.u, x.s)
      const { k } = bolsa(x.u, x.que, modoDeAviso(que, d) !== 'suena', !esDeTrabajo(REGLAS[que].tema) && d.mio)
      van.set(k, (van.get(k) ?? 0) + Number(x.n))
    }

    // Leída en la campana mientras esperaba: ya se dio por vista.
    const leidas = new Set((await bd.select({ n: avisos.numero }).from(avisos)
      .innerJoin(avisosLeidos, and(eq(avisosLeidos.usuarioId, avisos.usuarioId), eq(avisosLeidos.alertaId, avisos.ref), gte(avisosLeidos.leido, avisos.creado)))
      .where(inArray(avisos.numero, debidas.map((f) => f.numero)))).map((x) => x.n))

    const fuera: number[] = [], despues: number[] = [], hastaDe = new Map<string, Date>(), salen: [FilaAviso, Dicho][] = []
    for (const f of debidas) {
      const x = dicho.get(f.numero)
      if (f.caduca <= ahora || leidas.has(f.numero) || !x) { fuera.push(f.numero); continue }
      if (x.espera) { despues.push(f.numero); hastaDe.set(f.usuarioId, x.espera) }
      else salen.push([f, x])
    }

    // Muchas fallas de golpe: una que dice cuántas. Las de los míos no se juntan.
    const sueltas = Map.groupBy(salen.filter(([f, x]) => f.que === 'falla' && !f.datos.varias && !x.mio).map(([f]) => f), (f) => f.usuarioId)
    const juntas = [...sueltas].filter(([, L]) => L.length > FALLAS_SUELTAS)
    const juntadas = new Set(juntas.flatMap(([, L]) => L.map((f) => f.numero)))
    fuera.push(...juntadas)
    // Una por hora como mucho: otra oleada por la tarde vuelve a sonar, y sustituye a la de antes.
    const llave = `fallas_varias:${diaLocal(ahora, ZONA)}:${Math.floor(horaDelDia(ahora, ZONA))}`
    if (juntas.length) await bd.update(avisos).set({ descartado: ahora }).where(and(inArray(avisos.usuarioId, juntas.map(([u]) => u)), like(avisos.llave, 'fallas_varias:%'), ne(avisos.llave, llave)))
    await apuntarAvisos(tx, juntas.map(([usuarioId, L]) => ({ usuarioId, que: 'falla', llave, datos: { varias: true, refs: L.flatMap((f) => f.ref ?? []) } })))
    if (juntas.length) await bd.update(avisos).set({ para: ahora }).where(and(eq(avisos.llave, llave), isNull(avisos.liberado), inArray(avisos.usuarioId, juntas.map(([u]) => u))))

    const libres: number[] = []
    for (const [f, x] of salen) {
      if (juntadas.has(f.numero)) continue
      const { k, tope } = bolsa(f.usuarioId, f.que, x.modo === 'calla', x.mio), n = van.get(k) ?? 0
      if (f.que === 'prueba') libres.push(f.numero)
      else if (n >= tope) fuera.push(f.numero)
      else { libres.push(f.numero); van.set(k, n + 1) }
    }
    if (libres.length) await bd.update(avisos).set({ liberado: ahora }).where(inArray(avisos.numero, libres))
    await aplazar(tx, despues, hastaDe)
    if (fuera.length) await bd.update(avisos).set({ descartado: ahora }).where(inArray(avisos.numero, fuera))
  })
}

async function empujar(ctx: Ctx, gente: Persona[], vivos: Aparato[], mensajero: Mensajero): Promise<void> {
  const ahora = ctx.ahora()
  // En el respaldo: lo que ya tocaba antes de que este atendiera pudo mandarlo el principal después de su última copia.
  if (ctx.config.respaldo) {
    const desde = new Date(ctx.config.respaldo.desde)
    await ctx.bd.update(avisos).set({ empujado: ahora }).where(and(isNull(avisos.empujado), lt(avisos.creado, desde), lt(avisos.para, desde)))
  }
  // A los que no tienen ficha no se les manda nada: preguntan ellos.
  const suyos = Map.groupBy(vivos.filter((a): a is Aparato & { ficha: string } => !!a.ficha), (a) => a.usuarioId)
  if (!suyos.size) return
  // Las fallas primero: lo que espera a la mañana no les quita el sitio.
  const tocan = await ctx.bd.select().from(avisos).where(and(
    isNotNull(avisos.liberado), isNull(avisos.empujado), isNull(avisos.descartado), isNull(avisos.visto), lte(avisos.para, ahora), gt(avisos.caduca, ahora),
    inArray(avisos.usuarioId, [...suyos.keys()]),
  )).orderBy(sql`case when ${avisos.que} in ('falla', 'repasar') then 0 else 1 end`, avisos.creado, avisos.numero).limit(LOTE)
  if (!tocan.length) return

  // Vale lo que quiere ahora y lo que es verdad ahora, no lo de cuando se apuntó.
  const conAlgo = new Set(tocan.map((f) => f.usuarioId)), personas = gente.filter((u) => conAlgo.has(u.id))
  const porEscribir = tocan.filter((f) => f.que !== 'repasar')
  const decide = await decisor(ctx, personas), dicho = await dichoDe(ctx, porEscribir, personas, decide)
  const van: FilaAviso[] = [], nada: number[] = [], despues: number[] = [], hastaDe = new Map<string, Date>()
  for (const f of tocan) {
    if (f.que === 'repasar') { van.push(f); continue }
    const x = dicho.get(f.numero)
    if (!x) { nada.push(f.numero); continue }
    if (x.espera) { despues.push(f.numero); hastaDe.set(f.usuarioId, x.espera) }
    else van.push(f)
  }
  if (nada.length) await ctx.bd.update(avisos).set({ empujado: ahora }).where(inArray(avisos.numero, nada))
  await aplazar(ctx, despues, hastaDe)
  const porPersona = [...Map.groupBy(van, (f) => f.usuarioId)]

  for (let i = 0; i < porPersona.length; i += TANDA) {
    const tanda = porPersona.slice(i, i + TANDA)
    // Antes de mandar: si esto se corta aquí, no salen dos veces.
    await ctx.bd.update(avisos).set({ empujado: ahora, intentos: sql`${avisos.intentos} + 1` }).where(inArray(avisos.numero, tanda.flatMap(([, L]) => L.map((f) => f.numero))))
    const envios = tanda.flatMap(([usuarioId, L]) => {
      const nuevos = L.filter((f) => f.que !== 'repasar'), suenan = nuevos.filter((f) => dicho.get(f.numero)!.modo === 'suena')
      const primero = suenan.find((f) => f.que === 'falla') ?? suenan.at(-1) ?? nuevos.at(-1), menos = L.find((f) => f.que === 'repasar')?.datos.menos
      // Con algo nuevo se despiertan todos; para quitar lo visto, no hace falta el que lo marcó.
      // En un reintento, solo los que faltaron.
      const falta = (a: Aparato) => L.some((f) => !f.datos.faltan || f.datos.faltan.includes(a.sesion))
      return suyos.get(usuarioId)!.filter((a) => falta(a) && (nuevos.length || a.sesion !== menos)).map((a) => ({ a, numero: primero?.numero ?? 0, urgente: suenan.length > 0 }))
    })
    let llego = 0
    /** De cada persona, las sesiones de los teléfonos a los que no se pudo. */
    const faltan: Record<string, string[]> = {}, muertas: string[] = []
    let k = 0
    await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, envios.length) }, async () => {
      while (k < envios.length) {
        const { a, numero, urgente } = envios[k++]!
        const r = await mensajero.enviar(a.ficha, numero, urgente).catch(() => 'luego' as const)
        if (r === 'bien') llego++
        else if (r === 'luego') (faltan[a.usuarioId] ??= []).push(a.sesion)
        else muertas.push(a.ficha)
      }
    }))
    await olvidarFichas(ctx, muertas)
    const otraVez = tanda.filter(([u]) => faltan[u]).flatMap(([, L]) => L)
    // Los que van por el mismo intento esperan lo mismo: una sentencia por cada espera.
    for (const [minutos, L] of Map.groupBy(otraVez, (f) => REINTENTOS[f.intentos])) {
      if (minutos === undefined) continue
      await ctx.bd.update(avisos).set({
        empujado: null, para: new Date(ahora.getTime() + minutos * 60_000),
        datos: sql`${avisos.datos} || jsonb_build_object('faltan', ${JSON.stringify(faltan)}::jsonb -> ${avisos.usuarioId}::text)`,
      }).where(inArray(avisos.numero, L.map((f) => f.numero)))
    }
    // No llegó ninguno: no se insiste con los demás en esta vuelta.
    if (!llego && otraVez.length) return
  }
}

/** Una vuelta entera, de una en una. Sin mensajero no se manda nada, y la app los puede pedir igual. */
export function despachador(ctx: Ctx, mensajero: Mensajero | null) {
  let cola = Promise.resolve()
  const vuelta = async () => {
    const vivos = await aparatosVivos(ctx)
    const gente = [...new Map(vivos.map((a) => [a.usuarioId, { id: a.usuarioId, rol: a.rol, clienteId: a.clienteId }])).values()]
    await anotar(ctx, gente)
    if (!gente.length) return
    await liberar(ctx, gente)
    if (mensajero) await empujar(ctx, gente, vivos, mensajero)
  }
  const despachar = () => {
    const esta = cola.then(vuelta)
    cola = esta.catch(() => {})
    return esta
  }
  /** La que esté en marcha, para no cerrar la base debajo. */
  return Object.assign(despachar, { terminar: () => cola })
}

/** El que junta varias fallas, cuando ya se leyeron todas las que juntó. */
const TODAS_LEIDAS = sql`(${avisos.datos} -> 'refs' is not null and not exists (
  select 1 from jsonb_array_elements_text(${avisos.datos} -> 'refs') r where not exists (
    select 1 from ${avisosLeidos} where ${avisosLeidos.usuarioId} = ${avisos.usuarioId} and ${avisosLeidos.alertaId}::text = r and ${avisosLeidos.leido} >= ${avisos.creado})))`
/** Visto en un aparato: se quita de la lista, y a los demás se les despierta para que lo quiten. */
export async function marcarVistos(ctx: Ctx, usuarioId: string, sesion: string, cuales: { numeros: number[] } | { refs: string[] }): Promise<number> {
  const marcados = await ctx.bd.update(avisos).set({ visto: ctx.ahora() }).where(and(
    eq(avisos.usuarioId, usuarioId), isNotNull(avisos.liberado), isNull(avisos.visto),
    'numeros' in cuales ? inArray(avisos.numero, cuales.numeros) : or(inArray(avisos.ref, cuales.refs), TODAS_LEIDAS),
  )).returning({ n: avisos.numero })
  if (marcados.length) await repasar(ctx, [usuarioId], sesion)
  return marcados.length
}

export async function purgarAvisos(ctx: Ctx): Promise<void> {
  await ctx.bd.delete(avisos).where(lt(avisos.caduca, new Date(ctx.ahora().getTime() - DIAS_GUARDADO * 86_400_000)))
  await ctx.bd.delete(aparatos).where(sql`not exists (select 1 from ${sesiones} where ${sesiones.tokenHash} = ${aparatos.sesion} and ${sesiones.vence} > ${ctx.ahora().toISOString()}::timestamptz)`)
}
