// Inversor de mentira en su propio proceso, con el mapa de una marca: node inversor.ts <pty> <perfil> [huecos]
import { cargarPerfiles } from '@electsun/perfiles'
import { Esclavo, esclavoEnPty } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'

const [ruta, id, huecos = 'excepcion'] = process.argv.slice(2)
const perfil = cargarPerfiles().find((p) => p.id === id)!
const registros = imitar(perfil)
const e = new Esclavo({ registros, retrasoMs: 5, trozos: 32, maxRegistros: perfil.comunicacion.maxRegistros, funciones: perfil.comunicacion.funciones, huecos: huecos as 'excepcion' })
await esclavoEnPty(e, ruta!)
let n = 0
setInterval(() => { n++; if (id === 'deye') { registros[3]![186] = 2000 + (n % 50) * 7; registros[3]![109] = 3500 + (n % 9) } }, 300)
process.on('SIGTERM', () => {
  // Si alguna vez llega algo que no sea una lectura, la prueba tiene que enterarse.
  process.stdout.write(JSON.stringify({ malas: e.recibido.filter((x) => x[1] !== 3 && x[1] !== 4).length, preguntas: e.peticiones.length, lista: e.peticiones.map((p) => `${p.funcion}:${p.direccion}+${p.cantidad}`) }) + '\n', () => process.exit(0))
})
process.stdout.write('listo\n')
