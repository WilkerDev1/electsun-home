import { cargarPlantas } from './config.ts'
import { arrancar } from './emulador.ts'
import { DATOS, PUERTO } from './entorno.ts'

const e = await arrancar({ plantas: cargarPlantas(), datos: DATOS, puerto: PUERTO })
for (const [n, p] of e.puestos) {
  const o = p.puerto!.opciones
  console.log(`${n.padEnd(16)} ${p.perfil.id.padEnd(22)} ${o.ruta}  ${o.baudios} 8${o.paridad}1  ID ${o.esclavo.id}`)
}
console.log(`Control en http://127.0.0.1:${e.puerto}/plantas`)
let saliendo = false
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => { if (!saliendo) { saliendo = true; void e.parar().then(() => process.exit(0)) } })
