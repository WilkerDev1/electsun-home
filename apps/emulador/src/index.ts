import { cargarLugares } from './config.ts'
import { arrancar } from './emulador.ts'
import { DATOS, DESTINO_MQTT, PUERTO, REAL, REAL_BATERIA_KWH, REAL_BATERIA_RESERVA, REAL_ESCENA, REAL_NOMBRE, SALIDAS, VENTANAS } from './entorno.ts'

const plantas = cargarLugares()
const seguidos = (primero: number) => plantas.map((_, i) => primero + i)
const e = await arrancar({
  plantas, datos: DATOS, puerto: PUERTO, real: REAL, realNombre: REAL_NOMBRE, realEscena: REAL_ESCENA, realBateriaKwh: REAL_BATERIA_KWH, realBateriaReserva: REAL_BATERIA_RESERVA,
  ...(VENTANAS && { ventanas: seguidos(VENTANAS).map((n) => `http://127.0.0.1:${n}`) }),
  ...(SALIDAS && { salidas: { puertos: seguidos(SALIDAS), destino: DESTINO_MQTT } }),
})
for (const [n, p] of e.puestos) {
  const o = p.puerto!.opciones
  console.log(`${n.padEnd(16)} ${p.perfil.id.padEnd(22)} ${o.ruta}  ${o.baudios} 8${o.paridad}1  ID ${o.esclavo.id}`)
}
console.log(`Consola en http://127.0.0.1:${e.puerto}`)
let saliendo = false
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => { if (!saliendo) { saliendo = true; void e.parar().then(() => process.exit(0)) } })
