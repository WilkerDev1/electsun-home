/** Broker MQTT dentro del proceso. Usuario = linkId; cada Link solo toca su rama. */
import { createServer, type Server } from 'node:net'
import { Aedes } from 'aedes'
import { eq } from 'drizzle-orm'
import { TEMA } from '@electsun/contratos'
import { links } from './bd/esquema.ts'
import { comprobar } from './claves.ts'
import type { Ctx } from './contexto.ts'
import { ingerir } from './ingesta.ts'
import { monitoreoDe } from './consultas/vivo.ts'

/** Lo que un Link puede publicar. `orden` queda fuera: solo el servidor ordena. */
const PUBLICA = ['estado', 'equipo', 'telemetria', 'evento', 'respuesta']

export async function abrirBroker(ctx: Omit<Ctx, 'publicar'> & Partial<Pick<Ctx, 'publicar'>>, puerto: number) {
  const quien = new WeakMap<object, string>()
  const completo = ctx as Ctx
  let cerrando = false
  let cola = Promise.resolve()
  const broker = await Aedes.createBroker({
    maximumPacketSize: 256 * 1024,
    authenticate(cliente, usuario, clave, listo) {
      const negar = () => listo(Object.assign(new Error('no autorizado'), { returnCode: 4 }), false)
      if (!usuario || !clave) return negar()
      completo.bd.select({ claveHash: links.claveHash }).from(links).where(eq(links.linkId, usuario))
        .then(async ([l]) => {
          if (!l || !(await comprobar(clave.toString(), l.claveHash))) return negar()
          quien.set(cliente, usuario)
          listo(null, true)
        }).catch(negar)
    },
    authorizePublish(cliente, paquete, listo) {
      const linkId = cliente && quien.get(cliente)
      const ok = linkId && PUBLICA.some((c) => paquete.topic === `${TEMA}/${linkId}/${c}`)
      listo(ok ? null : new Error('tema no permitido'))
    },
    authorizeSubscribe(cliente, sub, listo) {
      const linkId = quien.get(cliente)
      listo(null, linkId && sub.topic.startsWith(`${TEMA}/${linkId}/`) ? sub : null)
    },
    published(paquete, cliente, listo) {
      const linkId = cliente && quien.get(cliente)
      if (!linkId) return listo()
      // En serie: la base es una sola y así una lectura no se cruza con la siguiente.
      cola = cola.then(() => ingerir(completo, linkId, paquete.topic, paquete.payload.toString()))
        .catch((e) => console.error(`ingesta de ${linkId}:`, e.message))
      void cola.then(() => listo())
    },
  })

  broker.on('clientDisconnect', (cliente) => {
    const linkId = quien.get(cliente)
    if (!linkId || cerrando) return
    cola = cola.then(async () => {
      const [l] = await completo.bd.update(links).set({ enLinea: false }).where(eq(links.linkId, linkId)).returning()
      if (l?.sistemaId) completo.vivo.emitir(l.sistemaId, { event: 'monitoreo', data: await monitoreoDe(completo, l.sistemaId) })
    }).catch((e) => console.error(`desconexión de ${linkId}:`, e.message))
  })

  const servidor: Server = createServer(broker.handle)
  await new Promise<void>((ok, mal) => servidor.once('error', mal).listen(puerto, '127.0.0.1', ok))

  return {
    puerto: (servidor.address() as { port: number }).port,
    publicar: (tema: string, carga: string) => new Promise<void>((ok, mal) =>
      broker.publish({ cmd: 'publish', topic: tema, payload: carga, qos: 1, retain: false, dup: false }, (e) => (e ? mal(e) : ok()))),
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
