import { createReadStream, existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import multipart from '@fastify/multipart'
import estaticos from '@fastify/static'
import { and, eq, sql } from 'drizzle-orm'
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import { z, ZodError } from 'zod'
import { LinkId, RUTAS, type Api, type NombreApi, type Ruta } from '@electsun/contratos'
import { abrirBd } from './bd/conexion.ts'
import { cambiosInstalacion, cotizaciones, documentos, equipos, escaneos, facturas, fotos, hallazgos, links, problemas, sesiones, sistemas, solicitudes, usuarios, visitas } from './bd/esquema.ts'
import { comprimir } from './comprimir.ts'
import { abrirCallado, abrirSinComunicacion, leToca, MINUTOS_SIN_COMUNICACION } from './alertas.ts'
import { abrirBroker } from './broker.ts'
import { cabecerasDeSeguridad, candado, conCandado } from './cabeceras.ts'
import { abrirMqttWeb } from './mqtt-web.ts'
import { cifrar, comprobar, huella, iguales, limitador } from './claves.ts'
import type { Config } from './config.ts'
import { autor, ErrorHttp, noExiste, type Ctx } from './contexto.ts'
import { apagada, cargarFunciones, contestaApagada, recorta, sinCambios, VACIAS } from './funciones.ts'
import { cargarCuotas } from './consultas/cuotas.ts'
import { revisarVencimientos } from './consultas/equipos.ts'
import { lectores } from './consultas/enlaces.ts'
import { consolidar, purgar, rehacerRepartos } from './consultas/historia.ts'
import { anotarPronosticos } from './consultas/pronostico.ts'
import { anotarConexion } from './consultas/conexion.ts'
import { estuvo } from './consultas/instalacion.ts'
import { dondeLee, puedeMandar, soloEscribe } from './consultas/quien-va.ts'
import { veFoto } from './consultas/para-cliente.ts'
import { sinLaCasa } from './consultas/visitas.ts'
import { compararATiempo } from './consultas/iguales.ts'
import { rehacerSaludes } from './consultas/salud.ts'
import { traerSol } from './clima/nasa.ts'
import { puedeVer, puedeVerCliente, type Quien, type Sistema } from './consultas/sistemas.ts'
import { duermeAhora, situacionDe } from './consultas/situacion.ts'
import { lecturaDe, lecturaPara } from './consultas/vivo.ts'
import { diaLocal, ZONA } from './dominio/tiempo.ts'
import { EXPORTAR, type Archivo, type Lugar } from './exportar.ts'
import { MAX_BYTES } from './fotos.ts'
import { alimentarFlota } from './datos/flota-demo.ts'
import { despachador, purgarAvisos } from './avisos/enviar.ts'
import { fcm, type Mensajero } from './avisos/mensajero.ts'
import { agendaRutas } from './rutas/agenda.ts'
import { avisosRutas } from './rutas/avisos.ts'
import { analisisRutas } from './rutas/analisis.ts'
import { clientesRutas } from './rutas/clientes.ts'
import { cuenta, DIAS_SESION } from './rutas/cuenta.ts'
import { instalacionRutas } from './rutas/instalacion.ts'
import { personalRutas } from './rutas/personal.ts'
import { problemasRutas } from './rutas/problemas.ts'
import { listasRutas } from './rutas/listas.ts'
import { fichaRutas } from './rutas/ficha.ts'
import { documentosRutas, loVe } from './rutas/documentos.ts'
import { huellaCodigo, monitoreoRutas } from './rutas/monitoreo.ts'
import { serviciosRutas } from './rutas/servicios.ts'
import { sistemasRutas } from './rutas/sistemas.ts'
import { visitaDelCambio, visitasRutas } from './rutas/visitas.ts'
import { vistasRutas } from './rutas/vistas.ts'
import { funcionesRutas } from './rutas/funciones.ts'
import type { Manejadores, Peticion } from './rutas/tipos.ts'
import { crearVivo } from './vivo.ts'
import { mirandoComo, pedidoDe, soloDeAqui } from './mirar.ts'
import { mapaRutas } from './mapa.ts'
import { corsDeLaApp, enlacesRutas, movilRutas, PERMISO_PREVIO } from './movil.ts'

const COOKIE = 'sesion'
/** Lo que lleva una sesión o un enlace para entrar no se comprime: su tamaño no debe decir nada de lo que hay dentro. */
const DE_SESION = /^\/(sesion|acceso)\b|\/acceso$/
/** Cada cuánto se rehace la salud de todos. Un aviso nuevo adelanta la de su sistema. */
const MINUTOS_SALUD = 10

function tokenDe(req: FastifyRequest): string | null {
  const cabecera = req.headers.authorization
  if (cabecera?.startsWith('Bearer ')) return cabecera.slice(7)
  return req.headers.cookie?.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || null
}

async function quien(ctx: Ctx, token: string | null): Promise<Quien> {
  if (token) {
    const [f] = await ctx.bd.select().from(sesiones).innerJoin(usuarios, eq(sesiones.usuarioId, usuarios.id)).where(eq(sesiones.tokenHash, huella(token)))
    // Sin acceso no vale ni la sesión que se abriera mientras se le quitaba.
    if (f && f.sesiones.vence > ctx.ahora() && !f.usuarios.sinAcceso) {
      // Una sesión dura un mes: la última vez que la usó, no cuándo la abrió. Una escritura por hora como mucho.
      const vista = f.usuarios.ultimaEntrada, ahora = ctx.ahora()
      if (!vista || ahora.getTime() - vista.getTime() >= 3_600_000) await ctx.bd.update(usuarios).set({ ultimaEntrada: ahora }).where(eq(usuarios.id, f.usuarios.id))
      return f.usuarios
    }
  }
  throw new ErrorHttp(401, 'sin_sesion', 'Inicia sesión.')
}

/** Quién pide: el de la sesión o, si pide mirar como otro, alguien con ese papel y ese único sistema. */
async function pide(ctx: Ctx, req: FastifyRequest, token: string | null): Promise<Quien> {
  const u = await quien(ctx, token), pedido = pedidoDe(req.headers, req.query)
  return pedido === undefined ? u : mirandoComo(ctx, u, pedido)
}

/** De qué visita es, si es de una. Lo que se quitó sigue siendo de la suya: quitarlo dos veces no es un error. */
async function visitaDeId(ctx: Ctx, ruta: string, id: string): Promise<string | undefined> {
  const de = ruta.split('/')[1]!
  if (de === 'visitas') return id
  if (de !== 'hallazgos' && de !== 'fotos' && de !== 'cambios') return undefined
  const tabla = de === 'fotos' ? fotos : hallazgos
  const suya = de === 'cambios' ? (await visitaDelCambio(ctx, id))?.id : (await ctx.bd.select({ v: tabla.visitaId }).from(tabla).where(eq(tabla.id, id)))[0]?.v
  return suya ?? (await ctx.bd.select({ v: visitas.id }).from(visitas).where(sql`${visitas.quitados} ? ${id}`).limit(1))[0]?.v
}

/** A qué sistema pertenece el `:id` de una ruta, según su primer tramo. */
async function sistemaDeId(ctx: Ctx, ruta: string, id: string): Promise<string | undefined> {
  if (ruta.startsWith('/sistemas/')) return id
  const visita = await visitaDeId(ctx, ruta, id)
  if (visita) return (await ctx.bd.select({ s: visitas.sistemaId }).from(visitas).where(eq(visitas.id, visita)))[0]?.s
  // La de una pieza no cuelga de una visita. La que se quitó sigue siendo de su casa.
  if (ruta.startsWith('/fotos/')) return (await ctx.bd.select({ s: fotos.sistemaId }).from(fotos).where(eq(fotos.id, id)))[0]?.s ?? (await ctx.bd.select({ s: cambiosInstalacion.sistemaId }).from(cambiosInstalacion).where(and(eq(cambiosInstalacion.id, id), sql`${cambiosInstalacion.cambio} ->> 'que' = 'foto_quitada'`)))[0]?.s
  const tabla = { documentos, cotizaciones, escaneos, equipos, facturas, solicitudes }[ruta.split('/')[1]!]
  if (!tabla) return undefined
  const [f] = await ctx.bd.select({ s: tabla.sistemaId }).from(tabla).where(eq(tabla.id, id))
  return f?.s ?? undefined
}

/** De qué cliente es, si no cuelga de un sistema: él mismo, o lo cotizado a quien aún no tiene. */
async function clienteDeId(ctx: Ctx, ruta: string, id: string): Promise<string | undefined> {
  if (ruta.startsWith('/clientes/')) return id
  if (!ruta.startsWith('/cotizaciones/')) return undefined
  return (await ctx.bd.select({ c: cotizaciones.clienteId }).from(cotizaciones).where(eq(cotizaciones.id, id)))[0]?.c ?? undefined
}
/** Las que atienden una cotización sin sistema. */
const SIN_SISTEMA: readonly NombreApi[] = ['anotarRespuesta', 'deshacerRespuesta', 'asignarCotizacion', 'enviarCotizacion', 'deshacerEnvio', 'cotizacionVista', 'editarCotizacion', 'borrarCotizacion']

/** Quien soltó una visita puede dejar de ver el sistema. Si el teléfono no supo que llegó y lo repite, se le contesta igual. */
const laTuvo = async (ctx: Ctx, u: Quien, visita: string) =>
  (await ctx.bd.select({ id: visitas.id }).from(visitas).where(and(eq(visitas.id, visita), sql`${visitas.tuvieron} ? ${u.id}`))).length > 0

/** Lo que anota quien va a una visita. Si la llevó, entra aunque la oficina la cancelara o se la pasara a otro sin que él tuviera señal. */
const DE_LA_VISITA: readonly NombreApi[] = [
  'empezarVisita', 'releerVisita', 'prepararVisita', 'responder', 'guardarCampo', 'subirFoto', 'borrarFoto', 'anotarHallazgo', 'editarHallazgo', 'quitarHallazgo',
  'agregarCambio', 'quitarCambio', 'guardarCambios', 'enviarVisita',
]
/** Lo que manda en una que ya no es suya, y lo que lee de ella: solo lo que él puso. */
const LA_SUYA: readonly NombreApi[] = ['visita', 'campoVisita']
/** Las que contestan con la visita entera. */
const CON_LA_VISITA: readonly NombreApi[] = ['visita', 'empezarVisita', 'releerVisita', 'prepararVisita', 'responder', 'agregarCambio', 'quitarCambio', 'guardarCambios', 'enviarVisita']
/** Lo que se anota en una casa sin ser de la visita: quien estuvo esta semana entra con lo de aquel día. */
const DE_LA_CASA: readonly NombreApi[] = ['cambiarInstalacion', 'subirFotoPieza', 'anotarLectura']
async function porHaberla(ctx: Ctx, u: Quien, nombre: NombreApi, ruta: string, id: string): Promise<Sistema | undefined> {
  if (DE_LA_CASA.includes(nombre)) return (await estuvo(ctx, u, id)) ? (await ctx.bd.select().from(sistemas).where(eq(sistemas.id, id)))[0] : undefined
  if (u.rol !== 'tecnico' || !(DE_LA_VISITA.includes(nombre) || LA_SUYA.includes(nombre))) return undefined
  const visita = await visitaDeId(ctx, ruta, id), [v] = visita ? await ctx.bd.select().from(visitas).where(eq(visitas.id, visita)) : []
  if (!v || !(LA_SUYA.includes(nombre) ? soloEscribe(await dondeLee(ctx, v.id, u), u.id) : await puedeMandar(ctx, v, u))) return undefined
  return (await ctx.bd.select().from(sistemas).where(eq(sistemas.id, v.sistemaId)))[0]
}

const exigirAcceso = async (ctx: Ctx, u: Quien, sistemaId: string | undefined): Promise<Sistema> => {
  const s = sistemaId && z.uuid().safeParse(sistemaId).success ? await puedeVer(ctx, u, sistemaId) : null
  // Lo ajeno se contesta igual que lo que no existe.
  if (!s) throw noExiste()
  return s
}

export async function crearServidor(config: Config, o: { ahora?: () => Date; bdEnMemoria?: boolean; registro?: boolean; tareas?: boolean; mensajero?: Mensajero } = {}) {
  const base = await abrirBd(config.databaseUrl ? { url: config.databaseUrl } : { carpeta: o.bdEnMemoria ? undefined : join(config.datos, 'bd') })
  const ahora = o.ahora ?? (() => new Date())
  const parcial = { bd: base.bd, config, vivo: crearVivo(), ahora, arranque: ahora(), esperas: new Map(), funciones: sinCambios({ config }) }
  const broker = await abrirBroker(parcial, config.mqttPuerto)
  const ctx: Ctx = Object.assign(parcial, { publicar: broker.publicar })
  await cargarFunciones(ctx)
  const mensajero = o.mensajero ?? (config.fcmCuenta ? await fcm(config.fcmCuenta, ahora) : null)
  const despachar = despachador(ctx, mensajero)

  // Detrás de un proxy en la misma máquina, la dirección de cada quien es la que él anota. De nadie más se cree.
  const app = Fastify({ logger: o.registro ? { level: 'warn' } : false, bodyLimit: 1024 * 1024, forceCloseConnections: true, trustProxy: 'loopback' })
  const mqttWeb = abrirMqttWeb(app.server, broker.atender)
  app.addHook('preClose', async () => mqttWeb.cerrar())
  const web = config.webDir && existsSync(join(config.webDir, 'index.html')) ? config.webDir : null
  const seguras = cabecerasDeSeguridad(web)
  const puerta = candado(config.urlApp)
  app.addHook('onRequest', async (req, res) => {
    const { salta, obliga } = puerta(req)
    res.headers(seguras())
    if (obliga) res.header('strict-transport-security', 'max-age=31536000')
    if (salta) return res.redirect(salta, 308)
    // La app de Android pide desde su propio origen: solo a ese se le deja leer la respuesta. El permiso previo va sin sesión.
    if (req.url.startsWith('/api/')) {
      const app_ = corsDeLaApp(req.headers)
      res.headers(app_)
      if (req.method === 'OPTIONS' && app_['access-control-allow-origin'] && req.headers['access-control-request-method']) return res.code(204).headers(PERMISO_PREVIO).send()
    }
    // Mirando como otro solo se lee. Antes de leer el cuerpo y de saber qué ruta es: ninguna se libra.
    if (req.method !== 'GET' && req.method !== 'HEAD' && pedidoDe(req.headers, req.query) !== undefined) throw new ErrorHttp(409, 'solo_mirar', 'Solo estás mirando.')
  })
  // Lo que cada respuesta añada a `vary` no puede pisar lo del origen.
  app.addHook('onSend', async (_req, res, cuerpo) => {
    const v = res.getHeader('vary')
    if (res.getHeader('access-control-allow-origin') && !String(v ?? '').includes('Origin')) res.header('vary', v ? `Origin, ${String(v)}` : 'Origin')
    return cuerpo
  })
  await app.register(multipart, { limits: { fileSize: MAX_BYTES, files: 1, fields: 8 } })
  // Un DELETE o un POST sin cuerpo no es un error.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, cuerpo, listo) => {
    try { listo(null, cuerpo ? JSON.parse(cuerpo as string) : undefined) } catch { listo(new ErrorHttp(400, 'json_invalido', 'El cuerpo no es JSON.'), undefined) }
  })

  app.setErrorHandler((e: Error & { statusCode?: number; code?: string }, req, res) => {
    if (e instanceof ErrorHttp) return res.code(e.estado).send({ codigo: e.codigo, mensaje: e.message, ...(e.faltan ? { faltan: e.faltan } : {}), ...e.mas })
    if (e.code === 'FST_REQ_FILE_TOO_LARGE') return res.code(413).send({ codigo: 'foto_grande', mensaje: 'El archivo pasa de 15 MB.' })
    if (e.statusCode && e.statusCode < 500) return res.code(e.statusCode).send({ codigo: 'peticion_invalida', mensaje: 'Petición inválida.' })
    console.error(`${req.method} ${req.url}:`, e)
    return res.code(500).send({ codigo: 'error', mensaje: 'Algo falló en el servidor.' })
  })

  const entrada = <T>(esquema: z.ZodType<T> | undefined, dato: unknown): T => {
    if (!esquema) return undefined as T
    try { return esquema.parse(dato) } catch (e) {
      if (!(e instanceof ZodError)) throw e
      throw new ErrorHttp(400, 'datos_invalidos', e.issues.map((i) => `${i.path.join('.') || 'cuerpo'}: ${i.message}`).join('; ').slice(0, 500))
    }
  }
  const galleta = (token: string | null, segura: boolean) => `${COOKIE}=${token ?? ''}; Path=/; HttpOnly; SameSite=Lax;${segura ? ' Secure;' : ''} Max-Age=${token ? DIAS_SESION * 86_400 : 0}`

  const manejadores: Manejadores<NombreApi> = { ...cuenta(ctx), ...sistemasRutas, ...visitasRutas, ...serviciosRutas, ...clientesRutas, ...monitoreoRutas(ctx), ...analisisRutas, ...listasRutas, ...fichaRutas, ...agendaRutas, ...documentosRutas, ...instalacionRutas, ...personalRutas, ...problemasRutas, ...avisosRutas, ...vistasRutas, ...funcionesRutas }

  for (const [nombre, r] of Object.entries(RUTAS) as [NombreApi, Ruta][]) {
    const manejar = manejadores[nombre] as (p: Peticion<NombreApi>) => Promise<unknown>
    app.route({
      method: r.metodo,
      url: `/api${r.ruta}`,
      async handler(req: FastifyRequest, res: FastifyReply) {
        const token = tokenDe(req)
        const u = r.roles === 'publica' ? undefined : await pide(ctx, req, token)
        // Lo público no pide sesión, pero un «ver como» que no cuadra tampoco pasa por ahí.
        if (r.roles === 'publica' && pedidoDe(req.headers, req.query) !== undefined) await pide(ctx, req, token)
        if (u && r.roles !== 'publica' && !r.roles.includes(u.rol)) throw new ErrorHttp(403, 'sin_permiso', 'Tu cuenta no puede hacer esto.')
        const id = (req.params as { id?: string }).id
        const valido = id !== undefined && z.uuid().safeParse(id).success ? id : undefined
        const deCliente = valido && await clienteDeId(ctx, r.ruta, valido)
        const c = deCliente ? await puedeVerCliente(ctx, u!, deCliente) : null
        if (deCliente && !c) throw noExiste()
        if (c && r.ruta.startsWith('/cotizaciones/') && !SIN_SISTEMA.includes(nombre)) throw new ErrorHttp(409, 'sin_sistema', 'Esta cotización todavía no es de un sistema.')
        const s = id !== undefined && !c && !(nombre === 'soltarVisita' && valido && await laTuvo(ctx, u!, valido)) ? (valido && await porHaberla(ctx, u!, nombre, r.ruta, valido)) || await exigirAcceso(ctx, u!, valido && await sistemaDeId(ctx, r.ruta, valido)) : undefined
        const consulta = entrada(r.consulta, req.query) as { formato?: 'json' | 'csv' } | undefined
        // Escribir en una función apagada no vale; leer la que solo es suya contesta vacío.
        const fuera = contestaApagada(ctx, nombre)
        if (fuera && r.metodo !== 'GET') throw apagada()
        const dicho = fuera && VACIAS[nombre] ? VACIAS[nombre]!(consulta as never) : await autor.run(u?.id ?? '', async () => manejar({
          ctx, u: u!, s: s!, c: c!, id: id!, req, token: token!,
          consulta: consulta as never,
          entrada: entrada(r.entrada, req.body) as never,
          ponerCookie: (t) => void res.header('set-cookie', galleta(t, conCandado(req))),
        }))
        // Lo suyo se guarda, y de una casa que ya no atiende no se le enseña nada.
        const salida = u?.rol === 'tecnico' && s && CON_LA_VISITA.includes(nombre) && !(await puedeVer(ctx, u, s.id)) ? sinLaCasa(dicho as Api.Visita) : dicho
        // La salida pasa por el contrato: un campo de más es un error, no una fuga.
        const validada = r.salida.parse(recorta(ctx, u?.solo ? soloDeAqui(salida) : salida))
        res.header('cache-control', 'no-store')
        if (consulta?.formato !== 'csv') {
          const texto = JSON.stringify(validada)
          if (DE_SESION.test(r.ruta)) return res.type('application/json').send(texto)
          const { cuerpo, con } = await comprimir(texto, req.headers['accept-encoding'])
          res.header('vary', 'accept-encoding')
          if (con) res.header('content-encoding', con)
          return res.type('application/json; charset=utf-8').send(cuerpo)
        }
        const zona = s?.zonaHoraria ?? ZONA
        const exportar = EXPORTAR[nombre] as (x: unknown, lugar: Lugar, q: unknown) => Archivo
        const a = exportar(validada, { zona, hoy: diaLocal(ctx.ahora(), zona), apagadas: ctx.funciones.apagadas }, consulta)
        return res.type('text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${a.nombre}"`).send(a.texto)
      },
    })
  }

  app.get('/api/sistemas/:id/vivo', async (req, res) => {
    const token = tokenDe(req)
    let u = await pide(ctx, req, token)
    const s = await exigirAcceso(ctx, u, (req.params as { id: string }).id)
    res.hijack()
    // Escrito a mano: lo que se puso antes en la respuesta no sale por aquí, así que el origen de la app va otra vez.
    res.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', ...corsDeLaApp(req.headers) })
    const enviar = (event: string, data: unknown) => res.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    let dicha = '', apagadas = [...ctx.funciones.apagadas].join()
    const situar = (x: Api.Situacion) => {
      const nueva = JSON.stringify(x)
      if (nueva !== dicha) enviar('situacion', x)
      dicha = nueva
    }
    /** La sesión y el permiso se comprueban mientras dure; de paso, lo que cambia solo con la hora. */
    const revisar = async () => {
      try {
        u = await pide(ctx, req, token)
        // Al apagar o encender una función se dice al momento: la app la quita o la vuelve a poner.
        const ahora_ = [...ctx.funciones.apagadas].join()
        if (ahora_ !== apagadas) enviar('funciones', { apagadas: [...ctx.funciones.apagadas] })
        apagadas = ahora_
        situar(await situacionDe(ctx, await exigirAcceso(ctx, u, s.id)))
      } catch (e) {
        // Con la base caída no se corta: se vuelve a mirar en el siguiente latido.
        if (e instanceof ErrorHttp) res.raw.end()
        else avisar(e as Error)
      }
    }
    const dejar = ctx.vivo.escuchar(s.id, (a) => {
      if (res.raw.writableEnded) return
      if (a.event === 'lectura') enviar(a.event, lecturaPara(a.data, u.rol))
      else if (a.event === 'alerta') { if (leToca(a.data, u.rol, ctx.funciones.apagadas)) enviar(a.event, a.para(u.rol)) }
      else if (a.event === 'situacion') situar(a.data)
      else enviar(a.event, a.data)
    }, revisar)
    const latido = setInterval(() => { res.raw.write(': vivo\n\n'); void revisar() }, 15_000)
    res.raw.on('close', () => { clearInterval(latido); dejar() })
    res.raw.write('retry: 3000\n\n')
    const lectura = await lecturaDe(ctx, s.id)
    if (lectura) enviar('lectura', lecturaPara(lectura, u.rol))
    situar(await situacionDe(ctx, s))
  })

  /** Está anotado pero falta en el disco (una copia sin su carpeta, por ejemplo): no existe, y queda dicho para quien lo mantiene. */
  const elArchivo = async (carpeta: string, nombre: string) => {
    const ruta = join(config.datos, carpeta, nombre)
    if (!(await stat(ruta).catch(() => null))?.isFile()) { console.error(`falta el archivo ${carpeta}/${nombre}`); throw noExiste() }
    return ruta
  }
  app.get('/api/fotos/:id', async (req, res) => {
    const u = await pide(ctx, req, tokenDe(req))
    const id = (req.params as { id: string }).id
    const [f] = z.uuid().safeParse(id).success
      ? await ctx.bd.select().from(fotos).leftJoin(visitas, eq(fotos.visitaId, visitas.id)).where(eq(fotos.id, id))
      : []
    // El cliente no ve las de una visita sin publicar, ni las de una placa (enseñan la serie), ni las que su informe no lleva.
    if (!f || (u.rol === 'cliente' && (f.visitas ? f.visitas.estado !== 'cerrada' : f.fotos.que === 'placa'))) throw noExiste()
    if (u.rol === 'cliente' && f.visitas && !veFoto(f.visitas.plantilla.id, f.fotos, await ctx.bd.select().from(hallazgos).where(eq(hallazgos.visitaId, f.visitas.id)))) throw noExiste()
    if (!(f.visitas && u.rol === 'tecnico' && soloEscribe(f.visitas, u.id))) await exigirAcceso(ctx, u, f.visitas?.sistemaId ?? f.fotos.sistemaId!)
    const archivo = await elArchivo('fotos', f.fotos.archivo)
    return res.type('image/jpeg').header('cache-control', 'private, max-age=3600').header('x-content-type-options', 'nosniff')
      .send(createReadStream(archivo))
  })

  app.get('/api/problemas/:id/foto', async (req, res) => {
    const u = await pide(ctx, req, tokenDe(req))
    const id = (req.params as { id: string }).id
    const [p] = u.rol === 'administrador' && z.uuid().safeParse(id).success ? await ctx.bd.select({ archivo: problemas.archivo }).from(problemas).where(eq(problemas.id, id)) : []
    if (!p?.archivo) throw noExiste()
    const archivo = await elArchivo('problemas', p.archivo)
    return res.type('image/jpeg').header('cache-control', 'private, max-age=3600').header('x-content-type-options', 'nosniff').send(createReadStream(archivo))
  })

  app.get('/api/documentos/:id', async (req, res) => {
    const u = await pide(ctx, req, tokenDe(req))
    const id = (req.params as { id: string }).id
    const [d] = z.uuid().safeParse(id).success ? await ctx.bd.select().from(documentos).where(eq(documentos.id, id)) : []
    if (!d || !loVe(u, d)) throw noExiste()
    await exigirAcceso(ctx, u, d.sistemaId)
    const archivo = await elArchivo('documentos', d.archivo)
    const extension = d.formato === 'pdf' ? 'pdf' : 'jpg', nombre = `${d.nombre.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim().replace(/\.(pdf|jpe?g|png|webp)$/i, '').trim() || 'documento'}.${extension}`
    const modo = (req.query as { ver?: string }).ver === '1' ? 'inline' : 'attachment'
    // Sin guardarlo en el camino: quitarle el permiso a alguien vale desde ya.
    return res.type(d.formato === 'pdf' ? 'application/pdf' : 'image/jpeg').header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff')
      .header('content-length', d.bytes)
      .header('content-disposition', `${modo}; filename="documento.${extension}"; filename*=UTF-8''${encodeURIComponent(nombre).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`)
      .send(createReadStream(archivo))
  })

  // Registro de un Link nuevo: quien conoce CLAVE_ALTA puede dar de alta equipos.
  const Alta = z.strictObject({ linkId: LinkId, clave: z.string().min(8).max(200), codigo: z.string().regex(/^[0-9]{6}$/), claveAlta: z.string().optional() })
  const altasFallidas = limitador(10, 15 * 60_000, ctx.ahora)
  app.post('/api/links/alta', async (req) => {
    if (altasFallidas.agotado(req.ip)) throw new ErrorHttp(429, 'demasiados_intentos', 'Demasiados intentos.')
    const datos = entrada(Alta, req.body)
    const presentada = datos.claveAlta ?? (req.headers['x-clave-alta'] as string | undefined) ?? tokenDe(req)
    const negar = () => {
      altasFallidas.anotar(req.ip)
      return new ErrorHttp(403, 'alta_no_permitida', 'Alta no permitida.')
    }
    if (!config.claveAlta || !presentada || !iguales(presentada, config.claveAlta)) throw negar()
    // Un Link ya registrado no cambia de manos con la clave de alta: hace falta la suya, o un administrador.
    const [previo] = await ctx.bd.select({ claveHash: links.claveHash }).from(links).where(eq(links.linkId, datos.linkId))
    if (previo && !(await comprobar(datos.clave, previo.claveHash))) {
      const admin = await quien(ctx, tokenDe(req)).then((u) => u.rol === 'administrador', () => false)
      if (!admin) throw negar()
    }
    const fila = { claveHash: await cifrar(datos.clave), codigoHash: huellaCodigo(datos.linkId, datos.codigo) }
    await ctx.bd.insert(links).values({ linkId: datos.linkId, ...fila }).onConflictDoUpdate({ target: links.linkId, set: fila })
    return { linkId: datos.linkId }
  })

  movilRutas(app, config.movilDir)
  enlacesRutas(app, config.movilHuellas)
  mapaRutas(app, config.mapaDir)
  if (web) await app.register(estaticos, {
    root: web, extensions: ['html'], preCompressed: true,
    // Lo que lleva su huella en el nombre no cambia nunca. El resto se pregunta siempre: así llega la versión nueva.
    setHeaders: (res, ruta) => { if (/\/assets\//.test(ruta)) void res.header('cache-control', 'public, max-age=31536000, immutable') },
  })
  app.setNotFoundHandler((req, res) => {
    const ruta = req.url.split('?')[0]!
    // Las rutas de la app caen en index.html; un archivo o una ruta de la API que no existen son 404.
    if (web && req.method === 'GET' && !ruta.startsWith('/api') && !ruta.startsWith('/movil') && !ruta.startsWith('/mapa/') && !/\.\w+$/.test(ruta)) return res.sendFile('index.html')
    return res.code(404).send({ codigo: 'no_existe', mensaje: 'No existe.' })
  })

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
  const avisar = (e: Error) => console.error('tarea periódica:', e.message)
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
  if (o.tareas ?? true) {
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
    app, ctx, broker, vigilar, despachar,
    async cerrar() {
      relojes.forEach(clearInterval)
      corte.abort()
      await sol
      await app.close()
      await broker.cerrar()
      await ronda
      await despachar.terminar()
      await consolidar(ctx)
      await base.cerrar()
    },
  }
}
