import type { Api, NombreRuta, Salida } from '@electsun/contratos'
import { diaLocal, jornadaDe, minutoLocal } from '@/reloj/sol'
import { horaDe } from '@/formato'
import { ErrorDatos, type Aviso, type Fuente, type Peticion } from '../fuente'
import { estadoDemo, horaFijada, sistemaDemo, type EstadoDemo } from './escenario'
import { simular, type Dia } from './planta'
import { SEMILLAS, uuid, type Semilla } from './semillas'

const arranque = Date.now()
const n = (v: number | string | undefined) => (typeof v === 'number' ? v : null)

/** Fuente en memoria con los mismos tipos que la API. Todo lo que devuelve va marcado como emulado. */
export function fuenteDemo(): Fuente {
  let usuario: Api.Usuario | null = null
  const escenas = new Map<string, Api.Escena>()
  const solicitudes: Api.Solicitud[] = []
  const estado: EstadoDemo = estadoDemo()

  const elegidas = () => { const s = sistemaDemo(); return [...SEMILLAS].sort((a, b) => +(b.sistema.tipo === s) - +(a.sistema.tipo === s)) }
  const semilla = (id?: string) => { const s = SEMILLAS.find((x) => x.sistema.id === id); if (!s) throw new ErrorDatos(404, 'no_existe', 'No existe.'); return s }
  const lugarDe = (s: Semilla) => s.sistema
  const ahora = (s: Semilla) => {
    const f = horaFijada(), real = Date.now()
    return f === null ? real : jornadaDe(diaLocal(arranque, s.sistema.zonaHoraria), lugarDe(s)).inicio + f * 60_000 + (real - arranque)
  }

  const memoria = new Map<string, Dia>()
  function hoy(s: Semilla) {
    const ms = ahora(s), dia = diaLocal(ms, s.sistema.zonaHoraria), j = jornadaDe(dia, lugarDe(s)), min = minutoLocal(ms, s.sistema.zonaHoraria)
    const tramo = Math.floor(min / 5) * 5, clave = `${s.sistema.id}/${dia}/${tramo}`
    const apagon: [number, number] | undefined = estado === 'apagon' ? [min - 47, 1441] : undefined
    const corte = estado === 'sin_conexion' ? Math.max(0, min - 200) : undefined
    let d = memoria.get(clave)
    if (!d) memoria.set(clave, d = simular(s.planta, j, lugarDe(s), tramo, { apagon, corte }))
    return { d, j, min, ms, apagon, corte }
  }

  function lectura(s: Semilla): Api.Lectura | null {
    if (estado === 'sin_monitoreo') return null
    const { d, j, ms, corte, apagon } = hoy(s)
    const u = [...d.puntos].reverse().find((p) => p.carga !== null)
    if (!u) return null
    const viva = corte === undefined, seg = Math.floor(ms / 4000)
    const tiembla = (w: number | null, k: number) => (w === null ? null : viva && w ? Math.round(w * (1 + 0.012 * Math.sin(seg * 1.7 + k))) : w)
    const pv = tiembla(u.pv, 1)!, bat = tiembla(u.bateria, 2), casa = u.carga!
    const valores: Api.Lectura['valores'] = { 'pv.potencia': pv, 'inversor.estado': apagon ? 'respaldo' : s.planta.tipo === 'aislado' ? 'aislado' : (bat ?? 0) < 0 ? 'cargando' : 'en_red' }
    if (bat !== null) Object.assign(valores, { 'bateria.potencia': bat, 'bateria.soc': Math.round(u.soc!), 'bateria.soh': 98 })
    // Las cuatro cifras cuadran siempre: la calle, o la casa si no hay calle, absorbe el temblor.
    if (s.planta.tipo === 'aislado' || apagon) { valores['carga.potencia'] = Math.max(0, pv + (bat ?? 0)); if (s.planta.tipo !== 'aislado') valores['red.potencia'] = 0 }
    else { valores['carga.potencia'] = casa; valores['red.potencia'] = casa - pv - (bat ?? 0) }
    for (const [k, v] of [['pv', d.totales.pv], ['carga', d.totales.carga], ['importada', d.totales.importada], ['exportada', d.totales.exportada]] as const) if (v !== null) valores[`energia.hoy.${k}`] = Math.round(v * 10) / 10
    const ts = viva ? new Date(ms).toISOString() : u.ts
    return { ts: viva ? ts : new Date(Math.max(j.inicio, Date.parse(u.ts))).toISOString(), origen: 'emulado', valores, fallidas: [], antigua: !viva }
  }

  function frase(s: Semilla): string {
    if (estado === 'sin_monitoreo') return 'Tu sistema aún no está conectado'
    const l = lectura(s)
    if (!l) return 'Esperando la primera lectura'
    if (l.antigua) return `Sin conexión desde las ${horaDe(minutoLocal(Date.parse(l.ts), s.sistema.zonaHoraria))}`
    const pv = n(l.valores['pv.potencia']) ?? 0, bat = n(l.valores['bateria.potencia']) ?? 0, red = n(l.valores['red.potencia']) ?? 0
    if (estado === 'apagon' && s.planta.tipo !== 'aislado') return !s.planta.bateriaKwh ? 'Se fue la luz. Los paneles esperan a que vuelva' : pv > bat ? 'Se fue la luz. Tu casa sigue con el sol' : 'Se fue la luz. Tu casa sigue con la batería'
    if (red < -150) return 'El sol cubre tu casa y sobra'
    if (bat < -150) return 'El sol cubre tu casa y carga la batería'
    if (bat > 150 && red < 150) return pv > 150 ? 'El sol y la batería mueven tu casa' : 'Tu casa va con la batería'
    if (pv > 150) return red < 150 ? 'Tu casa va con el sol' : 'Tu casa va con el sol y la calle'
    return red >= 50 ? 'Tu casa va con la luz de la calle' : 'Todo tranquilo'
  }

  function alertas(s: Semilla): Api.Alerta[] {
    const { ms, apagon, j } = hoy(s), a: Api.Alerta[] = []
    const una = (k: number, codigo: string, gravedad: Api.Alerta['gravedad'], titulo: string, detalle: string, accion: Api.Alerta['accion'], desde: number, hasta: number | null = null): Api.Alerta =>
      ({ id: uuid(9000 + k), codigo, gravedad, titulo, detalle, accion, tecnico: null, desde: new Date(desde).toISOString(), hasta: hasta === null ? null : new Date(hasta).toISOString() })
    if (apagon && s.planta.tipo !== 'aislado') a.push(una(1, 'red.sin_red', 'info', 'Se fue la luz', s.planta.bateriaKwh ? 'La batería mantiene la casa. No tienes que hacer nada.' : 'Los paneles arrancan solos cuando vuelva.', 'ninguna', j.inicio + apagon[0] * 60_000))
    if (estado === 'sin_conexion') a.push(una(2, 'sin_comunicacion', 'aviso', 'No nos llegan datos', 'Revisa el internet de la casa. Tu sistema puede seguir trabajando.', 'revisar_breaker', Date.parse(lectura(s)?.ts ?? new Date(ms).toISOString())))
    a.push(una(3, 'red.voltaje', 'info', 'El voltaje de la calle estuvo bajo', 'Duró 12 minutos. El inversor protegió la casa.', 'ninguna', ms - 3 * 86_400_000, ms - 3 * 86_400_000 + 720_000))
    return a
  }

  const salud = (s: Semilla): Api.Salud => {
    const sin = estado === 'sin_monitoreo', { ms } = hoy(s)
    const c = (clave: Api.Salud['componentes'][number]['clave'], etiqueta: string, peso: number, puntaje: number | null, explicacion: string) => ({ clave, etiqueta, peso, puntaje, explicacion })
    return {
      puntaje: sin ? null : 94, estado: sin ? 'desconocida' : 'bien', resumen: sin ? 'Falta conectar el monitoreo para calcularla' : 'Todo trabaja como debe',
      componentes: [
        c('produccion', 'Producción', 40, sin ? null : 96, sin ? 'Sin datos todavía' : 'Produce lo esperado para este mes'),
        c('equipos', 'Equipos', 25, sin ? null : 100, sin ? 'Sin datos todavía' : 'Sin fallas en 30 días'),
        ...(s.planta.bateriaKwh ? [c('bateria', 'Batería', 15, sin ? null : 98, sin ? 'Sin datos todavía' : 'Conserva el 98% de su capacidad')] : []),
        c('mantenimiento', 'Mantenimiento', 20, 82, 'Limpieza de paneles en enero'),
      ],
      calculada: new Date(ms).toISOString(), ultimaVisita: { visitaId: uuid(501), fecha: '2026-09-18', puntaje: 92, parcial: false, concluyente: true },
      historial: ['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'].map((fecha, i) => ({ fecha, puntaje: [88, 87, 91, 95, 95, 94][i]! })),
    }
  }

  const resumen = (s: Semilla): Api.SistemaResumen => {
    const x = s.sistema, l = lectura(s)
    return {
      id: x.id, nombre: x.nombre, tipo: x.tipo, escena: escenas.get(x.id) ?? x.escena, sector: x.sector, potenciaKwp: x.potenciaKwp, salud: salud(s).puntaje,
      alertasActivas: alertas(s).filter((a) => !a.hasta).length, frase: frase(s), cliente: usuario?.rol === 'cliente' ? null : `Cliente de ejemplo ${SEMILLAS.indexOf(s) + 1}`,
      monitoreo: estado === 'sin_monitoreo' ? null : { linkId: 'EL-DEMO-0001', enLinea: estado !== 'sin_conexion', origen: 'emulado', metodo: 'qr', inversorDetectado: x.equipos.find((e) => e.tipo === 'inversor')?.modelo ?? null, ultimaLectura: l?.ts ?? null },
    }
  }

  function historia(s: Semilla, periodo: Api.Periodo, fecha?: string): Api.Historia {
    const { d, j, ms } = hoy(s), zona = s.sistema.zonaHoraria, sin = estado === 'sin_monitoreo'
    const vacio = { pv: null, carga: null, importada: null, exportada: null, cargaBateria: null, descargaBateria: null, autonomia: null, ahorroEstimado: null }
    const dia = fecha ?? j.dia
    if (periodo === 'dia') {
      const x = dia === j.dia ? d : dia < j.dia ? simular(s.planta, jornadaDe(dia, lugarDe(s)), lugarDe(s), 1435) : null
      const ini = jornadaDe(dia, lugarDe(s)).inicio
      return { periodo, desde: new Date(ini).toISOString(), hasta: new Date(ini + 86_400_000).toISOString(), unidad: 'W', puntos: sin || !x ? [] : x.puntos, totales: sin || !x ? vacio : x.totales, origenConsumo: sin || !x ? null : x.origen, cobertura: sin || !x ? 0 : x.puntos.filter((p) => p.carga !== null).length / x.puntos.length }
    }
    const [a, m] = dia.split('-').map(Number) as [number, number, number], base = Date.parse(`${dia}T12:00:00Z`)
    const dias = periodo === 'semana' ? Array.from({ length: 7 }, (_, i) => diaLocal(base - ((new Date(base).getUTCDay() + 6) % 7 - i) * 86_400_000, 'UTC'))
      : periodo === 'mes' ? Array.from({ length: new Date(Date.UTC(a, m, 0)).getUTCDate() }, (_, i) => `${dia.slice(0, 8)}${String(i + 1).padStart(2, '0')}`)
      : Array.from({ length: 12 }, (_, i) => `${a}-${String(i + 1).padStart(2, '0')}-15`)
    const factor = periodo === 'anio' ? 30.4 : 1, limite = diaLocal(ms, zona)
    const xs = dias.map((k) => ({ k, x: sin || k > limite || (periodo === 'anio' && k < '2026-01-01') ? null : k === limite ? d : simular(s.planta, jornadaDe(k, lugarDe(s)), lugarDe(s), 1435) }))
    const suma = (f: (x: Dia) => number | null) => { const v = xs.flatMap(({ x }) => (x ? [f(x)] : [])).filter((q): q is number => q !== null); return v.length ? Math.round(v.reduce((p, q) => p + q, 0) * factor * 10) / 10 : null }
    const kwh = (v: number | null) => (v === null ? null : Math.round(v * factor * 10) / 10)
    const carga = suma((x) => x.totales.carga), red = suma((x) => x.origen.red)
    return {
      periodo, desde: new Date(jornadaDe(dias[0]!, lugarDe(s)).inicio).toISOString(), hasta: new Date(jornadaDe(dias.at(-1)!, lugarDe(s)).inicio + 86_400_000).toISOString(), unidad: 'kWh',
      puntos: xs.map(({ k, x }) => ({ ts: new Date(jornadaDe(k, lugarDe(s)).inicio).toISOString(), pv: kwh(x?.totales.pv ?? null), carga: kwh(x?.totales.carga ?? null), red: kwh(x?.totales.importada ?? null), bateria: kwh(x?.totales.descargaBateria ?? null), soc: null })),
      totales: { pv: suma((x) => x.totales.pv), carga, importada: suma((x) => x.totales.importada), exportada: suma((x) => x.totales.exportada), cargaBateria: suma((x) => x.totales.cargaBateria), descargaBateria: suma((x) => x.totales.descargaBateria), autonomia: carga && red !== null ? Math.round((1 - red / carga) * 100) / 100 : null, ahorroEstimado: carga && red !== null ? Math.round((carga - red) * 11.5) : null },
      origenConsumo: sin ? null : { solar: suma((x) => x.origen.solar) ?? 0, bateria: suma((x) => x.origen.bateria) ?? 0, red: red ?? 0 }, cobertura: 1,
    }
  }

  const visitas = (s: Semilla): Api.VisitaResumen[] => {
    const v = (k: number, tipo: Api.VisitaResumen['tipo'], est: Api.VisitaResumen['estado'], programada: string, texto: string | null, puntaje: number | null, motivo: string | null): Api.VisitaResumen =>
      ({ id: uuid(500 + k), sistemaId: s.sistema.id, sistema: s.sistema.nombre, sector: s.sistema.sector, tipo, estado: est, programada, cerrada: est === 'cerrada' ? programada : null, tecnico: 'Técnico de ejemplo', resumen: texto, salud: puntaje, portada: null, motivo, alertaId: null, solicitudId: null, hallazgoId: null, avance: est === 'cerrada' ? 1 : 0 })
    return [
      v(2, 'preventiva', 'programada', '2027-01-14T14:00:00Z', null, null, 'Limpieza y revisión'),
      v(1, 'preventiva', 'cerrada', '2026-09-18T15:00:00Z', 'Paneles limpios y conexiones ajustadas. Todo produce como debe.', 92, null),
      v(0, 'puesta_en_marcha', 'cerrada', '2025-03-14T15:00:00Z', 'Sistema instalado y probado.', 100, null),
    ]
  }

  type Manejo = { [N in NombreRuta]?: (p: Peticion<N>) => Salida<N> }
  const rutas: Manejo = {
    entrarDemo: (p) => {
      const rol: Api.Rol = p.entrada!.rol
      usuario = { id: uuid(1), nombre: { cliente: 'Cliente de ejemplo', tecnico: 'Técnico de ejemplo', administrador: 'Administrador de ejemplo' }[rol], correo: `${rol}@example.com`, rol }
      return { token: `demo-${rol}`, vence: new Date(Date.now() + 30 * 86_400_000).toISOString(), usuario }
    },
    entrar: () => { throw new ErrorDatos(401, 'credenciales', 'Esta es la demostración: entra con uno de los botones de abajo.') },
    salir: () => { usuario = null; return null },
    yo: () => { if (!usuario) throw new ErrorDatos(401, 'sin_sesion', 'Inicia sesión.'); return usuario },
    sistemas: () => elegidas().map(resumen),
    sistema: (p) => { const s = semilla(p.id); return { ...s.sistema, ...resumen(s) } },
    cambiarEscena: (p) => { escenas.set(p.id!, p.entrada!.escena); return resumen(semilla(p.id)) },
    ahora: (p) => lectura(semilla(p.id)),
    historia: (p) => historia(semilla(p.id), p.consulta!.periodo, p.consulta!.fecha),
    salud: (p) => salud(semilla(p.id)),
    alertas: (p) => alertas(semilla(p.id)).filter((a) => !p.consulta?.activas || !a.hasta),
    visitas: (p) => visitas(semilla(p.id)),
    pendientes: () => SEMILLAS.flatMap(visitas).filter((v) => v.estado === 'programada'),
    solicitudes: () => solicitudes,
    solicitar: (p) => {
      const s = semilla(p.id), activa = alertas(s).find((a) => !a.hasta)
      const solicitud: Api.Solicitud = { id: uuid(7000 + solicitudes.length), tipo: p.entrada!.tipo, detalle: p.entrada!.detalle ?? '', creada: new Date(ahora(s)).toISOString(), estado: 'enviada', alertaId: p.entrada!.alertaId ?? activa?.id ?? null, equipoId: p.entrada!.equipoId ?? null }
      solicitudes.unshift(solicitud)
      return { solicitud, whatsapp: null }
    },
  }

  return {
    demo: true,
    ponerToken(t) { const rol = t?.replace('demo-', '') as Api.Rol | undefined; if (rol && ['cliente', 'tecnico', 'administrador'].includes(rol)) rutas.entrarDemo!({ entrada: { rol } }) },
    async pedir(nombre, p) {
      const cuenta = nombre === 'entrarDemo' || nombre === 'yo' || nombre === 'salir' || nombre === 'entrar'
      if (estado === 'cargando' && !cuenta) return new Promise(() => {})
      await new Promise((r) => setTimeout(r, cuenta ? 120 : 260))
      if (estado === 'error' && !cuenta) throw new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.')
      const f = rutas[nombre] as ((p: unknown) => unknown) | undefined
      if (!f) throw new ErrorDatos(501, 'sin_demo', 'Esta parte necesita el servidor.')
      return f(p ?? {}) as never
    },
    escuchar(id, alLlegar) {
      if (estado !== 'normal' && estado !== 'apagon') return () => {}
      const t = setInterval(() => { const l = lectura(semilla(id)); if (l) alLlegar({ event: 'lectura', data: l } satisfies Aviso) }, 4000)
      return () => clearInterval(t)
    },
  }
}
