import { leerConfig } from './config.ts'
import { crearServidor } from './servidor.ts'

const config = leerConfig()
const s = await crearServidor(config, { registro: true })
await s.app.listen({ host: config.host, port: config.puerto })
console.log(`API en http://${config.host}:${config.puerto}/api · MQTT en 127.0.0.1:${s.broker.puerto}${config.webDir ? ` · web desde ${config.webDir}` : ''}`)

let cerrando = false
for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(senal, () => {
    if (cerrando) return
    cerrando = true
    void s.cerrar().then(() => process.exit(0))
  })
}
