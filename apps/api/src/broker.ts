/** Broker MQTT dentro del proceso. Usuario = linkId; cada Link solo toca su rama. */
import type { IncomingMessage } from 'node:http'
import { createServer, type Server } from 'node:net'
import type { Duplex } from 'node:stream'
import { Aedes } from 'aedes'
import { eq } from 'drizzle-orm'
import { TEMA } from '@electsun/contratos'
import { links } from './bd/esquema.ts'
import { comprobar, limitador } from './claves.ts'
import type { Ctx } from './contexto.ts'
import { anotarConexion } from './consultas/conexion.ts'
import { ingerir } from './ingesta.ts'
import { monitoreoDe } from './consultas/vivo.ts'
import { ipDe } from './mqtt-web.ts'

/** Lo que un Link puede publicar. `orden` queda fuera: solo el servidor ordena. */
const PUBLICA = ['estado', 'equipo', 'telemetria', 'evento', 'respuesta']

/** Un fallo de la base se puede reintentar; un dato que nunca va a entrar (código 22 o 23) o un error nuestro, no. */
function reintentable(e: Error & { code?: string; cause?: { code?: string } }): boolean {
  return !(e instanceof TypeError || e instanceof RangeError) && !/^(22|23)/.test(e.cause?.code ?? e.code ?? '')
}

export async function abrirBroker(ctx: Omit<Ctx, 'publicar'> & Partial<Pick<Ctx, 'publicar'>>, puerto: number) {
  const quien = new WeakMap<object, string>()
  const completo = ctx as Ctx
  let cerrando = false
  let cola = Promise.resolve()
  /** Conexiones con un mensaje sin guardar: lo que venga detrás tampoco se confirma, para que no se adelante. */
  const rotas = new WeakSet<object>()
  /** Por internet llega cualquiera: comprobar una clave cuesta, y no se hace sin fin para la misma dirección. */
  const fallidas = limitador(20, 15 * 60_000, completo.ahora)
  const broker = await Aedes.createBroker({
    maximumPacketSize: 256 * 1024,
    authenticate(cliente, usuario, clave, listo) {
      const negar = (returnCode: number) => listo(Object.assign(new Error('no autorizado'), { returnCode }), false)
      const de = cliente.req && ipDe(cliente.req)
      if (de && fallidas.agotado(de)) return negar(3)
      if (!usuario || !clave) return negar(4)
      // El identificador de conexión es el suyo: si no, un Link podría echar a otro.
      if (cliente.id !== usuario) return negar(2)
      // Se anota antes de comprobar: cien a la vez no pueden pasar todos por delante del contador.
      if (de) fallidas.anotar(de)
      completo.bd.select({ claveHash: links.claveHash }).from(links).where(eq(links.linkId, usuario))
        .then(async ([l]) => {
          if (!l || !(await comprobar(clave.toString(), l.claveHash))) return negar(4)
          if (de) fallidas.descontar(de)
          quien.set(cliente, usuario)
          listo(null, true)
        }).catch((e) => {
          // Un fallo de la base no es una clave mala.
          if (de) fallidas.descontar(de)
          console.error(`acceso de ${usuario}:`, e.message)
          negar(3)
        })
    },
    /** Aedes confirma (PUBACK) después de autorizar: guardar aquí es lo que hace que «confirmado» signifique «guardado». */
    authorizePublish(cliente, paquete, listo) {
      const linkId = cliente && quien.get(cliente)
      if (!linkId || !PUBLICA.some((c) => paquete.topic === `${TEMA}/${linkId}/${c}`)) return listo(new Error('tema no permitido'))
      if (cerrando) return listo(new Error('cerrando'))
      // En serie: la base es una sola y así una lectura no se cruza con la siguiente.
      const tarea = cola.then(async () => {
        if (rotas.has(cliente)) throw new Error('uno anterior quedó sin guardar')
        await ingerir(completo, linkId, paquete.topic, paquete.payload.toString())
      })
      cola = tarea.catch((e) => {
        if (reintentable(e)) rotas.add(cliente)
        console.error(`ingesta de ${linkId}:`, e.message, e.cause?.message ?? '')
      })
      // Sin confirmar se corta la conexión, y el Link lo reenvía al volver.
      void tarea.then(() => listo(null), (e) => listo(reintentable(e) ? e : null))
    },
    authorizeSubscribe(cliente, sub, listo) {
      const linkId = quien.get(cliente)
      listo(null, linkId && sub.topic.startsWith(`${TEMA}/${linkId}/`) ? sub : null)
    },
  })

  broker.on('clientDisconnect', (cliente) => {
    const linkId = quien.get(cliente)
    if (!linkId || cerrando) return
    cola = cola.then(async () => {
      const [l] = await completo.bd.update(links).set({ enLinea: false }).where(eq(links.linkId, linkId)).returning()
      if (l) await anotarConexion(completo, l, false)
      if (l?.sistemaId) completo.vivo.emitir(l.sistemaId, { event: 'monitoreo', data: await monitoreoDe(completo, l.sistemaId) })
    }).catch((e) => console.error(`desconexión de ${linkId}:`, e.message))
  })

  const servidor: Server = createServer(broker.handle)
  await new Promise<void>((ok, mal) => servidor.once('error', mal).listen(puerto, '127.0.0.1', ok))
  // Al arrancar nadie está conectado todavía. Después de escuchar: un segundo proceso que no pudo abrir el puerto no toca nada.
  cola = completo.bd.update(links).set({ enLinea: false }).then(() => {})
  await cola

  return {
    puerto: (servidor.address() as { port: number }).port,
    publicar: (tema: string, carga: string) => new Promise<void>((ok, mal) =>
      broker.publish({ cmd: 'publish', topic: tema, payload: carga, qos: 1, retain: false, dup: false }, (e) => (e ? mal(e) : ok()))),
    /** Un Link que llega por otro camino que el puerto de MQTT. */
    atender: (flujo: Duplex, req: IncomingMessage) => broker.handle(flujo, req),
    /** Espera a que se procese lo ya recibido. */
    vaciar: () => cola,
    async cerrar() {
      cerrando = true
      await cola
      await new Promise<void>((ok) => broker.close(() => ok()))
      await new Promise<void>((ok) => servidor.close(() => ok()))
    },
  }
}
