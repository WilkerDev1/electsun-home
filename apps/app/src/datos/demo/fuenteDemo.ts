import type { NombreRuta, Salida } from '@electsun/contratos'
import { Api, RUTAS } from '@electsun/contratos'
import { alturaEn, diaLocal, jornadaDe, minutoLocal } from '@/reloj/sol'
import { ErrorDatos, type Aviso, type Fuente, type Peticion } from '../fuente'
import { escenaDemo, estadoDemo, horaFijada, sistemaDemo, type EstadoDemo } from './escenario'
import { simular, type Dia } from './planta'
import { componentes, indice } from './salud'
import { contactoDe, SEMILLAS, uuid, type Semilla } from './semillas'
import { servicios } from './servicios'
import { descansa, hastaCuando, sinDatos, situar, textoAlerta } from './situacion'

const arranque = Date.now()
export type Manejo = { [N in NombreRuta]: (p: Peticion<N>) => Salida<N> | Promise<Salida<N>> }
/** Lo que comparten las rutas de la demostración. */
export interface Mundo {
  usuario: () => Api.Usuario | null
  semilla: (id?: string) => Semilla
  ahora: (s?: Semilla) => number
  resumen: (s: Semilla) => Api.SistemaResumen
  sistema: (s: Semilla) => Api.Sistema
  lectura: (s: Semilla) => Api.Lectura | null
  alertas: (s: Semilla) => Api.Alerta[]
  averias: Map<string, { motivo: string; desde: string }>
  monitoreo: Map<string, Api.Monitoreo | null>
  nuevas: Semilla[]
}

/** Fuente en memoria con los mismos tipos que la API y todas sus rutas. Todo lo que devuelve va marcado como emulado. */
export function fuenteDemo({ espera = 1 }: { /** Cuánto dura la red fingida: 0 en las pruebas. */ espera?: number } = {}): Fuente {
  let usuario: Api.Usuario | null = null
  const escenas = new Map<string, Api.Escena>(), averias: Mundo['averias'] = new Map(), monitoreo: Mundo['monitoreo'] = new Map(), nuevas: Semilla[] = []
  const estado: EstadoDemo = estadoDemo()
  const todas = () => [...nuevas, ...SEMILLAS]
  // Los sistemas del técnico tienen su propia situación fija; los del cliente, la que se pida en la dirección.
  const estadoDe = (s: Semilla): EstadoDemo => (monitoreo.get(s.sistema.id) ? 'normal' : monitoreo.has(s.sistema.id) || s.sistema.id === uuid(106) || nuevas.includes(s) ? 'sin_monitoreo' : s.suyo ? estado : s.sistema.id === uuid(107) ? 'falla' : s.sistema.id === uuid(105) ? 'sin_conexion' : 'normal')

  const forzada = Api.Escena.safeParse(escenaDemo()).data
  const escenaDe = (s: Semilla) => escenas.get(s.sistema.id) ?? forzada ?? s.sistema.escena
  const semilla = (id?: string) => { const s = todas().find((x) => x.sistema.id === id); if (!s) throw new ErrorDatos(404, 'no_existe', 'No existe.'); return s }
  const ahora = (s: Semilla = SEMILLAS[0]!) => {
    const f = horaFijada(), real = Date.now()
    return f === null ? real : jornadaDe(diaLocal(arranque, s.sistema.zonaHoraria), s.sistema).inicio + f * 60_000 + (real - arranque)
  }

  const memoria = new Map<string, Dia>()
  function hoy(s: Semilla) {
    const e = estadoDe(s), ms = ahora(s), dia = diaLocal(ms, s.sistema.zonaHoraria), j = jornadaDe(dia, s.sistema), min = minutoLocal(ms, s.sistema.zonaHoraria)
    const tramo = Math.floor(min / 5) * 5, escena = escenaDe(s), clave = `${s.sistema.id}/${dia}/${tramo}/${e}/${escena}`
    const apagon: [number, number] | undefined = e === 'apagon' && s.planta.tipo !== 'aislado' ? [min - 47, 1441] : undefined
    // Se calló con sol (10:40 a más tardar): si no, de noche no se sabría si calla o si descansa.
    const corte = e === 'sin_conexion' ? Math.max(0, Math.min(min - 200, 640)) : undefined
    let d = memoria.get(clave)
    if (!d) memoria.set(clave, d = simular(s.planta, j, s.sistema, tramo, { apagon, corte, escena }))
    // Sin batería y sin sol, el inversor se apaga: no es una avería ni faltan datos.
    const dormido = e === 'normal' && s.planta.tipo === 'inyeccion' && alturaEn(j, min, s.sistema) < 0
    return { e, d, j, min, ms, apagon, corte, dormido }
  }
  /** La última lectura con sol: la de esta tarde o, de madrugada, la de ayer. */
  function ultimaConSol(s: Semilla): Api.Punto | undefined {
    const { d, j, min } = hoy(s), conSol = (dia: Dia, x: typeof j) => [...dia.puntos].reverse().find((p) => p.carga !== null && alturaEn(x, (Date.parse(p.ts) - x.inicio) / 60_000, s.sistema) >= 0)
    if (min > 720) return conSol(d, j)
    const ayer = jornadaDe(diaLocal(j.inicio - 43_200_000, s.sistema.zonaHoraria), s.sistema)
    return conSol(simular(s.planta, ayer, s.sistema, 1435), ayer)
  }

  function lectura(s: Semilla): Api.Lectura | null {
    const { e, d, j, ms, corte, apagon, dormido } = hoy(s)
    if (e === 'sin_monitoreo') return null
    const u = dormido ? ultimaConSol(s) : [...d.puntos].reverse().find((p) => p.carga !== null || p.situacion)
    if (!u) return null
    const viva = corte === undefined && !dormido, seg = Math.floor(ms / 4000), valores: Api.Lectura['valores'] = {}, fallidas: string[] = []
    if (u.carga === null) fallidas.push('pv.potencia', 'carga.potencia', 'red.potencia')
    else {
      const tiembla = (w: number | null, k: number) => (w === null ? null : viva && w ? Math.round(w * (1 + 0.012 * Math.sin(seg * 1.7 + k))) : w)
      const pv = tiembla(u.pv, 1)!, bat = tiembla(u.bateria, 2)
      Object.assign(valores, { 'pv.potencia': pv, 'inversor.estado': e === 'falla' ? 'falla' : apagon ? 'respaldo' : s.planta.tipo === 'aislado' ? 'aislado' : (bat ?? 0) < 0 ? 'cargando' : 'en_red', 'inversor.temperatura': 47.2, 'red.tension': apagon ? 0 : 238.4, 'red.frecuencia': apagon ? 0 : 60 })
      if (bat !== null) Object.assign(valores, { 'bateria.potencia': bat, 'bateria.soc': Math.round(u.soc!), 'bateria.soh': 98, 'bateria.tension': 53.1, 'bateria.temperatura': 31.5, 'bateria.ciclos': 412 })
      if (s.planta.generador) Object.assign(valores, { 'generador.potencia': 0, 'generador.tension': 0 })
      // La falla viaja en la lectura: la ficha, todas las lecturas y el escaneo leen lo mismo.
      if (e === 'falla') valores['falla.1'] = 'E08'
      // Las cuatro cifras cuadran siempre: la calle, o la casa si no hay calle, absorbe el temblor.
      if (s.planta.tipo === 'aislado' || apagon) { valores['carga.potencia'] = Math.max(0, pv + (bat ?? 0)); if (s.planta.tipo !== 'aislado') valores['red.potencia'] = 0 }
      else { valores['carga.potencia'] = u.carga; valores['red.potencia'] = u.carga - pv - (bat ?? 0) }
      for (const [k, v] of [['pv', d.totales.pv], ['carga', d.totales.carga], ['importada', d.totales.importada], ['exportada', d.totales.exportada]] as const) if (v !== null) valores[`energia.hoy.${k}`] = Math.round(v * 10) / 10
      valores['energia.total.pv'] = Math.round(s.planta.kwp * 1410 * 1.8)
      // Cada MPPT lleva la parte que le toca por sus paneles: unos 39 V por panel de día y nada de noche.
      const paneles = s.sistema.strings.reduce((a, q) => a + q.enSerie, 0)
      for (const mppt of new Set(s.sistema.strings.map((q) => q.mppt))) {
        const suyos = s.sistema.strings.filter((q) => q.mppt === mppt), w = Math.round((pv * suyos.reduce((a, q) => a + q.enSerie, 0)) / paneles)
        const v = w > 0 ? Math.round((39.2 - mppt * 0.3) * suyos[0]!.enSerie * 10) / 10 : 0
        Object.assign(valores, { [`pv.${mppt}.potencia`]: w, [`pv.${mppt}.tension`]: v, [`pv.${mppt}.corriente`]: v ? Math.round((w / v) * 100) / 100 : 0 })
      }
    }
    return { ts: viva ? new Date(ms).toISOString() : new Date(dormido ? Date.parse(u.ts) : Math.max(j.inicio, Date.parse(u.ts))).toISOString(), origen: 'emulado', valores, fallidas, antigua: !viva }
  }

  const ID = { apagon: uuid(9001), conexion: uuid(9002), falla: uuid(9004), baja: uuid(9005) }
  function situacion(s: Semilla): Api.Situacion {
    const { e, d, apagon, min, dormido } = hoy(s), l = lectura(s), con = s.planta.bateriaKwh > 0
    if (e === 'sin_monitoreo') return sinDatos('Tu sistema aún no está conectado', s.planta.tipo, con, null, 'El sistema aún no está conectado')
    if (!l) return sinDatos('Esperando los primeros datos', s.planta.tipo, con, null)
    if (dormido) return averias.has(s.sistema.id) ? { ...sinDatos('Tu sistema está averiado. Ya lo sabemos', s.planta.tipo, con, null, 'El sistema está averiado'), tono: 'urgente' } : descansa(s.planta.tipo, con)
    if (l.antigua) return sinDatos(`Sin datos desde${hastaCuando(1e-9, minutoLocal(Date.parse(l.ts), s.sistema.zonaHoraria)).replace(' hasta', '')}`, s.planta.tipo, con, ID.conexion)
    const n = (k: string) => { const v = l.valores[k]; return typeof v === 'number' ? v : null }
    return situar({ pv: n('pv.potencia'), carga: n('carga.potencia'), red: n('red.potencia'), bateria: n('bateria.potencia'), soc: n('bateria.soc') },
      { tipo: s.planta.tipo, sinLuz: !!apagon, bateriaKwh: s.planta.bateriaKwh, nube: d.nubes.at(-1) ?? null, minuto: min, escena: escenaDe(s), falla: e === 'falla', averiado: averias.has(s.sistema.id), alertas: ID })
  }

  function alertas(s: Semilla): Api.Alerta[] {
    const { e, ms, apagon, j, min } = hoy(s), a: Api.Alerta[] = [], q = situacion(s), tecnico = usuario?.rol !== 'cliente', escena = escenaDe(s)
    // Los textos son los del servidor: al cliente, además, qué hacer; en el campo, lo que pasa y el código.
    const una = (id: string, asunto: Api.Asunto, gravedad: Api.Alerta['gravedad'], clase: string, codigo: string, desde: number, dato: string, hasta: number | null = null): Api.Alerta =>
      ({ id, codigo, asunto, gravedad, ...textoAlerta({ asunto, gravedad, clase, codigo }, escena, hasta === null ? { s: q, minuto: min } : undefined, tecnico)!, tecnico: tecnico ? dato : null, desde: new Date(desde).toISOString(), hasta: hasta === null ? null : new Date(hasta).toISOString() })
    if (e === 'falla') a.push(una(ID.falla, 'falla_equipo', 'critica', 'equipo', 'falla.E08', ms - 26 * 60_000, 'E08: Falla de aislamiento'))
    if (q.alertaId === ID.baja) a.push(una(ID.baja, 'bateria_baja', 'aviso', 'bateria', 'bateria_baja', ms - 20 * 60_000, `bateria.soc = ${lectura(s)?.valores['bateria.soc']} (umbral 20)`))
    if (apagon) a.push(una(ID.apagon, 'apagon', 'info', 'red', 'red.apagon', j.inicio + apagon[0] * 60_000, 'red.tension = 0'))
    if (e === 'sin_conexion') a.push(una(ID.conexion, 'sin_conexion', 'aviso', 'comunicacion', 'sin_comunicacion', Date.parse(lectura(s)?.ts ?? new Date(ms).toISOString()), `Sin telemetría desde ${lectura(s)?.ts ?? new Date(ms).toISOString()}`))
    a.push(una(uuid(9003), 'voltaje_calle', 'info', 'red', 'red.voltaje', ms - 3 * 86_400_000, 'red.tension = 96', ms - 3 * 86_400_000 + 720_000))
    return a
  }

  const salud = (s: Semilla): Api.Salud => {
    const { e, ms, j } = hoy(s), sin = e === 'sin_monitoreo', falla = e === 'falla', rota = averias.get(s.sistema.id), q = situacion(s)
    const de = { nota: s.salud, conBateria: !!s.planta.bateriaKwh, sinDatos: sin }
    const normal = indice(componentes({ ...de, peor: null }), false).puntaje
    let total = indice(componentes({ ...de, peor: falla ? 'critica' : null }), falla)
    // El resumen no puede decir «todo en orden» mientras la situación de ahora dice otra cosa.
    if (rota) total = { ...total, puntaje: total.puntaje === null ? null : Math.min(total.puntaje, 74), estado: 'averiado', resumen: `Marcado como averiado: ${rota.motivo || 'sin motivo anotado'}` }
    else if (q.tono === 'urgente' || q.tono === 'aviso') total = { ...total, estado: q.tono === 'urgente' ? 'revisar' : total.estado === 'bien' ? 'atencion' : total.estado, resumen: usuario?.rol === 'cliente' ? q.frase : q.fraseCampo }
    const punto = (fecha: string, puntaje: number) => ({ fecha, puntaje: Math.min(100, Math.max(0, puntaje)) })
    return {
      ...total,
      calculada: lectura(s)?.ts ?? new Date(ms).toISOString(), ultimaVisita: { visitaId: uuid(501), fecha: '2026-09-18', puntaje: 92, parcial: false, concluyente: true },
      // Lo de hoy se ve hoy: una falla reciente no cambia los meses de atrás.
      historial: normal === null || total.puntaje === null ? [] : [...['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01'].map((fecha, i) => punto(fecha, normal + [-4, -5, -2, 1, 0][i]!)), punto(j.dia, total.puntaje)],
    }
  }

  const resumen = (s: Semilla): Api.SistemaResumen => {
    const x = s.sistema, l = lectura(s), e = estadoDe(s)
    return {
      id: x.id, nombre: x.nombre, tipo: x.tipo, escena: escenaDe(s), sector: x.sector, potenciaKwp: x.potenciaKwp, salud: salud(s).puntaje,
      alertasActivas: alertas(s).filter((a) => !a.hasta).length, situacion: situacion(s), averiado: averias.get(x.id) ?? null, cliente: usuario?.rol === 'cliente' ? null : s.cliente,
      monitoreo: monitoreo.get(x.id) ?? (e === 'sin_monitoreo' ? null : { linkId: 'EL-DEMO-0001', enLinea: e !== 'sin_conexion', origen: 'emulado', metodo: 'qr', inversorDetectado: x.equipos.find((q) => q.tipo === 'inversor')?.modelo ?? null, ultimaLectura: l?.ts ?? null }),
    }
  }
  // El contacto es del campo, y la tarifa es dinero: al cliente no le llega el primero ni al técnico la segunda.
  const sistema = (s: Semilla): Api.Sistema => ({ ...s.sistema, ...resumen(s), contacto: usuario?.rol === 'cliente' ? null : contactoDe(s), tarifaKwh: usuario?.rol === 'tecnico' ? null : s.sistema.tarifaKwh })

  function historia(s: Semilla, periodo: Api.Periodo, fecha?: string): Api.Historia {
    const { e, d, j, ms } = hoy(s), zona = s.sistema.zonaHoraria, sin = e === 'sin_monitoreo', origen = sin ? null : 'emulado' as const
    const vacio = { pv: null, carga: null, importada: null, exportada: null, cargaBateria: null, descargaBateria: null, autonomia: null, ahorroEstimado: null }
    const dia = fecha ?? j.dia
    if (periodo === 'dia') {
      const x = dia === j.dia ? d : dia < j.dia ? simular(s.planta, jornadaDe(dia, s.sistema), s.sistema, 1435, { escena: escenaDe(s) }) : null
      const ini = jornadaDe(dia, s.sistema).inicio, con = x?.puntos.filter((p) => p.carga !== null || p.situacion).length ?? 0
      return { periodo, origen, desde: new Date(ini).toISOString(), hasta: new Date(ini + 86_400_000).toISOString(), unidad: 'W', puntos: sin || !x ? [] : x.puntos, totales: sin || !x ? vacio : x.totales, origenConsumo: sin || !x ? null : x.origen, cobertura: sin || !x ? 0 : con / x.puntos.length }
    }
    const [a, m] = dia.split('-').map(Number) as [number, number, number], base = Date.parse(`${dia}T12:00:00Z`)
    const dias = periodo === 'semana' ? Array.from({ length: 7 }, (_, i) => diaLocal(base - ((new Date(base).getUTCDay() + 6) % 7 - i) * 86_400_000, 'UTC'))
      : periodo === 'mes' ? Array.from({ length: new Date(Date.UTC(a, m, 0)).getUTCDate() }, (_, i) => `${dia.slice(0, 8)}${String(i + 1).padStart(2, '0')}`)
      : Array.from({ length: 12 }, (_, i) => `${a}-${String(i + 1).padStart(2, '0')}-15`)
    const factor = periodo === 'anio' ? 30.4 : 1, limite = diaLocal(ms, zona)
    const xs = dias.map((k) => ({ k, x: sin || k > limite || k < '2025-03-14' ? null : k === limite ? d : simular(s.planta, jornadaDe(k, s.sistema), s.sistema, 1435) }))
    const suma = (f: (x: Dia) => number | null) => { const v = xs.flatMap(({ x }) => (x ? [f(x)] : [])).filter((q): q is number => q !== null); return v.length ? Math.round(v.reduce((p, q) => p + q, 0) * factor * 10) / 10 : null }
    const kwh = (v: number | null) => (v === null ? null : Math.round(v * factor * 10) / 10)
    const carga = suma((x) => x.totales.carga), red = suma((x) => x.origen.red)
    return {
      periodo, origen, desde: new Date(jornadaDe(dias[0]!, s.sistema).inicio).toISOString(), hasta: new Date(jornadaDe(dias.at(-1)!, s.sistema).inicio + 86_400_000).toISOString(), unidad: 'kWh',
      puntos: xs.map(({ k, x }) => {
        // Como el servidor: la calle y la batería van netas, y cada punto dice de dónde salió y cuánto faltó la luz.
        const neto = (a: number | null, b: number | null) => (a === null && b === null ? null : kwh((a ?? 0) - (b ?? 0))), t = x?.totales
        // El año enseña un día de muestra por mes; el apagón de hoy tiene que contar en el suyo.
        const suyo = periodo === 'anio' && x && k.slice(0, 7) === limite.slice(0, 7) ? d : x
        return {
          ts: new Date(jornadaDe(k, s.sistema).inicio).toISOString(), pv: kwh(t?.pv ?? null), carga: kwh(t?.carga ?? null), soc: null,
          red: t ? neto(t.importada, t.exportada) : null, bateria: t ? neto(t.descargaBateria, t.cargaBateria) : null,
          origen: x ? { solar: kwh(x.origen.solar)!, bateria: kwh(x.origen.bateria)!, red: kwh(x.origen.red)! } : null,
          sinLuzMin: suyo ? suyo.puntos.reduce((m, p) => m + (p.sinLuzMin ?? 0), 0) : null,
        }
      }),
      totales: { pv: suma((x) => x.totales.pv), carga, importada: suma((x) => x.totales.importada), exportada: suma((x) => x.totales.exportada), cargaBateria: suma((x) => x.totales.cargaBateria), descargaBateria: suma((x) => x.totales.descargaBateria), autonomia: carga && red !== null ? Math.round((1 - red / carga) * 100) / 100 : null, ahorroEstimado: carga && red !== null ? Math.round((carga - red) * 11.5) : null },
      origenConsumo: sin ? null : { solar: suma((x) => x.origen.solar) ?? 0, bateria: suma((x) => x.origen.bateria) ?? 0, red: red ?? 0 }, cobertura: sin ? 0 : 1,
    }
  }

  const mundo: Mundo = { usuario: () => usuario, semilla, ahora, resumen, sistema, lectura, alertas, averias, monitoreo, nuevas }
  const extra = servicios(mundo)
  const rutas: Manejo = {
    ...extra.rutas,
    entrarDemo: (p) => {
      const rol: Api.Rol = p.entrada!.rol
      usuario = { id: uuid(1), nombre: { cliente: 'Cliente de ejemplo', tecnico: 'Técnico de ejemplo', administrador: 'Administrador de ejemplo' }[rol], correo: `${rol}@example.com`, rol }
      return { token: `demo-${rol}`, vence: new Date(Date.now() + 30 * 86_400_000).toISOString(), usuario }
    },
    entrar: () => { throw new ErrorDatos(401, 'credenciales', 'Esta es la demostración: entra con uno de los botones de abajo.') },
    salir: () => { usuario = null; return null },
    // El enlace de un solo uso, inventado: solo sirve para ver el camino.
    crearAcceso: (p) => ({ enlace: `https://demo.example.com/acceso?c=demo-${semilla(p.id).sistema.id}`, vence: new Date(Date.now() + 72 * 3_600_000).toISOString() }),
    usarAcceso: (p) => {
      if (!p.entrada!.codigo.startsWith('demo-')) throw new ErrorDatos(410, 'enlace_vencido', 'Ese enlace ya no sirve. Pide uno nuevo.')
      return rutas.entrarDemo!({ entrada: { rol: 'cliente' } })
    },
    yo: () => { if (!usuario) throw new ErrorDatos(401, 'sin_sesion', 'Inicia sesión.'); return usuario },
    sistemas: () => {
      const t = sistemaDemo(), mios = usuario?.rol === 'cliente' ? todas().filter((s) => s.suyo) : todas()
      return mios.sort((a, b) => +(b.sistema.tipo === t) - +(a.sistema.tipo === t)).map(resumen)
    },
    sistema: (p) => sistema(semilla(p.id)),
    cambiarEscena: (p) => { escenas.set(p.id!, p.entrada!.escena); return resumen(semilla(p.id)) },
    ahora: (p) => lectura(semilla(p.id)),
    historia: (p) => historia(semilla(p.id), p.consulta!.periodo, p.consulta!.fecha),
    salud: (p) => salud(semilla(p.id)),
    alertas: (p) => alertas(semilla(p.id)).filter((a) => !p.consulta?.activas || !a.hasta),
  }

  const PUBLICAS: NombreRuta[] = ['entrarDemo', 'yo', 'salir', 'entrar', 'usarAcceso']
  return {
    demo: true,
    ponerToken(t) { const rol = t?.replace('demo-', '') as Api.Rol | undefined; if (!t) usuario = null; else if (rol && ['cliente', 'tecnico', 'administrador'].includes(rol)) void rutas.entrarDemo({ entrada: { rol } }) },
    // La demostración no tiene sesiones que venzan ni que cerrar.
    alVencer() {},
    async cerrarSesion() {},
    async pedir(nombre, p) {
      const cuenta = PUBLICAS.includes(nombre)
      if (estado === 'cargando' && !cuenta) return new Promise(() => {})
      await new Promise((r) => setTimeout(r, espera * (cuenta ? 120 : 260)))
      if ((estado === 'error' && !cuenta) || (typeof navigator !== 'undefined' && navigator.onLine === false)) throw new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.')
      // Como el servidor: cada ruta es de ciertos roles. Así un técnico nunca llega a un precio, ni en la demostración.
      const roles = RUTAS[nombre].roles
      if (roles !== 'publica' && usuario && !(roles as readonly Api.Rol[]).includes(usuario.rol)) throw new ErrorDatos(403, 'sin_permiso', 'No tienes permiso para esto.')
      return structuredClone(await (rutas[nombre] as (p: unknown) => unknown)(p ?? {})) as never
    },
    async subirFoto(id, f) {
      await new Promise((r) => setTimeout(r, espera * 500))
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.')
      return extra.subirFoto(id, f)
    },
    foto: (url) => ({ uri: url }),
    escuchar(id, alLlegar) {
      if (estado !== 'normal' && estado !== 'apagon' && estado !== 'falla') return () => {}
      const t = setInterval(() => { const s = semilla(id), l = lectura(s); if (l && !l.antigua) { alLlegar({ event: 'lectura', data: l } satisfies Aviso); alLlegar({ event: 'situacion', data: situacion(s) }) } }, 4000)
      return () => clearInterval(t)
    },
  }
}
