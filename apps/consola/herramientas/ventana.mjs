// Una ventana del Link de mentira, para ver cada momento de la planta «Real» sin inversor ni adaptador:
//   node herramientas/ventana.mjs [puerto]          y el emulador con LINK_REAL_URL=http://127.0.0.1:<puerto>
// POST /fase con el nombre de la fase la cambia. Los valores son inventados y la serie también.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const PERFIL = JSON.parse(readFileSync(new URL('../../../packages/profiles/perfiles/luxpower-lxp.json', import.meta.url), 'utf8'))
const EQUIPO = { perfil: 'luxpower-lxp', perfilVersion: PERFIL.version ?? '1', marca: 'Luxpower', modelo: 'LXP-LB (BR/US)', serie: '…0000', firmware: null, puerto: { baudios: 19200, paridad: 'N', idModbus: 1 }, candidatos: [] }
const VALORES = { 'inversor.estado': 'descargando', 'pv.potencia': 1240, 'pv.1.potencia': 820, 'pv.1.tension': 318.4, 'pv.2.potencia': 420, 'pv.2.tension': 241, 'bateria.soc': 64, 'bateria.potencia': 910, 'bateria.tension': 53.1, 'red.potencia': 0, 'red.tension': 238.6, 'red.frecuencia': 60.02, 'carga.potencia': 2080, 'inversor.potencia': 2080, 'inversor.disipador.temperatura': 44, 'energia.hoy.pv': 9.4, 'energia.hoy.carga': 12.1 }
const DICE = { sin_adaptador: 'No hay adaptador USB-RS485 enchufado. Espero.', cable_ocupado: 'Otro equipo ya pregunta por este cable. No pregunto para no estorbar. Quita el otro equipo (¿el dongle?), o usa --compartido.', desconocido: 'Contesta un equipo que no conozco. No invento valores: usa el laboratorio.', no_contesta: 'No contesta ningún inversor. Sigo probando.' }

export function ventana(puerto) {
  let fase = 'arrancando', desde = new Date(), leido = null, viejo = false
  const miran = new Set()
  const vista = () => ({
    v: 1, ts: new Date().toISOString(), origen: 'real', link: '00000000-0000-4000-8000-000000000000', version: '0.1.0', fase, desde: desde.toISOString(), dice: DICE[fase] ?? null,
    adaptador: fase === 'sin_adaptador' ? null : { ruta: '/dev/electsun-rs485', chip: 'CH340' }, equipo: fase === 'leyendo' || viejo ? { ...EQUIPO, visto: (leido ?? desde).toISOString() } : null, ritmoS: 5, servidor: { conectado: true, enCola: 0 }, vueltas: { buenas: leido ? 812 : 0, mudas: 3, mezcladas: 0 },
    ultima: leido ? { ts: leido.toISOString(), ms: 640, fallidas: [], ausentes: [] } : null, valores: leido ? Object.fromEntries(Object.entries(VALORES).map(([k, valor]) => [k, { valor, ts: leido.toISOString() }])) : {}, avisos: [],
  })
  const da = (evento, x) => { for (const r of miran) r.write(`event: ${evento}\ndata: ${JSON.stringify(x)}\n\n`) }
  const poner = (f) => { viejo = f === 'viejo'; fase = viejo ? 'no_contesta' : f; desde = new Date(); leido = f === 'leyendo' ? new Date() : viejo ? new Date(Date.now() - 14 * 60_000) : null; da('estado', vista()) }
  let n = 0
  const t = setInterval(() => {
    if (fase === 'leyendo') { leido = new Date(); da('estado', vista()) }
    if (fase !== 'buscando') return
    const baudios = [9600, 19200, 115200][Math.floor(n++ / 6) % 3], ts = Date.now(), [direccion, cantidad] = [[0, 8], [32000, 4], [5017, 2]][n % 3], comun = { funcion: 4, direccion, cantidad, baudios }
    da('trafico', [{ ...comun, ts: new Date(ts - 300).toISOString(), sentido: 'rx', hex: '010400000008f1cc', nota: null }, { ...comun, ts: new Date(ts).toISOString(), sentido: 'tx', hex: '', nota: 'silencio' }])
  }, 600)
  const s = createServer((req, res) => {
    const json = (e, x) => { res.writeHead(e, { 'content-type': 'application/json' }); res.end(JSON.stringify(x)) }
    if (req.method === 'POST' && req.url === '/fase') { let c = ''; req.on('data', (d) => (c += d)).on('end', () => { poner(c.trim()); json(200, vista()) }); return }
    if (req.url === '/estado') return json(200, vista())
    if (req.url === '/perfil') return fase === 'leyendo' || viejo ? json(200, PERFIL) : json(404, {})
    if (req.url !== '/vivo') return json(404, {})
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    miran.add(res); res.on('close', () => miran.delete(res))
    res.write(`event: estado\ndata: ${JSON.stringify(vista())}\n\n`)
  })
  return new Promise((ok) => s.listen(puerto, '127.0.0.1', () => ok({ poner, cerrar: () => { clearInterval(t); s.closeAllConnections(); s.close() } })))
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await ventana(Number(process.argv[2] ?? 8199)); console.log('Ventana de mentira abierta') }
