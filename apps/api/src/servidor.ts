import { existsSync } from 'node:fs'
import { join } from 'node:path'
import multipart from '@fastify/multipart'
import estaticos from '@fastify/static'
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import { type Api, type NombreApi, type Ruta, RUTAS } from '@electsun/contratos'
import { abrirBd } from './bd/conexion.ts'
import { comprimir } from './comprimir.ts'
import { abrirBroker } from './broker.ts'
import { cabecerasDeSeguridad, candado, conCandado } from './cabeceras.ts'
import { abrirMqttWeb } from './mqtt-web.ts'
import type { Config } from './config.ts'
import { autor, type Ctx, entrada, ErrorHttp } from './contexto.ts'
import { apagada, cargarFunciones, contestaApagada, recorta, sinCambios, VACIAS } from './funciones.ts'
import { consolidar } from './consultas/historia.ts'
import { sinLaCasa } from './consultas/visitas.ts'
import { puedeVer } from './consultas/sistemas.ts'
import { diaLocal, ZONA } from './dominio/tiempo.ts'
import { type Archivo, EXPORTAR, type Lugar } from './exportar.ts'
import { MAX_BYTES } from './fotos.ts'
import { despachador } from './avisos/enviar.ts'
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
import { documentosRutas } from './rutas/documentos.ts'
import { monitoreoRutas } from './rutas/monitoreo.ts'
import { serviciosRutas } from './rutas/servicios.ts'
import { sistemasRutas } from './rutas/sistemas.ts'
import { visitasRutas } from './rutas/visitas.ts'
import { vistasRutas } from './rutas/vistas.ts'
import { relojesRutas } from './rutas/relojes.ts'
import { esDeReloj } from './consultas/relojes.ts'
import { funcionesRutas } from './rutas/funciones.ts'
import type { Manejadores, Peticion } from './rutas/tipos.ts'
import { crearVivo } from './vivo.ts'
import { pedidoDe, soloDeAqui } from './mirar.ts'
import { mapaRutas } from './mapa.ts'
import { corsDeLaApp, enlacesRutas, movilRutas, PERMISO_PREVIO } from './movil.ts'
import { CON_LA_VISITA, COOKIE, detrasDe, pide, tokenDe } from './acceso.ts'
import { archivosRutas } from './archivos.ts'
import { altaRutas } from './alta-link.ts'
import { vivoRutas } from './en-vivo.ts'
import { tareas } from './tareas.ts'

/** Lo que lleva una sesión o un enlace para entrar no se comprime: su tamaño no debe decir nada de lo que hay dentro. */
const DE_SESION = /^\/(sesion|acceso|reloj)\b|\/acceso$/

export async function crearServidor(config: Config, o: { ahora?: () => Date; bdEnMemoria?: boolean; registro?: boolean; tareas?: boolean; mensajero?: Mensajero } = {}) {
  const base = await abrirBd(config.databaseUrl ? { url: config.databaseUrl } : { carpeta: o.bdEnMemoria ? undefined : join(config.datos, 'bd') })
  const ahora = o.ahora ?? (() => new Date())
  const parcial = { bd: base.bd, config, vivo: crearVivo(), ahora, arranque: ahora(), esperas: new Map(), funciones: sinCambios({ config }) }
  const broker = await abrirBroker(parcial, config.mqttPuerto)
  const ctx: Ctx = Object.assign(parcial, { publicar: broker.publicar })
  await cargarFunciones(ctx)
  const mensajero = o.mensajero ?? (config.fcmCuenta ? await fcm(config.fcmCuenta, ahora) : null)
  ctx.despierta = !!mensajero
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
    // Con la sesión de un reloj, igual: también antes del cuerpo, en la tabla y fuera de ella. Lo suyo es cerrar su sesión.
    if (req.method !== 'GET' && req.method !== 'HEAD' && esDeReloj(tokenDe(req)) && !(req.method === 'DELETE' && req.routeOptions.url === '/api/sesion')) {
      throw new ErrorHttp(403, 'solo_lectura', 'Desde el reloj solo se mira.')
    }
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

  const galleta = (token: string | null, segura: boolean) => `${COOKIE}=${token ?? ''}; Path=/; HttpOnly; SameSite=Lax;${segura ? ' Secure;' : ''} Max-Age=${token ? DIAS_SESION * 86_400 : 0}`

  const manejadores: Manejadores<NombreApi> = { ...cuenta(ctx), ...sistemasRutas, ...visitasRutas, ...serviciosRutas, ...clientesRutas, ...monitoreoRutas(ctx), ...analisisRutas, ...listasRutas, ...fichaRutas, ...agendaRutas, ...documentosRutas, ...instalacionRutas, ...personalRutas, ...problemasRutas, ...avisosRutas, ...vistasRutas, ...funcionesRutas, ...relojesRutas(ctx) }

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
        const id = (req.params as { id?: string }).id, { s, c } = await detrasDe(ctx, u, nombre, r.ruta, id)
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

  vivoRutas(app, ctx)
  archivosRutas(app, ctx)
  altaRutas(app, ctx)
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

  const T = tareas(ctx, despachar)
  if (o.tareas ?? true) await T.empezar()

  return {
    app, ctx, broker, vigilar: T.vigilar, despachar,
    async cerrar() {
      await T.parar()
      await app.close()
      await broker.cerrar()
      await T.acabar()
      await despachar.terminar()
      await consolidar(ctx)
      await base.cerrar()
    },
  }
}
