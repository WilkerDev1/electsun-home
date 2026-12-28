/**
 * `pnpm cuenta "Nombre Apellido" correo@ejemplo.com`: un administrador nuevo (el primero), o un enlace nuevo para una cuenta que ya existe.
 * Nunca pone ni enseña una clave: la pone su dueño con el enlace, que vale 72 h y una sola vez. Explicado en docs/arranque.md.
 */
import { join } from 'node:path'
import { Api } from '@electsun/contratos'
import { abrirBd } from './bd/conexion.ts'
import { leerConfig } from './config.ts'
import { cuentaDeAdministrador } from './consultas/personal.ts'
import type { Ctx } from './contexto.ts'
import { ZONA } from './dominio/tiempo.ts'
import { crearVivo } from './vivo.ts'
import { sinCambios } from './funciones.ts'

const USO = 'Uso: pnpm cuenta "Nombre Apellido" correo@ejemplo.com'

async function principal(args: string[]) {
  const datos = Api.NuevaCuenta.safeParse({ nombre: args[0], correo: args[1], rol: 'administrador' })
  if (args.length !== 2 || !datos.success) throw new Error(USO)
  const config = leerConfig()
  const base = await abrirBd(config.databaseUrl ? { url: config.databaseUrl } : { carpeta: join(config.datos, 'bd') })
  try {
    const ctx: Ctx = { bd: base.bd, config, vivo: crearVivo(), ahora: () => new Date(), arranque: new Date(), publicar: async () => {}, esperas: new Map(), funciones: sinCambios({ config }) }
    const r = await cuentaDeAdministrador(ctx, datos.data.nombre, datos.data.correo)
    const hasta = new Intl.DateTimeFormat('es-DO', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(r.acceso.vence))
    console.log({ creada: `Cuenta de administrador creada: ${r.nombre}`, enlace: `${r.nombre} ya tenía cuenta: este enlace le pone una clave nueva`, devuelta: `${r.nombre} no tenía acceso: se le ha devuelto` }[r.que])
    if (!r.daAccesos) console.log('Es una cuenta de oficina y lo sigue siendo: no da ni quita accesos.')
    console.log(`\nAbre este enlace para poner la clave (vale hasta el ${hasta}, una sola vez):\n\n  ${r.acceso.enlace}\n`)
    if (!process.env.URL_APP) console.log('Ojo: falta URL_APP en .env, así que este enlace solo abre en esta máquina.')
  } finally {
    await base.cerrar()
  }
}

principal(process.argv.slice(2)).catch((e: Error) => {
  console.error(e.message)
  process.exitCode = 1
})
