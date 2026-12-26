// Una ventana del Link de mentira, para ver cada momento de la planta «Real» sin inversor ni adaptador:
//   node herramientas/ventana.mjs [puerto]          y el emulador con LINK_REAL_URL=http://127.0.0.1:<puerto>
// POST /fase con el nombre de la fase la cambia: por cable, un inversor; con «radio» delante («radio leyendo»), otro por Bluetooth, que además
// cuenta su enlace y su máquina. Tras «leyendo» puede ir qué pasa: «radio leyendo descarga», «… apagon» o «… falla». «mudo» deja de leer sin decir nada. Todos los valores son inventados.
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { cargarPerfiles } from '@electsun/perfiles'

const PERFILES = cargarPerfiles(), LUX = PERFILES.find((p) => p.id === 'luxpower-lxp'), WECO = PERFILES.find((p) => p.id === 'weco-xts')
const CABLE = { perfil: 'luxpower-lxp', perfilVersion: LUX.version ?? '1', marca: 'Luxpower', modelo: 'LXP-LB (BR/US)', serie: '…0000', firmware: null, puerto: { baudios: 19200, paridad: 'N', idModbus: 1 }, candidatos: [] }
const RADIO = { perfil: 'weco-xts', perfilVersion: WECO.version ?? '1', marca: 'WeCo', modelo: 'XTS-8K', serie: null, firmware: '000000', puerto: null, candidatos: [] }
const VALORES = { 'inversor.estado': 'descargando', 'pv.potencia': 1240, 'pv.1.potencia': 820, 'pv.1.tension': 318.4, 'pv.2.potencia': 420, 'pv.2.tension': 241, 'bateria.soc': 64, 'bateria.potencia': 910, 'bateria.tension': 53.1, 'red.potencia': 0, 'red.tension': 238.6, 'red.frecuencia': 60.02, 'carga.potencia': 2080, 'inversor.potencia': 2080, 'inversor.disipador.temperatura': 44, 'energia.hoy.pv': 9.4, 'energia.hoy.carga': 12.1 }
const DICE = { sin_adaptador: 'No hay adaptador USB-RS485 enchufado. Espero.', cable_ocupado: 'Otro equipo ya pregunta por este cable. No pregunto para no estorbar. Quita el otro equipo (¿el dongle?), o usa --compartido.', desconocido: 'Contesta un equipo que no conozco. No invento valores: usa el laboratorio.', no_contesta: 'No contesta ningún inversor. Sigo probando.' }

const AVISOS = { apagon: { codigo: 'A2', texto: 'Sin red', gravedad: 'aviso', clase: 'red', asunto: 'apagon', activo: true }, falla: { codigo: 'C9', texto: 'Bus de continua desequilibrado o bajo', gravedad: 'critica', clase: 'equipo', asunto: 'otro', activo: true } }

const hash = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x) }
/** Hora de Santo Domingo, de 0 a 24. */
const horaDe = (ms) => (((ms / 3_600_000 - 4) % 24) + 24) % 24
/** Un día inventado: paneles con nubes, una casa que gasta más de noche y una batería que no se mueve hasta que baja el sol. */
export function inventado(ms) {
  const h = horaDe(ms), n = Math.floor(ms / 300_000), sol = Math.max(0, Math.sin(((h - 6.9) / 11.1) * Math.PI)), nube = h > 6.9 && h < 18 && hash(n >> 2) > 0.72 ? 0.45 + hash(n) * 0.3 : 1, pv = Math.round(3900 * sol ** 1.25 * nube)
  const carga = Math.round(380 + 160 * hash(n) + (h > 18.5 && h < 23 ? 900 + 400 * hash(n + 7) : 0) + (h > 12 && h < 13.4 ? 1100 : 0)), bateria = pv < 50 && h > 18 && h < 23.5 ? Math.round(carga * 0.8) : pv > 2500 && h < 11.5 ? -900 : 0
  return { pv, carga, bateria, red: carga - pv - bateria, soc: h < 6.9 ? 58 : h < 11.5 ? Math.round(58 + (h - 6.9) * 8.4) : h < 18 ? 97 : Math.round(97 - (h - 18) * 5) }
}
/** Lo que el emulador habría guardado de ese día: empieza tarde y le falta un rato. */
export function diaInventado(ahora) {
  const fecha = new Date(ahora - 4 * 3_600_000).toISOString().slice(0, 10), inicio = Date.parse(`${fecha}T04:00:00Z`), tramos = []
  for (let t = inicio; t < ahora - 300_000; t += 300_000) { const h = horaDe(t); if (h < 7.7 || (h > 10.4 && h < 11.2)) continue; const x = inventado(t); tramos.push({ t: t / 1000, ...Object.fromEntries(['pv', 'carga', 'red', 'bateria', 'soc'].map((k) => [k, [x[k], 1]])) }) }
  return JSON.stringify({ fecha, equipo: `${RADIO.perfil}/${RADIO.modelo}`, tramos, mayor: 3950, entradas: [1, 2] })
}
/** `pasa`: la batería da luz sin que haga falta calle, se fue la luz, o el inversor se para. `van`: segundos que lleva así. */
function leidoDeRadio(ms, pasa, van = 0) {
  const x = inventado(ms); if (pasa) Object.assign(x, pasa === 'falla' ? { pv: 0, bateria: 0, red: x.carga } : { pv: Math.min(x.pv, Math.round(x.carga * 0.3)), bateria: x.carga - Math.min(x.pv, Math.round(x.carga * 0.3)), red: 0, soc: Math.max(20, 62 - Math.floor(van / 2)) })
  const s = ms / 1000, tiembla = (k) => 1 + 0.02 * Math.sin(s / 7 + k), h = horaDe(ms), pv1 = Math.round(x.pv * 0.54 * tiembla(1)), pv2 = Math.round(x.pv * 0.46 * tiembla(2)), v1 = 231.4 + 3 * Math.sin(s / 11), v2 = 252.8 + 2 * Math.sin(s / 13), c1 = Math.round(x.carga * 0.44), c2 = x.carga - c1, r1 = Math.round(x.red * 0.5), r2 = x.red - r1, hay = pasa === 'apagon' ? 0 : 1, V = 52.6 + (x.bateria < 0 ? 0.6 : 0) - x.bateria / 4000, celda = V / 16
  const va = (v, w) => [Number(v.toFixed(1)), Number((w / v).toFixed(2)), w], [t1, a1, w1] = va(v1, pv1), [t2, a2, w2] = va(v2, pv2), kwh = Math.max(0, Math.min(1, (h - 6.9) / 11.1)) ** 1.4 * 21.4
  return {
    'inversor.estado': { descarga: 'descargando', apagon: 'respaldo', falla: 'falla' }[pasa] ?? 'en_red', 'config.modoTrabajo': 'Prioridad a la batería', 'pv.1.tension': x.pv ? t1 : 0, 'pv.1.corriente': a1, 'pv.1.potencia': w1, 'pv.2.tension': x.pv ? t2 : 0, 'pv.2.corriente': a2, 'pv.2.potencia': w2, 'pv.3.tension': 0, 'pv.3.corriente': 0, 'pv.3.potencia': Math.floor(s / 5) % 4 ? 0 : 150, 'pv.potencia': w1 + w2,
    'inversor.temperatura': 46, 'inversor.potencia': x.carga, 'red.tension': 121.3 * hay, 'red.1.tension': 121.3 * hay, 'red.2.tension': 120.6 * hay, 'crudo.red.1.corriente': Number((r1 / 121.3).toFixed(2)), 'crudo.red.2.corriente': Number((r2 / 120.6).toFixed(2)), 'crudo.red.1.potencia': r1, 'crudo.red.2.potencia': r2, 'red.potencia': x.red, 'red.frecuencia': 60.01 * hay,
    'respaldo.tension': 120.9, 'crudo.respaldo.1.corriente': Number((c1 / 120.9).toFixed(2)), 'crudo.respaldo.1.potencia': c1, 'crudo.respaldo.2.tension': 120.2, 'crudo.respaldo.2.corriente': Number((c2 / 120.2).toFixed(2)), 'crudo.respaldo.2.potencia': c2, 'respaldo.potencia': x.carga, 'crudo.carga.calle.potencia': 0, 'carga.potencia': x.carga,
    'bateria.soc': x.soc, 'bateria.tension': Number(V.toFixed(1)), 'bateria.corriente': Number((x.bateria / V).toFixed(1)), 'bateria.potencia': x.bateria, 'bateria.soh': 99,
    'bateria.celda.max': Number((celda + 0.004).toFixed(3)), 'bateria.celda.min': Number((celda - 0.007).toFixed(3)), 'bateria.temperatura': 31, 'crudo.bateria.celda.temperaturaMax': 33, 'crudo.bateria.celda.temperaturaMin': 30, 'crudo.bateria.tensionMaxima': 58.4, 'crudo.bateria.tensionMinima': 47.5, 'crudo.bateria.limiteCarga': 150, 'crudo.bateria.limiteDescarga': 200, 'inversor.horas': 4321,
    'energia.hoy.pv': Number(kwh.toFixed(2)), 'energia.hoy.importada': Number((2.1 + h * 0.12).toFixed(2)), 'energia.hoy.exportada': Number((kwh * 0.52).toFixed(2)), 'energia.hoy.cargaBateria': 2.4, 'energia.hoy.descargaBateria': h > 18 ? Number(((h - 18) * 0.7).toFixed(2)) : 0, 'energia.total.cargaBateria': 1410, 'energia.total.descargaBateria': 1290, 'energia.total.pv': 1234, 'energia.total.importada': 987.6, 'energia.total.exportada': 456.7,
  }
}
function crc(b) { let c = 0xffff; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c & 1 ? (c >> 1) ^ 0xa001 : c >> 1 } return [...b, c & 255, c >> 8] }
const hex = (b) => b.map((x) => x.toString(16).padStart(2, '0')).join('')
/** La pregunta por los paneles y su respuesta, tal como irían por el aire. */
function tramas(v, ts, perdida) {
  const dir = 0x1010, w = [v['pv.1.tension'] * 10, v['pv.1.corriente'] * 100, 0, 0, v['pv.2.tension'] * 10, v['pv.2.corriente'] * 100, 0, 0].map(Math.round), p1 = v['pv.1.potencia'] * 10, p2 = v['pv.2.potencia'] * 10
  w[2] = p1 >> 16; w[3] = p1 & 0xffff; w[6] = p2 >> 16; w[7] = p2 & 0xffff
  const comun = { funcion: 3, direccion: dir, cantidad: w.length, baudios: 0 }
  return [{ ...comun, ts: new Date(ts - 210).toISOString(), sentido: 'rx', hex: hex(crc([1, 3, dir >> 8, dir & 255, 0, w.length])), nota: null }, perdida ? { ...comun, ts: new Date(ts).toISOString(), sentido: 'tx', hex: '', nota: 'silencio' } : { ...comun, ts: new Date(ts).toISOString(), sentido: 'tx', hex: hex(crc([1, 3, w.length * 2, ...w.flatMap((x) => [x >> 8, x & 255])])), nota: null }]
}

export function ventana(puerto) {
  let fase = 'arrancando', radio = false, callada = false, desde = 0, leido = 0, viejo = false, corre = 0, dbm = -67, cuenta = true, reciente = [], pasa
  const miran = new Set(), ahora = () => Date.now() + corre, iso = (ms) => new Date(ms).toISOString(), vuelta = (ts, i) => { const mal = hash(i) > 0.94; return { ts: iso(ts), ms: Math.round(1300 + 900 * hash(i + 3) + (mal ? 1500 : 0)), hechas: 7, contestadas: mal ? 6 : 7 } }
  let n = 0, valores = {}
  const vista = () => {
    const q = radio ? RADIO : CABLE
    return {
      v: 1, ts: iso(ahora()), origen: 'real', link: '00000000-0000-4000-8000-000000000000', version: '0.1.0', fase, desde: iso(desde), dice: radio ? null : DICE[fase] ?? null,
      adaptador: fase === 'sin_adaptador' ? null : radio ? { ruta: 'bluetooth', chip: null } : { ruta: '/dev/electsun-rs485', chip: 'CH340' }, equipo: fase === 'leyendo' || viejo ? { ...q, visto: iso(leido || desde) } : null, ritmoS: 5, servidor: { conectado: true, enCola: 0 }, vueltas: { buenas: leido ? 812 : 0, mudas: 3, mezcladas: 0 },
      ultima: leido ? { ts: iso(leido), ms: 640, fallidas: [], ausentes: [] } : null, valores: leido ? Object.fromEntries(Object.entries(valores).map(([k, valor]) => [k, { valor, ts: iso(leido) }])) : {}, avisos: radio && leido && AVISOS[pasa] ? [AVISOS[pasa]] : [],
      ...(radio && cuenta && {
        enlace: { via: 'bluetooth', desde: fase === 'leyendo' ? iso(ahora() - 47 * 60_000) : null, cortes: 2, senal: fase === 'leyendo' ? { dbm, ts: iso(ahora() - 1000) } : null, preguntas: { hechas: 5684, contestadas: 5671, ilegibles: 1 }, msPregunta: { ultimo: 198 + Math.round(30 * hash(n)), media: 214, peor: 1630 }, reciente },
        maquina: { arranque: iso(ahora() - 31 * 3_600_000), cpuPct: 18, tempC: 58, memoria: { usadaMb: 9216, totalMb: 15157 }, discoLibreGb: 212, bateria: { pct: 76, enchufada: true }, red: { via: 'wifi', dbm: -58 } },
      }),
    }
  }
  const da = (evento, x) => { for (const r of miran) r.write(`event: ${evento}\ndata: ${JSON.stringify(x)}\n\n`) }
  const leer = () => { leido = ahora(); valores = radio ? leidoDeRadio(leido, pasa, (leido - desde) / 1000) : VALORES }
  /** `o.a`: a qué hora hacerlo, en ms. `o.dbm`: la señal. `o.cuenta`: si es un Link que cuenta su enlace. */
  const poner = (pedida, o = {}) => {
    const p = pedida.split(' ')
    radio = p[0] === 'radio'; const f = radio ? p[1] : p[0]; pasa = p[2]
    if (o.a) corre = o.a - Date.now()
    if (o.dbm) dbm = o.dbm
    cuenta = o.cuenta ?? true
    callada = f === 'mudo'; viejo = f === 'viejo'; fase = viejo ? 'no_contesta' : callada ? 'leyendo' : f; desde = ahora()
    reciente = radio ? Array.from({ length: 90 }, (_, i) => vuelta(ahora() - (90 - i) * 5000, i)) : []
    if (f === 'leyendo') leer(); else if (viejo || callada) { leer(); leido = ahora() - 14 * 60_000 } else leido = 0
    da('estado', vista())
  }
  const t = setInterval(() => {
    n++
    if (fase === 'leyendo' && !callada && (!radio || n % 4 === 0)) { leer(); if (radio) { const x = vuelta(leido, n); reciente = [...reciente.slice(-119), x]; da('trafico', tramas(valores, leido, x.contestadas < x.hechas)) } da('estado', vista()) }
    if (fase !== 'buscando' || radio) return
    const baudios = [9600, 19200, 115200][Math.floor(n / 6) % 3], ts = ahora(), [direccion, cantidad] = [[0, 8], [32000, 4], [5017, 2]][n % 3], comun = { funcion: 4, direccion, cantidad, baudios }
    da('trafico', [{ ...comun, ts: iso(ts - 300), sentido: 'rx', hex: '010400000008f1cc', nota: null }, { ...comun, ts: iso(ts), sentido: 'tx', hex: '', nota: 'silencio' }])
  }, 600)
  const s = createServer((req, res) => {
    const json = (e, x) => { res.writeHead(e, { 'content-type': 'application/json' }); res.end(JSON.stringify(x)) }
    if (req.method === 'POST' && req.url === '/fase') { let c = ''; req.on('data', (d) => (c += d)).on('end', () => { poner(c.trim()); json(200, vista()) }); return }
    if (req.url === '/estado') return json(200, vista())
    if (req.url === '/perfil') return fase === 'leyendo' || viejo ? json(200, radio ? WECO : LUX) : json(404, {})
    if (req.url !== '/vivo') return json(404, {})
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    miran.add(res); res.on('close', () => miran.delete(res))
    res.write(`event: estado\ndata: ${JSON.stringify(vista())}\n\n`)
  })
  return new Promise((ok) => s.listen(puerto, '127.0.0.1', () => ok({ poner, vista, cerrar: () => { clearInterval(t); s.closeAllConnections(); s.close() } })))
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await ventana(Number(process.argv[2] ?? 8199)); console.log('Ventana de mentira abierta') }
