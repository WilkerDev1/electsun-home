import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { Origen } from '@electsun/contratos'
import { bluetoothDe, Grabador } from '@electsun/modbus'
import { cargarPerfiles } from '@electsun/perfiles'
import qr from 'qrcode'
import { Agente } from './agente.ts'
import { darDeAlta } from './alta.ts'
import { cargarIdentidad, enlaceVinculo, tomarTurno } from './identidad.ts'
import { Ventana } from './ventana.ts'

const RAIZ = fileURLToPath(new URL('../../../', import.meta.url))
if (existsSync(RAIZ + '.env')) process.loadEnvFile(RAIZ + '.env')

const AYUDA = `Electsun Link: lee el inversor y lo envía al servidor. Solo lectura.

  pnpm run link --origen real                          Primer adaptador USB
  pnpm run link --origen emulado --puerto <ruta>       Emulador
  --puerto acepta /dev/… y modbus-tcp://ip
  pnpm run link --origen real --puerto ble             El Bluetooth del inversor (WeCo XTS): conecta, lee y suelta cada minuto
  --ids 1,2,3    Varios inversores en el mismo cable RS485: sus direcciones Modbus
  --seguido      Con --puerto ble: no suelta y lee cada 5 s. Mientras, nadie más puede conectarse
  --ritmo 5      Segundos entre lecturas (2 a 300). Sin él, el último puesto desde el servidor
  --grabar DIR   Guarda además cada trama
  --compartido   Pregunta aunque oiga a otro equipo en el cable
  --ventana N    Deja mirar lo que lee en http://127.0.0.1:N (8092 con --origen real; 0 = cerrada)`

const { values: f } = parseArgs({
  options: { origen: { type: 'string' }, puerto: { type: 'string' }, ritmo: { type: 'string' }, grabar: { type: 'string' }, compartido: { type: 'boolean' }, seguido: { type: 'boolean' }, ids: { type: 'string' }, ventana: { type: 'string' }, ayuda: { type: 'boolean', short: 'h' } },
})
const morir = (t: string): never => { console.error(t); process.exit(1) }
if (f.ayuda) { console.log(AYUDA); process.exit(0) }
const origen = Origen.safeParse(f.origen)
if (!origen.success) morir(`Falta --origen real | emulado | grabado. El Link no lo adivina.\n\n${AYUDA}`)
// Sin `--ritmo` manda el último que se le puso desde el servidor, y si nunca hubo, 5.
const ritmoS = f.ritmo === undefined ? undefined : Number(f.ritmo)
if (ritmoS !== undefined && (!Number.isInteger(ritmoS) || ritmoS < 2 || ritmoS > 300)) morir('--ritmo: entre 2 y 300 segundos')

if (f.seguido && !bluetoothDe(f.puerto)) morir('--seguido: solo con --puerto ble')
const ids = f.ids === undefined ? undefined : f.ids.split(',').map((x) => Number(x.trim()))
if (ids && (ids.length < 2 || ids.length > 32 || new Set(ids).size < ids.length || ids.some((x) => !Number.isInteger(x) || x < 1 || x > 247))) morir('--ids: las direcciones Modbus de varios inversores, distintas, de 1 a 247. Por ejemplo 1,2,3')
if (ids && bluetoothDe(f.puerto)) morir('--ids: por Bluetooth se lee un solo inversor')

const puertoVentana = Number(f.ventana ?? (process.env.LINK_VENTANA || (origen.data === 'real' ? 8092 : 0)))
if (!Number.isInteger(puertoVentana) || puertoVentana < 0 || puertoVentana > 65535) morir('--ventana: un puerto, o 0 para dejarla cerrada')

const env = (k: string, d: string) => process.env[k] || d
const web = `http://${env('API_HOST', '127.0.0.1')}:${env('API_PUERTO', '8090')}`
const api = env('API_URL', `${web}/api`)
const datos = join(resolve(RAIZ, env('DATOS_DIR', './datos-locales')), 'link')
const ahora = () => new Date().toLocaleTimeString('es-DO', { hour12: false })
const aviso = (t: string) => console.log(`${ahora()}  ${t}`)

let turno = false
try { turno = tomarTurno(join(datos, 'turno')) } catch (e) { morir(`No se puede escribir en ${datos}: ${(e as Error).message}`) }
if (!turno) morir(`Ya hay otro Link en marcha con esta identidad (carpeta ${datos}). Páralo antes, o usa otra con DATOS_DIR.`)
const identidad = cargarIdentidad(join(datos, 'identidad.json'))
const enlace = enlaceVinculo(env('URL_APP', web), identidad)
console.log(await qr.toString(enlace, { type: 'terminal', small: true }))
console.log(`Link ${identidad.linkId} · código ${identidad.codigo}\n${enlace}\n`)

const fin = new AbortController()
const grabador = f.grabar ? new Grabador(join(resolve(process.env.INIT_CWD ?? process.cwd(), f.grabar), `link-${Date.now()}.jsonl`)) : undefined
const ventana = puertoVentana ? new Ventana({ vista: () => agente.vista(), perfil: () => agente.perfil }) : null
const agente: Agente = new Agente({
  identidad, origen: origen.data!, perfiles: cargarPerfiles(), datos, ...(ritmoS !== undefined && { ritmoS }), aviso,
  mqtt: env('MQTT_URL', `mqtt://${env('MQTT_HOST', '127.0.0.1')}:${env('MQTT_PUERTO', '1883')}`),
  ...(f.puerto && { destino: f.puerto }), ...(ids && { ids }), ...(grabador && { grabador }), ...(f.compartido && { compartido: true }), ...(f.seguido && { seguido: true }),
  ...(ventana && { alCambiar: () => ventana.cambio(), mirar: (t) => ventana.trama(t) }),
})
// Mirar es un extra: si el puerto está ocupado, se lee igual.
await ventana?.abrir(puertoVentana).then((n) => aviso(`Se puede mirar en http://127.0.0.1:${n}`), (e: Error) => aviso(`Sin ventana: ${e.message}`))

/** El alta va en paralelo: leer el inversor no espera al servidor. */
async function alta() {
  const clave = process.env.CLAVE_ALTA
  if (!clave) return aviso('Sin CLAVE_ALTA: doy por hecho que este Link ya está dado de alta.')
  let dicho = ''
  for (let espera = 2000; !fin.signal.aborted; espera = Math.min(espera * 2, 60_000)) {
    const r = await darDeAlta(api, clave, identidad, fin.signal)
    if (r.ok) return aviso('Dado de alta en el servidor.')
    if (r.motivo !== dicho) aviso(`Alta pendiente: ${(dicho = r.motivo)}`)
    if (r.definitivo) return
    await new Promise<void>((ok) => { const t = setTimeout(ok, espera); fin.signal.addEventListener('abort', () => { clearTimeout(t); ok() }, { once: true }) })
  }
}

let saliendo = false
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => {
  // Una conexión Bluetooth es del sistema y seguiría abierta: ahí se espera a soltarla.
  if (saliendo && !bluetoothDe(f.puerto)) process.exit(130)
  if (saliendo) return
  saliendo = true
  fin.abort()
  void Promise.all([agente.parar(), ventana?.cerrar()]).finally(() => { grabador?.cerrar(); process.exit(0) })
})
agente.arrancar()
await alta()
