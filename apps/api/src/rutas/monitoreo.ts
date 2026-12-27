import { randomUUID } from 'node:crypto'
import { and, desc, eq, gt, isNull, notInArray, sql, inArray, ne, not, or } from 'drizzle-orm'
import { Api, tema, type MsgOrden, type MsgRespuesta } from '@electsun/contratos'
import { alertas, equipos, escaneos, linkCanales, linkCortes, linkInversores, links, ordenesLink, relevos, sistemas } from '../bd/esquema.ts'
import { huella, iguales, limitador } from '../claves.ts'
import { ErrorHttp, noExiste, porRehacer, type Ctx } from '../contexto.ts'
import { CAMPO_MODELO, CAMPO_SERIE, CAMPO_USO, deducir, enCatalogo, secciones, USO_DICHO } from '../consultas/escaneo.ts'
import { fijarInversorDelLink, filaEquipo, inversoresDe, inversorLeido, perfilDe, revisarVencimientos } from '../consultas/equipos.ts'
import { limitesDe } from '../consultas/ficha.ts'
import { detalleSistema, type Quien, type Sistema } from '../consultas/sistemas.ts'
import { emitirSituacion } from '../consultas/situacion.ts'
import { inversorQueLee, ponerInversor, revisarEquipoDetectado } from '../consultas/inversor.ts'
import { monitoreoDe, nombreEquipo, perfilDeRegistros } from '../consultas/vivo.ts'
import { ajusteApi, fichaMonitoreo, linkDe } from '../consultas/monitoreo.ts'
import { apuntarHecho, tomarSistema } from '../consultas/instalacion.ts'
import { lectores, linkElegido, linksDe } from '../consultas/enlaces.ts'
import { plantaDe, revisarPlanta } from '../consultas/planta.ts'
import type { Manejadores } from './tipos.ts'

/** Los identificadores de los Link de la flota de demostración: no hay nadie detrás. */
const LINK_DE_MENTIRA = 'EL-DEMO-'
export const huellaCodigo = (linkId: string, codigo: string) => huella(`${linkId}:${codigo}`)

async function cargarEscaneo(ctx: Ctx, id: string) {
  const [e] = await ctx.bd.select().from(escaneos).where(eq(escaneos.id, id))
  if (!e) throw noExiste()
  return e
}

export function monitoreoRutas(ctx: Ctx): Manejadores<
  'linksCercanos' | 'vincular' | 'decirCanales' | 'desvincular' | 'escanear' | 'escaneos' | 'escaneo' | 'aplicarEscaneo' | 'emulador' | 'ajustarEmulador' | 'monitoreo' | 'ritmoMonitoreo' | 'identificarMonitoreo'
> {
  const intentos = limitador(5, 3_600_000, ctx.ahora)
  const escaneando = new Map<string, Promise<Api.Escaneo>>()

  async function emulador(planta: string | null, cuerpo?: unknown): Promise<Api.EstadoEmulador> {
    if (!planta) throw new ErrorHttp(404, 'no_emulado', 'Este sistema no es emulado.')
    const respuesta = await fetch(`${ctx.config.emuladorUrl}/plantas/${encodeURIComponent(planta)}`, {
      ...(cuerpo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) } : {}),
      signal: AbortSignal.timeout(5000),
    }).catch(() => null)
    const estado = respuesta?.ok ? Api.EstadoEmulador.strip().safeParse(await respuesta.json().catch(() => null)) : null
    if (!estado?.success) throw new ErrorHttp(503, 'emulador_apagado', 'El emulador no responde.')
    return estado.data
  }

  /** Manda una orden al Link, deja escrito quién la dio y espera un poco a que conteste. */
  async function ordenar(s: Sistema, u: Quien, pedir: { accion: 'ritmo'; segundos: number } | { accion: 'identificar' }, linkId: string | undefined): Promise<Api.AjusteMonitoreo> {
    const l = await linkDe(ctx, s.id, linkId)
    if (!l.enLinea) throw new ErrorHttp(409, 'sin_conexion', 'El monitoreo está sin conexión: la orden no llegaría.')
    const id = randomUUID(), pedido = ctx.ahora()
    const segundos = pedir.accion === 'ritmo' ? pedir.segundos : null
    await ctx.bd.insert(ordenesLink).values({ id, linkId: l.linkId, sistemaId: s.id, usuarioId: u!.id, quien: u!.nombre, accion: pedir.accion, segundos, pedido })
    if (ctx.config.modoDemo && l.linkId.startsWith(LINK_DE_MENTIRA)) {
      // Los de la flota de demostración no existen: se da por hecho, para que se pueda enseñar.
      await ctx.bd.update(ordenesLink).set({ ok: true, respondido: ctx.ahora() }).where(eq(ordenesLink.id, id))
      if (segundos !== null && l.estado) await ctx.bd.update(links).set({ estado: { ...l.estado, ritmoS: segundos } }).where(eq(links.linkId, l.linkId))
    } else {
      const espera = new Promise<void>((resolver) => {
        const corte = setTimeout(resolver, ctx.config.esperaEscaneoMs)
        ctx.esperas.set(id, { linkId: l.linkId, resolver: () => { clearTimeout(corte); resolver() } })
      })
      const sobre = { v: 1 as const, ts: pedido.toISOString(), id }
      const orden: MsgOrden = pedir.accion === 'ritmo' ? { ...sobre, orden: 'ritmo', segundos: pedir.segundos } : { ...sobre, orden: 'identificar', forzar: true }
      await ctx.publicar(tema(l.linkId, 'orden'), JSON.stringify(orden))
      await espera
      ctx.esperas.delete(id)
    }
    const [hecha] = await ctx.bd.select().from(ordenesLink).where(eq(ordenesLink.id, id))
    return ajusteApi(hecha!)
  }

  /** El último escaneo bueno del mismo inversor: si lo cambiaron entretanto, compararlos no dice nada. */
  async function anterior(sistemaId: string, inversorId: string | null | undefined): Promise<Api.Escaneo | null> {
    const [e] = await ctx.bd.select({ r: escaneos.resultado }).from(escaneos).where(and(eq(escaneos.sistemaId, sistemaId), sql`${escaneos.resultado}->>'estado' = 'listo'`,
      inversorId === undefined ? undefined : sql`${escaneos.resultado}->>'inversorId' = ${inversorId}`))
      .orderBy(desc(sql`${escaneos.resultado}->>'pedido'`)).limit(1)
    if (!e) return null
    const [cambio] = await ctx.bd.select({ ts: relevos.ts }).from(relevos).where(and(eq(relevos.sistemaId, sistemaId), gt(relevos.ts, new Date(e.r.pedido)))).limit(1)
    return cambio ? null : e.r
  }

  /** `canal`: a cuál, de un Link que lee varios en el cable; cero, el único. */
  async function explorar(s: Sistema, l: Awaited<ReturnType<typeof linkDe>>, canal: number, equipo: Awaited<ReturnType<typeof linkDe>>['equipo']): Promise<Api.Escaneo> {
    const id = randomUUID(), pedido = ctx.ahora()
    let respuesta: MsgRespuesta | null = null
    if (l.enLinea) {
      const espera = new Promise<MsgRespuesta | null>((resolver) => {
        const corte = setTimeout(() => resolver(null), ctx.config.esperaEscaneoMs)
        ctx.esperas.set(id, { linkId: l.linkId, resolver: (r) => { clearTimeout(corte); resolver(r) } })
      })
      const orden: MsgOrden = { v: 1, ts: pedido.toISOString(), id, orden: 'escaneo_profundo', ...(canal && { idModbus: canal }) }
      await ctx.publicar(tema(l.linkId, 'orden'), JSON.stringify(orden))
      respuesta = await espera
      ctx.esperas.delete(id)
    }
    const perfil = perfilDeRegistros(equipo?.perfil), instalado = await perfilDe(ctx, s.id), lee = await inversorLeido(ctx, s.id, instalado, l.linkId, canal), varios = inversoresDe(instalado).length > 1
    const previo = respuesta?.ok ? await anterior(s.id, varios ? lee : undefined) : null
    // Lo que aguanta el que contesta, no otro.
    const suyo = varios && lee ? { ...instalado, equipos: instalado.equipos.filter((i) => i.tipo !== 'inversor' || i.id === lee), strings: instalado.strings.filter((x) => x.inversorId === lee) } : instalado
    // Con varios en el cable, la que se pidió; con uno, la que dijo que usa, si dijo una que valga.
    const direccion = canal || equipo?.puerto?.idModbus || 0
    const resultado: Api.Escaneo = {
      id, sistemaId: s.id, pedido: pedido.toISOString(), ...(varios && { inversorId: lee }), idModbus: direccion >= 1 && direccion <= 247 ? direccion : null,
      estado: respuesta?.ok ? 'listo' : 'error',
      duracionMs: respuesta ? (respuesta.duracionMs ?? ctx.ahora().getTime() - pedido.getTime()) : null,
      error: respuesta?.ok ? null : !l.enLinea ? 'El monitoreo está sin conexión.' : (respuesta?.error ?? 'El equipo no respondió a tiempo.'),
      secciones: respuesta?.ok ? secciones(respuesta, perfil, ctx.config.socBajo, { previo, limites: limitesDe(suyo) }) : [],
      ...(respuesta?.ok ? { comparado: previo && { id: previo.id, pedido: previo.pedido } } : {}),
      deducido: respuesta?.ok ? deducir(respuesta, equipo, instalado, perfil, lee, s.usoBateria) : [],
    }
    await ctx.bd.insert(escaneos).values({ id, sistemaId: s.id, resultado })
    return resultado
  }

  /** Lo que se dice de cada dirección, antes de tocar nada. `ids`: las que ese Link lee. */
  async function comprobarCanales(sistemaId: string, linkId: string, ids: number[], dicho: { idModbus: number; inversorId: string }[]) {
    if (!ids.length) throw new ErrorHttp(400, 'un_solo_inversor', 'Ese equipo lee un solo inversor.')
    if (new Set(dicho.map((c) => c.idModbus)).size < dicho.length || new Set(dicho.map((c) => c.inversorId)).size < dicho.length) throw new ErrorHttp(400, 'repetido', 'Cada dirección va con un inversor distinto.')
    if (dicho.some((c) => !ids.includes(c.idModbus))) throw new ErrorHttp(400, 'direccion_desconocida', 'Ese equipo no lee ningún inversor en una de esas direcciones.')
    const hay = inversoresDe(await perfilDe(ctx, sistemaId)), I = dicho.map((c) => c.inversorId)
    if (I.some((x) => !hay.some((i) => i.id === x))) throw new ErrorHttp(400, 'inversor_desconocido', 'Ese inversor no es de este sistema.')
    const ajenos = await ctx.bd.select({ x: linkInversores.linkId }).from(linkInversores).where(and(inArray(linkInversores.inversorId, I), ne(linkInversores.linkId, linkId))).limit(1)
    if (ajenos.length) throw new ErrorHttp(409, 'inversor_con_link', 'Ese inversor ya lo lee otro equipo. Quítalo primero.')
  }

  /** Lo que se dice ahora de cada dirección sustituye a lo de antes. Lo que no cambia se queda como estaba. */
  const olvidarCanales = (bd: Ctx['bd'], linkId: string, dicho: { idModbus: number; inversorId: string }[]) => bd.delete(linkInversores).where(and(eq(linkInversores.linkId, linkId),
    not(or(...dicho.map((c) => and(eq(linkInversores.canal, c.idModbus), eq(linkInversores.inversorId, c.inversorId))))!)))

  /** Puesto ya quién es cada uno: se rehace lo de la planta, se le pide al Link que diga qué ve y se avisa a las pantallas. */
  async function contarVinculo(sistemaId: string, linkId: string, varios: boolean): Promise<Api.Monitoreo> {
    if (varios) await revisarPlanta(ctx, sistemaId)
    // Que cuente al momento qué equipo es y qué tiene activo: lo de antes de vincular no se guardó.
    const orden: MsgOrden = { v: 1, ts: ctx.ahora().toISOString(), id: randomUUID(), orden: 'identificar' }
    await ctx.publicar(tema(linkId, 'orden'), JSON.stringify(orden))
    const monitoreo = (await monitoreoDe(ctx, sistemaId))!
    ctx.vivo.emitir(sistemaId, { event: 'monitoreo', data: monitoreo })
    await emitirSituacion(ctx, sistemaId)
    return monitoreo
  }

  return {
    async linksCercanos({ ctx, u }) {
      // Un Link sin vincular aún no es de nadie: al cliente no se le enseña ninguno. El suyo lo conecta con el código.
      if (u.rol === 'cliente' || u.solo) return []
      const libres = await ctx.bd.select().from(links).where(and(isNull(links.sistemaId), eq(links.enLinea, true)))
      return libres.map((l) => ({
        linkId: l.linkId, metodo: 'wifi' as const, senal: l.estado?.senal ?? null,
        inversor: nombreEquipo(l.equipo), simulado: l.equipo?.origen !== 'real',
      }))
    },
    async vincular({ ctx, s, entrada }) {
      const { linkId, codigo, metodo, inversorId, canales } = entrada
      if (intentos.agotado(linkId)) throw new ErrorHttp(429, 'demasiados_intentos', 'Demasiados intentos con este equipo. Espera una hora.')
      // Igual que al entrar: el intento cuenta desde que llega, no desde que se sabe que era malo.
      intentos.anotar(linkId)
      const [l] = await ctx.bd.select().from(links).where(eq(links.linkId, linkId))
      if (!l || !iguales(l.codigoHash, huellaCodigo(linkId, codigo))) throw new ErrorHttp(400, 'codigo_incorrecto', 'El equipo o el código no coinciden.')
      intentos.limpiar(linkId)
      if (l.sistemaId && l.sistemaId !== s.id) throw new ErrorHttp(409, 'ya_vinculado', 'Ese equipo ya está vinculado a otro sistema.')
      // Los que lee, si son varios. De un Link corriente, uno solo, sin dirección.
      const suyos = await lectores(ctx, eq(links.linkId, linkId)), varios = !!suyos[0]?.canal
      if (canales) await comprobarCanales(s.id, linkId, varios ? suyos.map((x) => x.canal) : [], canales)
      const lee = varios ? null : await inversorQueLee(ctx, s.id, l, inversorId)
      // Con varios, lo dicho a secas es del primero; el que se sabe, que sea de este sistema antes de tocar nada.
      if (varios && !canales && inversorId) await inversorQueLee(ctx, s.id, l, inversorId, suyos[0]!.canal)
      // Al llegar a un sistema, lo que traiga de antes (lecturas, avisos, su última hora) se queda fuera.
      await ctx.bd.transaction(async (bd) => {
        await tomarSistema({ ...ctx, bd }, s.id)
        const p = await plantaDe({ ...ctx, bd }, s.id), otros = p.links.filter((x) => x.link.linkId !== linkId).length
        // Uno por inversor.
        if (otros && otros >= p.inversores.length) throw new ErrorHttp(409, 'sistema_con_link', otros > 1 ? 'Cada inversor ya tiene su equipo vinculado. Quita uno primero.' : 'El sistema ya tiene un equipo vinculado. Quítalo primero.')
        await bd.update(links).set({ sistemaId: s.id, metodo, ...(l.sistemaId !== s.id && { vinculado: ctx.ahora(), ultimaLectura: null, registradoDesde: l.enLinea ? ctx.ahora() : null }) }).where(eq(links.linkId, linkId))
        if (l.sistemaId !== s.id) await bd.update(linkCanales).set({ ultimaLectura: null }).where(eq(linkCanales.linkId, linkId))
        if (canales) await olvidarCanales(bd, linkId, canales)
      })
      await ponerInversor(ctx, linkId, lee)
      if (canales) for (const c of canales) await ponerInversor(ctx, linkId, c.inversorId, c.idModbus)
      else if (varios) for (const [i, x] of suyos.entries()) {
        const [ya] = await ctx.bd.select({ id: linkInversores.inversorId }).from(linkInversores).where(and(eq(linkInversores.linkId, linkId), eq(linkInversores.canal, x.canal)))
        const cual = i === 0 && inversorId ? inversorId : ya ? null : await inversorQueLee(ctx, s.id, { linkId, equipo: x.link.equipo }, undefined, x.canal)
        await ponerInversor(ctx, linkId, cual, x.canal)
      }
      return contarVinculo(s.id, linkId, varios)
    },
    async decirCanales({ ctx, s, consulta, entrada: { canales } }) {
      const { linkId } = await linkDe(ctx, s.id, consulta.link)
      const suyos = await lectores(ctx, eq(links.linkId, linkId))
      await comprobarCanales(s.id, linkId, suyos[0]?.canal ? suyos.map((x) => x.canal) : [], canales)
      await ctx.bd.transaction(async (bd) => {
        await tomarSistema({ ...ctx, bd }, s.id)
        // Que no lo hayan quitado entretanto.
        const [sigue] = await bd.select({ id: links.linkId }).from(links).where(and(eq(links.linkId, linkId), eq(links.sistemaId, s.id))).for('update')
        if (!sigue) throw noExiste()
        await olvidarCanales(bd, linkId, canales)
      })
      for (const c of canales) await ponerInversor(ctx, linkId, c.inversorId, c.idModbus)
      await revisarEquipoDetectado(ctx, s.id)
      return contarVinculo(s.id, linkId, true)
    },
    async desvincular({ ctx, s, consulta }) {
      const suyos = await linksDe(ctx, s.id), l = await linkElegido(ctx, s.id, consulta.link), quedan = suyos.filter((x) => x !== l && x.linkId !== l?.linkId)
      // Sin Link nadie va a avisar de que lo suyo terminó. Las garantías y el contrato no vienen de él.
      await ctx.bd.transaction(async (tx) => {
        const [quitado] = await tx.update(links).set({ sistemaId: null, metodo: null, vinculado: null, registradoDesde: null }).where(and(eq(links.sistemaId, s.id), l && eq(links.linkId, l.linkId))).returning()
        if (quitado) await tx.delete(linkInversores).where(eq(linkInversores.linkId, quitado.linkId))
        if (quitado) await tx.update(linkCortes).set({ hasta: ctx.ahora() }).where(and(eq(linkCortes.linkId, quitado.linkId), isNull(linkCortes.hasta)))
        if (!quedan.length) await tx.update(alertas).set({ hasta: ctx.ahora() })
          .where(and(eq(alertas.sistemaId, s.id), isNull(alertas.hasta), notInArray(alertas.clase, ['garantia'])))
      })
      porRehacer(ctx).add(s.id)
      if (quedan.length) await revisarPlanta(ctx, s.id)
      ctx.vivo.emitir(s.id, { event: 'monitoreo', data: quedan.length ? await monitoreoDe(ctx, s.id) : null })
      await emitirSituacion(ctx, s.id)
      return null
    },
    async monitoreo({ ctx, u, s, consulta }) {
      return fichaMonitoreo(ctx, s.id, u!.rol, consulta.link)
    },
    async ritmoMonitoreo({ s, u, entrada, consulta }) {
      return ordenar(s, u, { accion: 'ritmo', segundos: entrada.segundos }, consulta.link)
    },
    async identificarMonitoreo({ s, u, consulta }) {
      return ordenar(s, u, { accion: 'identificar' }, consulta.link)
    },
    async escanear({ s, consulta }) {
      const l = await linkDe(ctx, s.id, consulta.link)
      const suyos = await lectores(ctx, eq(links.linkId, l.linkId)), x = consulta.idModbus ? suyos.find((y) => y.canal === consulta.idModbus) : suyos[0]
      if (!x) throw new ErrorHttp(404, 'no_existe', 'Ese equipo no lee ningún inversor en esa dirección.')
      // El Link lee un mapa entero a la vez: quien lo pida mientras tanto recibe ese mismo.
      const clave = `${l.linkId}:${x.canal}`
      let pendiente = escaneando.get(clave)
      if (!pendiente) {
        pendiente = explorar(s, l, x.canal, x.canal ? x.link.equipo : l.equipo).finally(() => escaneando.delete(clave))
        escaneando.set(clave, pendiente)
      }
      return pendiente
    },
    async escaneos({ ctx, s }) {
      const filas = await ctx.bd.select({ resultado: escaneos.resultado }).from(escaneos).where(eq(escaneos.sistemaId, s.id))
        .orderBy(desc(sql`${escaneos.resultado}->>'pedido'`)).limit(20)
      return filas.map((f) => f.resultado)
    },
    async escaneo({ ctx, id }) {
      return (await cargarEscaneo(ctx, id)).resultado
    },
    async aplicarEscaneo({ ctx, u, s, id, entrada }) {
      const { resultado } = await cargarEscaneo(ctx, id)
      const elegidos = resultado.deducido.filter((d) => d.aplicable && entrada.campos.includes(d.campo))
      if (elegidos.length !== entrada.campos.length) throw new ErrorHttp(400, 'no_aplicable', 'Algún dato elegido no se puede aplicar.')
      const puesto = await perfilDe(ctx, s.id), hay = inversoresDe(puesto), lee = resultado.inversorId ?? await inversorLeido(ctx, s.id, puesto), inversor = hay.find((i) => i.id === lee)
      // El uso de la batería es del sistema; el modelo y la serie, del inversor que contestó.
      const uso = elegidos.find((d) => d.campo === CAMPO_USO)?.valor, delEquipo = elegidos.some((d) => d.campo !== CAMPO_USO)
      // Es del que contestó: si ya no está, o no se sabe cuál fue, no se le pone a otro.
      if (delEquipo && !inversor && hay.length && (resultado.inversorId || hay.length > 1)) throw new ErrorHttp(409, 'equipo_cambiado', 'No se sabe de qué inversor es ese escaneo, o ya no está. Escanea otra vez.')
      const serie = elegidos.find((d) => d.campo === CAMPO_SERIE)?.valor
      const modelo = elegidos.find((d) => d.campo === CAMPO_MODELO)?.valor
      await ctx.bd.transaction(async (tx) => {
        let destino = inversor?.id
        if (modelo) {
          const c = enCatalogo(modelo)!
          // Cambia el modelo, pero la instalación (serie, fecha) es la misma.
          const { id: nuevoId, ...fila } = filaEquipo(s.id, {
            catalogoId: c.id, cantidad: inversor?.cantidad ?? 1, serie: inversor?.serie ?? null, instalado: inversor?.instalado ?? null,
            // Las garantías anotadas son del aparato que está puesto: corregir el modelo no las borra.
            garantias: inversor?.garantias,
          }, inversor?.orden ?? 99)
          if (destino) await tx.update(equipos).set(fila).where(eq(equipos.id, destino))
          else { await tx.insert(equipos).values({ id: nuevoId, ...fila }); destino = nuevoId }
        }
        if (serie && destino) await tx.update(equipos).set({ serie }).where(eq(equipos.id, destino))
        if (uso) await tx.update(sistemas).set({ usoBateria: (Object.keys(USO_DICHO) as Api.UsoBateria[]).find((k) => USO_DICHO[k] === uso)! }).where(eq(sistemas.id, s.id))
        if (destino && delEquipo) await apuntarHecho({ ...ctx, bd: tx }, s.id, u, [{ que: 'equipo', equipo: destino, datos: { ...(modelo && { es: { catalogoId: enCatalogo(modelo)!.id } }), ...(serie && { serie }) } }])
      })
      await fijarInversorDelLink(ctx, s.id)
      await revisarVencimientos(ctx, s.id)
      await revisarEquipoDetectado(ctx, s.id)
      const [puesta] = await ctx.bd.select().from(sistemas).where(eq(sistemas.id, s.id))
      return detalleSistema(ctx, puesta!, u.rol)
    },
    async emulador({ s }) {
      return emulador(s.plantaEmulada)
    },
    async ajustarEmulador({ s, entrada }) {
      return emulador(s.plantaEmulada, entrada)
    },
  }
}
