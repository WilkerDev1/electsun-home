// El Link de verdad conectado a una planta de un emulador propio: lee su pseudoterminal y sale a un broker de mentira. Nunca abre un adaptador real.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { dormir, PUERTO } from './comun.mjs'

const raiz = fileURLToPath(new URL('../../../', import.meta.url)), PLANTAS = ['casa-hibrida', 'casa-inyeccion', 'casa-deye']
const [BROKER, VENTANAS, SALIDAS] = [PUERTO + 3, PUERTO + 4, PUERTO + 7]

/** `env` es para el emulador; `link(e, i)` arranca el de la planta i. */
export async function enlace() {
  const { Aedes } = createRequire(new URL('../../api/package.json', import.meta.url))('aedes'), aedes = await Aedes.createBroker(), broker = createServer(aedes.handle)
  await new Promise((ok) => broker.listen(BROKER, '127.0.0.1', ok))
  const recibidas = []
  aedes.on('publish', (m, c) => { if (c) recibidas.push(m.topic) })
  return {
    recibidas, env: { EMULADOR_VENTANAS: String(VENTANAS), EMULADOR_SALIDAS: String(SALIDAS), MQTT_URL: `mqtt://127.0.0.1:${BROKER}` }, ventana: (i) => `http://127.0.0.1:${VENTANAS + i}`,
    async link(e, i, ritmo = 3) {
      const p = spawn(`${raiz}apps/link/node_modules/.bin/node`, ['--max-old-space-size=96', 'apps/link/src/index.ts', '--origen', 'emulado', '--puerto', `${e.datos}/puertos/${PLANTAS[i]}`, '--ventana', String(VENTANAS + i), '--ritmo', String(ritmo)], { cwd: raiz, env: { ...process.env, DATOS_DIR: `${e.datos}/link-${i}`, MQTT_URL: `mqtt://127.0.0.1:${SALIDAS + i}`, CLAVE_ALTA: '', API_URL: `http://127.0.0.1:${BROKER}` }, stdio: ['ignore', 'ignore', 'inherit'] })
      for (let k = 0; k < 150 && !(await fetch(`http://127.0.0.1:${VENTANAS + i}/estado`).then((r) => r.json(), () => null))?.equipo; k++) await dormir(200)
      return { cerrar: async () => { if (p.exitCode === null) { const fin = new Promise((ok) => p.once('exit', ok)); p.kill('SIGTERM'); await fin } } }
    },
    cerrar: () => { aedes.close(); broker.close() },
  }
}
