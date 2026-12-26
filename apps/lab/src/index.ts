import { appendFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { type AjustesPuerto, abridorGrabacion, abridorVolcado, bluetoothDe, buscar, esDeRed, type Funcion, LectorPerfil, leerGrabacion, Maestro, planificar, textoAjustes, volcar, type Volcado } from '@electsun/modbus'
import { mirarBluetooth } from '@electsun/modbus/bluetooth'
import { cargarPerfiles } from '@electsun/perfiles'
import { adivinar, comparar, cruzar, leerRango, nombres, RANGOS_DESCONOCIDO, rangosDe, tramosVivos, vigilar } from './analisis.ts'
import { comprobarLimpio, imagenDeGrabacion, imagenDeVolcado, limpiarGrabacion, limpiarVolcado, registrosSensibles, textosOriginales } from './anonimizar.ts'
import { buscarInversor, CARPETA, conectar, elegirDestino, explicarApertura, grabadorSuelto, guardarJson, leerJson, lugar, marcaTiempo, nuevoVolcado, type Opciones, perfilPorId, recordar } from './conexion.ts'
import { Aviso, Consola } from './consola.ts'
import { contacto, taparSerie } from './contacto.ts'
import { valoresDe } from './dialogo.ts'
import { anotarEscucha, MINIMO_ESCUCHA, veredicto } from './escucha.ts'
import { escuchar } from './escuchar.ts'
import { causas, decide, guiado } from './guiado.ts'
import { mapaDudoso, mostrarValores, resumenLectura } from './lectura.ts'
import { PRIMER_CONTACTO } from './pasos.ts'
import { comoDarPermiso, listarPuertos, modemManagerActivo, PARAR_MODEM_MANAGER, porQueNoAparece } from './puertos.ts'
import { ordenRecorrer } from './recorrer.ts'
import { sinVedados } from './vedados.ts'

const AYUDA = `Laboratorio RS485 de Electsun. Solo lectura: no puede escribir en un inversor.

  pnpm lab                          Modo guiado: lo hace todo y lo guarda

  pnpm lab puertos                  Adaptadores enchufados y permisos
  pnpm lab buscar                   ¿Contesta alguien? Velocidad e ID
  pnpm lab identificar              Qué marca es y por qué
  pnpm lab leer [--todo]            Valores con el perfil reconocido
  pnpm lab volcar [--rango 4:0-199] Registros en bruto a un archivo
  pnpm lab vigilar [--segundos 60]  Qué registros cambian y cuánto
  pnpm lab escuchar                 Oír un bus donde ya habla otro, sin transmitir
  pnpm lab contacto --perfil X      Primera lectura de un equipo nuevo: lo justo, una vez
  pnpm lab leer --puerto ble --perfil weco-xts [--todo]
                                    Lo mismo, por el Bluetooth del inversor
  pnpm lab recorrer [5000-511F] --puerto ble --perfil weco-xts
                                    Zonas enteras, sin serie, en menos de 1 min
  pnpm lab mirar                    Qué servicios tiene ese Bluetooth, sin preguntar nada
  pnpm lab adivinar "53.2 V" [volcado] ["52.8 V" volcado2]
                                    Qué registro es ese número de la pantalla
  pnpm lab comparar a.json b.json   Diferencias entre dos volcados
  pnpm lab crudo 4 0 10             Una lectura suelta: función, dirección, cantidad
  pnpm lab reproducir bus.jsonl     Una grabación o volcado contra los perfiles
  pnpm lab anonimizar <carpeta>     Copia sin números de serie

Opciones: --puerto /dev/ttyUSB0 | modbus-tcp://ip | ble | ble:NOMBRE
          --baudios 9600  --paridad N|E|O  --id 1  --lux  --perfil deye
          --preguntar (sin nadie delante: da permiso para preguntar)
          --exhaustiva  --segundos 60  --carpeta DIR  --json`

const { values: f, positionals: [orden, ...resto] } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        puerto: { type: 'string', short: 'p' }, baudios: { type: 'string', short: 'b' }, paridad: { type: 'string' }, id: { type: 'string' }, lux: { type: 'boolean' }, perfil: { type: 'string' },
        rango: { type: 'string', multiple: true }, segundos: { type: 'string', short: 's' }, exhaustiva: { type: 'boolean' }, preguntar: { type: 'boolean' }, todo: { type: 'boolean' }, carpeta: { type: 'string' }, salida: { type: 'string', short: 'o' },
        json: { type: 'boolean' }, ayuda: { type: 'boolean', short: 'h' }, help: { type: 'boolean' },
      },
    })
  } catch (e) {
    console.error(`${(e as Error).message}\n\n${AYUDA}`)
    process.exit(1)
  }
})()

const c = new Consola(f.json ?? false)
const corte = new AbortController()
let cortes = 0
// Una conexión Bluetooth es del sistema y seguiría abierta si se sale de golpe: ahí se espera a soltarla, que tarda segundos.
const sinPrisa = Boolean(bluetoothDe(f.puerto)) || orden === 'mirar'
process.on('SIGINT', () => { if (++cortes > 1 && !sinPrisa) process.exit(130); c.di(sinPrisa ? '\nSoltando el inversor…' : '\nCortando y guardando… (Ctrl-C otra vez para salir ya)'); corte.abort() })
process.on('SIGTERM', () => corte.abort())

/** `pnpm lab` puede ejecutarse desde otra carpeta: las rutas son las de quien escribe. */
const ruta = (x: string) => resolve(process.env.INIT_CWD ?? process.cwd(), x)
const entero = (x: string | undefined, nombre: string, min: number, max: number): number | undefined => {
  if (x === undefined) return undefined
  const n = Number(x)
  if (!Number.isInteger(n) || n < min || n > max) throw new Aviso(`${nombre}: tiene que ser un número entre ${min} y ${max}`)
  return n
}

function opciones(): Opciones {
  if (f.paridad && !/^[NEO]$/.test(f.paridad)) throw new Aviso('--paridad: N, E u O')
  const baudios = entero(f.baudios, '--baudios', 300, 1_000_000), id = entero(f.id, '--id', f.lux ? 0 : 1, 247)
  return {
    carpeta: f.carpeta ? ruta(f.carpeta) : CARPETA, senal: corte.signal, c,
    ...(f.puerto && { puerto: f.puerto }), ...(baudios && { baudios }), ...(f.paridad && { paridad: f.paridad as AjustesPuerto['paridad'] }), ...(id !== undefined && { id }),
    ...(f.lux && { lux: true }), ...(f.perfil && { perfil: f.perfil, perfilElegido: perfilPorId(f.perfil) }), ...(f.exhaustiva && { exhaustiva: true }), ...(f.preguntar && { preguntar: true }), ...(f.todo && { todo: true }),
  }
}

const cargarVolcado = (archivo: string): Volcado => {
  const v = leerJson<Volcado>(archivo)
  if (v.esquema !== 1 || !v.registros) throw new Aviso(`${archivo} no es un volcado del laboratorio`)
  return v
}
function ultimoVolcado(o: Opciones): string {
  const candidatos = (existsSync(o.carpeta) ? readdirSync(o.carpeta) : []).flatMap((d) => {
    const dir = join(o.carpeta, d)
    if (d.endsWith('-limpio') || !statSync(dir).isDirectory()) return []
    return readdirSync(dir).filter((x) => /volcado.*\.json$/.test(x)).map((x) => join(dir, x))
  }).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  if (!candidatos[0]) throw new Aviso('No hay ningún volcado. Haz uno con «pnpm lab volcar».')
  return candidatos[0]
}
const total = (v: Volcado) => Object.values(v.registros).reduce((a, r) => a + Object.keys(r).length, 0)
const reg = (funcion: number, direccion: number) => `${funcion}:${direccion}`

const ORDENES: Record<string, (o: Opciones) => Promise<number>> = {
  async puertos() {
    const puertos = listarPuertos(), modem = modemManagerActivo()
    c.resultado({ puertos, modemManagerActivo: modem, problema: puertos.length ? null : porQueNoAparece() })
    if (!puertos.length) c.mal(porQueNoAparece() ?? 'No hay ningún adaptador USB-RS485 enchufado.')
    for (const p of puertos) {
      if (p.permiso) c.bien(`${p.ruta}  ${p.chip}`)
      else { c.mal(`${p.ruta}  ${p.chip}: sin permiso`); comoDarPermiso(p).forEach((l) => c.di('  ' + l)) }
    }
    if (modem) c.ojo(`ModemManager está activo y puede escribir en el puerto. Páralo: ${PARAR_MODEM_MANAGER}`)
    return puertos.some((p) => p.permiso) ? 0 : 1
  },

  async buscar(o) { return localizar(o, false) },
  async identificar(o) { return localizar(o, true) },

  async leer(o) {
    if (bluetoothDe(o.puerto)) return contacto(o, (texto) => decide(o, texto))
    const x = await conectar(o, 'leer')
    try {
      if (!x.perfil) throw new Aviso('No conozco este equipo. Usa «volcar», o elige un perfil con --perfil.')
      const v = await new LectorPerfil(x.maestro, x.perfil, x.id).leer('rapida', 'lenta', 'unica', ...(f.todo ? ['profunda' as const] : []))
      if (!v.huboRespuesta) throw new Aviso('No contesta. Si cambió algo, repite «pnpm lab identificar --exhaustiva».', 2)
      if (mapaDudoso(x.perfil)) c.ojo(x.perfil.notas[0] ?? 'Mapa sin confirmar.')
      mostrarValores(c, x.perfil, v, f.todo ?? false)
      const descifrado = x.grabacion.replace(/\.jsonl$/, '-descifrado.json')
      guardarJson(descifrado, { ts: new Date().toISOString(), ...resumenLectura(x.perfil, v) })
      c.di(`Guardado: ${x.grabacion} (crudo) y ${descifrado}`)
      c.resultado(resumenLectura(x.perfil, v))
      return 0
    } finally { await x.cerrar() }
  },

  async volcar(o) {
    const x = await conectar(o, 'volcar')
    const rangos = sinVedados(f.rango?.map(leerRango) ?? (x.perfil ? rangosDe(x.perfil) : RANGOS_DESCONOCIDO), x.perfil)
    const archivo = f.salida ? ruta(f.salida) : join(o.carpeta, 'sueltas', `${marcaTiempo()}-volcado.json`)
    const v = nuevoVolcado(x)
    try {
      await volcar(x.maestro, v, rangos, {
        maxRegistros: x.perfil?.comunicacion.maxRegistros ?? 40, conocidas: new Set(nombres(x.perfil).keys()), senal: o.senal, prisa: !x.perfil, ...(x.perfil && !f.rango && { primero: planificar(x.perfil, x.perfil.registros) }),
        alAvanzar: (_, h, t) => { guardarJson(archivo, v); c.progreso(`Volcando ${Math.round((h / t) * 100)} % · ${total(v)} registros`) },
      })
    } catch (e) { if (!o.senal.aborted) throw e } finally { guardarJson(archivo, v); await x.cerrar() }
    c.bien(`${total(v)} registros en ${archivo}`)
    if (v.huecos.length) c.di(`  Huecos: ${v.huecos.slice(0, 8).map((h) => `${reg(h.funcion, h.desde)}-${h.hasta} (${h.motivo})`).join(', ')}${v.huecos.length > 8 ? '…' : ''}`)
    c.resultado({ archivo, ...v })
    return total(v) ? 0 : 2
  },

  async vigilar(o) {
    const x = await conectar(o, 'vigilar')
    const n = nombres(x.perfil), archivo = join(o.carpeta, 'sueltas', `${marcaTiempo()}-cambios.jsonl`)
    mkdirSync(join(o.carpeta, 'sueltas'), { recursive: true, mode: 0o700 })
    try {
      let tramos = f.rango && sinVedados(f.rango.map(leerRango), x.perfil).flatMap((r) => Array.from({ length: Math.ceil((r.hasta - r.desde + 1) / 40) }, (_, i) => ({ funcion: r.funcion, direccion: r.desde + i * 40, cantidad: Math.min(40, r.hasta - r.desde - i * 40 + 1) })))
      if (!tramos) {
        const v = await volcar(x.maestro, nuevoVolcado(x), sinVedados(x.perfil ? rangosDe(x.perfil) : RANGOS_DESCONOCIDO, x.perfil), { maxRegistros: x.perfil?.comunicacion.maxRegistros ?? 40, senal: o.senal, alAvanzar: (_, h, t) => c.progreso(`Viendo qué contesta: ${Math.round((h / t) * 100)} %`) })
        tramos = tramosVivos(v, x.perfil, 40)
      }
      const s = await vigilar(x.maestro, x.id, tramos, (entero(f.segundos, '--segundos', 1, 86400) ?? 60) * 1000, o.senal, (k) => {
        appendFileSync(archivo, JSON.stringify(k) + '\n', { mode: 0o600 })
        c.di(`${k.ts.slice(11, 19)}  ${reg(k.funcion, k.direccion).padEnd(8)} ${k.de} → ${k.a}  ${n.get(`${k.funcion}:${k.direccion}`) ?? ''}`)
      })
      const mov = s.filter((y) => y.cambios).sort((a, b) => b.max - b.min - (a.max - a.min))
      c.titulo(`${mov.length} de ${s.length} registros cambiaron`)
      c.tabla(mov.map((y) => [reg(y.funcion, y.direccion), `${y.min}–${y.max}`, `Δ ${y.max - y.min}`, `${y.cambios} cambios`, n.get(`${y.funcion}:${y.direccion}`) ?? 'sin documentar']))
      c.resultado({ archivo, registros: s.map((y) => ({ ...y, clave: n.get(`${y.funcion}:${y.direccion}`) ?? null })) })
      return 0
    } finally { await x.cerrar() }
  },

  async escuchar(o) {
    const destino = elegirDestino(o), segundos = entero(f.segundos, '--segundos', 1, 86400) ?? (o.perfil ? 300 : 60)
    if (esDeRed(destino)) throw new Aviso('Por red no hay nada que oír: cada conexión es de uno solo.')
    const g = grabadorSuelto(o, 'escuchar'), t0 = Date.now()
    c.di('Solo recibo: no sale ni un byte por el cable.')
    if (modemManagerActivo()) c.ojo(`ModemManager sí puede escribir en el puerto. Páralo antes: ${PARAR_MODEM_MANAGER}`)
    try {
      const r = await escuchar(destino, {
        segundos, grabador: g, senal: o.senal, c, alOir: (t) => c.di(`${new Date().toISOString().slice(11, 23)}  ${t.texto}`),
        ...(o.perfilElegido && { perfil: o.perfilElegido }), ...(o.baudios && { ajustes: { baudios: o.baudios, paridad: o.paridad ?? 'N', bitsParada: 1 as const } }),
      }).catch((e: unknown) => { throw explicarApertura(e, destino) })
      const que = veredicto(r), oidos = Math.round((Date.now() - t0) / 1000)
      anotarEscucha(o, { destino, ts: new Date().toISOString(), segundos: oidos, ajustes: r.ajustes, veredicto: que })
      c.titulo({ ocupado: `HAY ALGUIEN HABLANDO, a ${r.ajustes ? textoAjustes(r.ajustes) : ''}`, ruido: `HAY SEÑAL, pero no se entiende: ${r.bytes} bytes sin ninguna trama conocida`, silencio: `SILENCIO durante ${oidos} s` }[que])
      if (r.lecturas.length) c.tabla(r.lecturas.slice(0, 40).map((l) => [`ID ${l.id}`, `${l.funcion}:${l.direccion}`, `0x${l.direccion.toString(16).toUpperCase()}`, `× ${l.cantidad}`, `${l.veces} ${l.veces === 1 ? 'vez' : 'veces'}`, l.cadaMs ? `cada ${(l.cadaMs / 1000).toFixed(1)} s` : '', l.rechazo ?? (l.contestadas ? '' : 'sin respuesta')]))
      if (r.escrituras) c.ojo(`${r.escrituras} órdenes de escritura de otro equipo. No son nuestras.`)
      const v = r.volcado
      const perfil = o.perfilElegido ?? r.perfil
      if (r.perfil) c.bien(`Por lo oído, el equipo parece ${r.perfil.marca} ${r.perfil.familia}.`)
      const cruce = v && perfil ? await valoresDe(v, perfil) : null
      if (cruce) {
        c.bien(`${cruce.conocidos} de los ${cruce.total} registros oídos están en el mapa ${perfil!.id}.`)
        if (cruce.conocidos) { if (mapaDudoso(perfil!)) c.ojo(perfil!.notas[0]!); mostrarValores(c, perfil!, cruce.vuelta, f.todo ?? false) }
      }
      if (cruce) guardarJson(g.archivo.replace(/\.jsonl$/, '-descifrado.json'), { ts: v!.ts, lecturas: r.lecturas, ...resumenLectura(perfil!, cruce.vuelta) })
      if (v) { const a = g.archivo.replace(/\.jsonl$/, '-volcado.json'); guardarJson(a, { ...v, perfil: perfil?.id ?? null }); c.bien(`Registros oídos en ${a}`) }
      if (que === 'ocupado') c.di('No preguntes por este cable: se mezclarían las respuestas.')
      if (que === 'ruido') c.di('Hay señal. Prueba a cambiar A y B entre sí, o con otra velocidad (--baudios 19200).')
      if (que === 'silencio' && o.perfil && PRIMER_CONTACTO[o.perfil]) c.di(oidos < MINIMO_ESCUCHA ? `Es poco rato: escucha al menos ${MINIMO_ESCUCHA} s antes de preguntar.` : `Si decides preguntar: pnpm lab contacto --perfil ${o.perfil}`)
      c.di(`Grabación: ${g.archivo}`)
      const { 'identidad.serie': serie, ...valores } = cruce?.vuelta.valores ?? {}
      c.resultado({
        archivo: g.archivo, veredicto: que, segundos: oidos, ajustes: r.ajustes, bytes: r.bytes, tramas: r.tramas, sinReconocer: r.sinReconocer, escrituras: r.escrituras, sueltas: r.sueltas, lecturas: r.lecturas, resumen: r.resumen, perfil: r.perfil?.id ?? null,
        ...(cruce && { mapa: perfil!.id, conocidos: cruce.conocidos, oidos: cruce.total, valores: { ...valores, ...(typeof serie === 'string' && { 'identidad.serie': taparSerie(serie) }) } }),
      })
      // El silencio es un buen resultado, no un error.
      return que === 'ruido' ? 2 : 0
    } finally { g.cerrar() }
  },

  async contacto(o) {
    if (!bluetoothDe(o.puerto) && modemManagerActivo()) throw new Aviso(`ModemManager puede escribir en el puerto. Páralo antes: ${PARAR_MODEM_MANAGER}`)
    return contacto(o, (texto) => decide(o, texto))
  },

  async recorrer(o) { return ordenRecorrer(o, resto, entero(f.segundos, '--segundos', 5, 60) ?? 55, (texto) => decide(o, texto)) },

  async mirar(o) {
    const m = await mirarBluetooth({ ...bluetoothDe(o.puerto), senal: o.senal, alPaso: (t) => c.di(`  ${t}…`) })
    for (const s of m.servicios) { c.titulo(s.uuid); c.tabla(s.caracteristicas.map((x) => [x.uuid, x.permisos.join(', ')])) }
    const archivo = join(o.carpeta, 'sueltas', `${marcaTiempo()}-mirar.json`)
    guardarJson(archivo, m)
    c.di(`\nSoltado. Guardado: ${archivo}`)
    c.resultado({ archivo, servicios: m.servicios, emparejado: m.emparejado })
    return 0
  },

  async adivinar(o) {
    // Admite parejas: "53.2 V" a.json "52.8 V" b.json. Sin archivo, usa el último volcado.
    const rondas: { texto: string; archivo?: string }[] = []
    for (const x of resto) {
      const u = rondas.at(-1)
      if (/\.json$/.test(x) && u && !u.archivo) u.archivo = ruta(x)
      else if (/^[a-zA-Z%°]{1,4}$/.test(x) && u && !u.archivo) u.texto += ' ' + x
      else rondas.push({ texto: x })
    }
    if (!rondas.length) throw new Aviso('Dime el número de la pantalla: pnpm lab adivinar "53.2 V"')
    let perfil = o.perfil ? perfilPorId(o.perfil) : null
    const p = cruzar(rondas.map((r) => {
      const v = cargarVolcado(r.archivo ??= ultimoVolcado(o))
      perfil ??= v.perfil ? perfilPorId(v.perfil) : null
      return adivinar(v, r.texto, perfil)
    }))
    c.di(`En ${rondas.map((r) => `${r.texto} (${r.archivo})`).join(' y ')}:`)
    if (!p.length) c.mal('Ningún registro encaja. Haz un volcado nuevo en el mismo momento en que miras la pantalla.')
    c.tabla(p.slice(0, 15).map((x) => [reg(x.funcion, x.direccion), x.formato, `× ${x.escala}${x.desplazamiento ? ` ${x.desplazamiento}` : ''}`, `= ${x.valor}`, x.clave ? `${x.clave}${x.documentado ? ' ✔' : ''}` : 'sin documentar']))
    if (p.length > 15) c.di(`  … y ${p.length - 15} más. Repite con otro volcado y otro valor para descartar.`)
    c.resultado(p)
    return p.length ? 0 : 2
  },

  async comparar(o) {
    if (resto.length !== 2) throw new Aviso('Hacen falta dos volcados: pnpm lab comparar a.json b.json')
    const [a, b] = resto.map((x) => cargarVolcado(ruta(x))) as [Volcado, Volcado]
    const id = o.perfil ?? a.perfil ?? b.perfil
    const d = comparar(a, b, id ? perfilPorId(id) : null)
    c.titulo(`${d.length} registros distintos`)
    c.tabla(d.map((x) => [reg(x.funcion, x.direccion), x.antes ?? '—', '→', x.despues ?? '—', x.antes !== null && x.despues !== null ? `Δ ${x.despues - x.antes}` : '', x.clave ?? 'sin documentar']))
    c.resultado(d)
    return 0
  },

  async crudo(o) {
    const funcion = entero(resto[0], 'función', 3, 4), direccion = entero(resto[1], 'dirección', 0, 65535), cantidad = entero(resto[2] ?? '1', 'cantidad', 1, 125)
    if (!funcion || direccion === undefined) throw new Aviso('Uso: pnpm lab crudo <3|4> <dirección> [cantidad]')
    const x = await conectar(o, 'crudo')
    try {
      const w = await x.maestro.leer({ id: x.id, funcion: funcion as Funcion, direccion, cantidad: cantidad! })
      const n = nombres(x.perfil)
      c.tabla(w.map((v, i) => [reg(funcion, direccion + i), v, v > 32767 ? v - 65536 : '', '0x' + v.toString(16).padStart(4, '0'), n.get(`${funcion}:${direccion + i}`) ?? '']))
      c.resultado({ funcion, direccion, valores: w })
      return 0
    } finally { await x.cerrar() }
  },

  async reproducir(o) {
    if (!resto[0]) throw new Aviso('Uso: pnpm lab reproducir <bus.jsonl | volcado.json>')
    const archivo = ruta(resto[0])
    const v = archivo.endsWith('.json') ? cargarVolcado(archivo) : null
    const abrir = v ? abridorVolcado({ ...v, dialecto: 'rtu', id: v.id || 1 }) : abridorGrabacion(leerGrabacion(archivo))
    const perfiles = o.perfil ? [perfilPorId(o.perfil)] : cargarPerfiles()
    const { hallazgo: h } = await buscar(abrir, { perfiles, exhaustiva: true, senal: o.senal, ...(v && { conocida: { ajustes: { baudios: v.baudios ?? 9600, paridad: (v.paridad ?? 'N') as 'N', bitsParada: 1 }, id: v.id || 1, dialecto: 'rtu' } }) })
    if (!h) throw new Aviso('En esta grabación no contesta nadie.', 2)
    c.bien(`${textoAjustes(h.ajustes)}, ID ${h.id}. ${h.explicacion}`)
    const perfil = o.perfil ? perfiles[0]! : h.perfil
    if (!perfil) { c.resultado({ perfil: null, explicacion: h.explicacion }); return 2 }
    const l = await new LectorPerfil(new Maestro(h.transporte, { dialecto: h.dialecto }), perfil, h.id).leer('rapida', 'lenta', 'unica', ...(f.todo ? ['profunda' as const] : []))
    mostrarValores(c, perfil, l, f.todo ?? false)
    c.resultado({ explicacion: h.explicacion, ...resumenLectura(perfil, l) })
    return 0
  },

  async anonimizar(o) {
    if (!resto[0]) throw new Aviso('Uso: pnpm lab anonimizar <carpeta o archivo>')
    const entrada = ruta(resto[0]).replace(/\/+$/, ''), esCarpeta = statSync(entrada, { throwIfNoEntry: false })?.isDirectory()
    if (esCarpeta === undefined) throw new Aviso(`No existe ${entrada}`)
    const archivos = esCarpeta ? readdirSync(entrada).map((x) => join(entrada, x)) : [entrada]
    const volcados = archivos.filter((x) => /(volcado|oido)[^/]*\.json$/.test(x)).map((x) => ({ x, v: cargarVolcado(x) }))
    const buses = archivos.filter((x) => x.endsWith('.jsonl') && !/cambios\.jsonl$/.test(x)).map((x) => ({ x, l: leerGrabacion(x) }))
    if (!volcados.length && !buses.length) throw new Aviso('Ahí no hay volcados ni grabaciones.')
    const imagen = new Map([...buses.flatMap(({ l }) => [...imagenDeGrabacion(l)]), ...volcados.flatMap(({ v }) => [...imagenDeVolcado(v)])])
    const id = o.perfil ?? volcados.find(({ v }) => v.perfil)?.v.perfil
    const s = registrosSensibles(imagen, id ? perfilPorId(id) : null)
    const limpios = [
      ...volcados.map(({ x, v }) => [x.split('/').at(-1)!, JSON.stringify(limpiarVolcado(v, s), null, 1) + '\n'] as const),
      ...buses.map(({ x, l }) => [x.split('/').at(-1)!, limpiarGrabacion(l, s).map((y) => JSON.stringify(y)).join('\n') + '\n'] as const),
    ]
    limpios.forEach(([, t]) => comprobarLimpio(t, textosOriginales(imagen, s)))
    const salida = f.salida ? ruta(f.salida) : esCarpeta ? `${entrada}-limpio` : resolve(entrada, '..', 'limpio')
    mkdirSync(salida, { recursive: true })
    limpios.forEach(([n, t]) => writeFileSync(join(salida, n), t))
    c.bien(`${limpios.length} archivos limpios en ${salida} (${s.size} registros tapados)`)
    c.di('  No se copian identificacion.json ni resumen.txt. Dale un vistazo antes de compartirlo.')
    if (!id) c.ojo('Sin perfil conocido, solo se tapó lo que parece texto. Un número de serie numérico podría seguir ahí.')
    c.resultado({ salida, archivos: limpios.map(([n]) => n), tapados: [...s.keys()] })
    return 0
  },
}

async function localizar(o: Opciones, detalle: boolean): Promise<number> {
  const destino = elegirDestino(o), g = grabadorSuelto(o, detalle ? 'identificar' : 'buscar')
  const b = await buscarInversor(o, destino, g, detalle ? {} : { reconocer: false })
  const h = b.hallazgo
  await h?.transporte.cerrar()
  g.cerrar()
  c.resultado({
    encontrado: Boolean(h), probadas: b.probadas, pistas: b.pistas, grabacion: g.archivo,
    ...(h && { ajustes: h.ajustes, id: h.id, dialecto: h.dialecto, perfil: h.perfil?.id ?? null, explicacion: h.explicacion, puntajes: h.puntajes.map((p) => ({ perfil: p.perfil.id, puntos: p.puntos, umbral: p.perfil.identificacion.umbral, razones: p.razones })) }),
  })
  if (!h) { c.mal(`No contesta nadie (${b.probadas} combinaciones).`); causas(b).forEach((x, i) => c.di(`  ${i + 1}. ${x}`)); return 2 }
  c.bien(`Contesta ${lugar(destino, h)}.`)
  if (!detalle) { c.di('  Para saber qué es: pnpm lab identificar'); return 0 }
  recordar(o, destino, h, join(o.carpeta, 'sueltas'))
  ;(h.perfil ? c.bien : c.ojo).call(c, h.explicacion)
  if (h.perfil && mapaDudoso(h.perfil)) c.ojo(h.perfil.notas[0]!)
  for (const p of h.puntajes) {
    c.di(`\n  ${p.perfil.id}: ${p.puntos} de ${p.perfil.identificacion.umbral}`)
    c.tabla(p.razones.map((r) => [r.cumple ? '  ✔' : '  ·', r.puntos > 0 ? `+${r.puntos}` : r.puntos, r.descripcion, r.visto]))
  }
  return h.perfil ? 0 : 2
}

try {
  if (f.ayuda || f.help || orden === 'ayuda') { console.log(AYUDA); process.exit(0) }
  const o = opciones()
  if (orden && !ORDENES[orden]) throw new Aviso(`No conozco la orden «${orden}».\n\n${AYUDA}`)
  process.exitCode = orden ? await ORDENES[orden]!(o) : await guiado(o, entero(f.segundos, '--segundos', 1, 86400) ?? 90)
} catch (e) {
  if (corte.signal.aborted) process.exitCode = 130
  else {
    c.mal(e instanceof Error ? (e instanceof Aviso || process.env.DEBUG === undefined ? e.message : e.stack!) : String(e))
    c.resultado({ error: e instanceof Error ? e.message : String(e) })
    process.exitCode = e instanceof Aviso ? e.codigo : 1
  }
}
