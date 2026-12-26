import type { Api } from '@electsun/contratos'
import { importesDe, metricaDe } from '@electsun/contratos'
import { avance, campos, faltantes, PLANTILLA, type Contexto, type Hueco } from '@electsun/contratos/visita'
import { ErrorDatos, type FotoNueva } from '../fuente'
import { fotoDemo } from './fotos'
import { fechaCorta, RUIDO_W } from '../../formato.ts'
import type { Manejo, Mundo } from './fuenteDemo'
import { contactoDe, SEMILLAS, uuid, type Semilla } from './semillas'

type Rutas = Omit<Manejo, 'entrar' | 'entrarDemo' | 'salir' | 'yo' | 'crearAcceso' | 'usarAcceso' | 'sistemas' | 'sistema' | 'cambiarEscena' | 'ahora' | 'historia' | 'salud' | 'alertas'>
const no = (codigo: string, mensaje: string, estado = 409): never => { throw new ErrorDatos(estado, codigo, mensaje) }
const DIA = 86_400_000

/** Lo que mediría un técnico en un sistema sano: cada campo con una cifra creíble para su tamaño. */
function medidaDe(h: Hueco, s: Semilla): number {
  const { kwp } = s.planta, str = s.sistema.strings.find((q) => h.clave.endsWith(`#${q.id}`)), serie = str?.enSerie ?? 8
  const r1 = (x: number) => Math.round(x * 10) / 10
  const M: Record<string, number> = {
    irradiancia: 860, potencia_fv: r1(kwp * 0.72), energia_hoy: r1(kwp * 3.9), energia_total: Math.round(kwp * 1410 * 1.8), pico_potencia: r1(kwp * 0.84),
    string_corriente: 10.4, string_voltaje: r1(serie * 39.2), string_voc: r1(serie * 47.6), string_aislamiento: 40, temp_inversor: 47,
    v_l1_l2: 238, v_l1_n: 119, v_l2_n: 119, frecuencia: 60, soc: 82, soh: 98, ciclos: 412, temp_max_celda: 31, diferencia_celdas: 12, v_respaldo: 237,
  }
  return M[h.campo.id] ?? 1
}

/** Visitas, servicios, vinculación y escaneo de la demostración. Vive en memoria: al recargar vuelve a empezar. */
export function servicios(m: Mundo): { rutas: Rutas; subirFoto: (visitaId: string, f: FotoNueva) => Api.Foto } {
  let cuenta = 20_000
  const nuevo = () => uuid(cuenta++), t0 = m.ahora(), iso = (ms: number) => new Date(ms).toISOString(), dia = (ms: number) => iso(ms).slice(0, 10)
  const enRD = t0 - 4 * 3_600_000, mediodia = enRD - (enRD % DIA) + 16 * 3_600_000 // el mediodía del día que es allá
  const foto = (campo: string, rotulo: string, tipo: Api.Foto['tipo'], tomada: string): Api.Foto => ({ id: nuevo(), url: fotoDemo(campo), tipo, rotulo, tomada, sha256: '0'.repeat(64), campo })
  const enviados = new Map<string, Api.Foto | Api.Hallazgo>()

  const ctx = (s: Semilla): Contexto => ({
    tipo: s.sistema.tipo, string: s.sistema.strings.map((q) => ({ id: q.id, nombre: q.nombre })), bateria: s.sistema.equipos.filter((q) => q.tipo === 'bateria').map((q) => ({ id: q.id, nombre: `${q.marca} ${q.modelo}` })),
  })

  type Guardada = Omit<Api.Visita, 'contacto' | 'avance' | 'propuesta'>
  const visitas = new Map<string, Guardada>()
  const visita = (id: string, s: Semilla, v: Partial<Guardada> & Pick<Guardada, 'tipo' | 'estado' | 'programada'>): Guardada => {
    const x: Guardada = {
      id, sistemaId: s.sistema.id, sistema: s.sistema.nombre, sector: s.sistema.sector, cerrada: null, tecnico: 'Técnico de ejemplo', resumen: null, salud: null, portada: null, motivo: null, alertaId: null, solicitudId: null, hallazgoId: null,
      plantilla: PLANTILLA, respuestas: {}, fotos: [], hallazgos: [], lecturaInversor: null, cambios: [], proxima: null, ...v,
    }
    visitas.set(id, x)
    return x
  }
  /** Una visita con casi todo contestado, para enseñar un borrador y un informe creíbles. */
  const rellenar = (v: Guardada, s: Semilla, hasta: number, buena = true) => {
    const hs = campos(PLANTILLA, ctx(s)), pasos = [...new Set(hs.map((h) => h.paso.id))].slice(0, hasta)
    for (const h of hs.filter((q) => pasos.includes(q.paso.id))) {
      const c = h.campo
      if (c.tipo === 'foto') v.fotos.push(foto(h.clave, h.etiqueta, c.id.startsWith('despues') ? 'despues' : 'antes', v.programada))
      else v.respuestas[h.clave] = c.tipo === 'si_no' ? true : c.tipo === 'opcion' ? c.opciones![0]!.valor : c.tipo === 'texto' ? (c.obligatorio ? 'Paneles limpios y conexiones ajustadas. Todo produce como debe.' : null) : medidaDe(h, s)
    }
    if (!buena) { v.respuestas.suciedad = 'excremento_de_aves'; v.fotos.push(foto('suciedad', 'Suciedad', 'danio', v.programada)) }
    v.portada = (v.fotos.find((f) => f.campo === 'despues_paneles') ?? v.fotos.at(-1))?.url ?? null
    return v
  }
  SEMILLAS.forEach((s, i) => {
    const k = 500 + i * 10
    visita(uuid(k), s, { tipo: 'puesta_en_marcha', estado: 'cerrada', programada: '2025-03-14T15:00:00.000Z', cerrada: '2025-03-14T15:00:00.000Z', resumen: 'Sistema instalado y probado.', salud: 100 })
    const h = rellenar(visita(uuid(k + 1), s, { tipo: 'preventiva', estado: 'cerrada', programada: '2026-09-18T15:00:00.000Z', cerrada: '2026-09-18T15:00:00.000Z', resumen: 'Paneles limpios y conexiones ajustadas. Todo produce como debe.', salud: 92, proxima: '2027-01-14' }), s, 99, false)
    h.hallazgos.push({ id: uuid(k + 5), tipo: 'mejora', severidad: 'baja', titulo: 'Falta un protector de sobretensión', descripcion: 'Con él, una subida de la calle no llega al inversor.', estado: i === 0 ? 'en_cotizacion' : 'abierto', fotos: [] })
    if (s.suyo) visita(uuid(k + 2), s, { tipo: 'preventiva', estado: 'programada', programada: '2027-01-14T14:00:00.000Z', motivo: 'Limpieza y revisión' })
  })
  visita(uuid(590), SEMILLAS[6]!, { tipo: 'correctiva', estado: 'programada', programada: iso(mediodia - 3 * 3_600_000), motivo: 'El inversor reporta una falla', alertaId: uuid(9004) })
  rellenar(visita(uuid(591), SEMILLAS[3]!, { tipo: 'preventiva', estado: 'en_curso', programada: iso(mediodia + 1.5 * 3_600_000), motivo: 'Produce menos de lo esperado' }), SEMILLAS[3]!, 4, false)
  visita(uuid(592), SEMILLAS[4]!, { tipo: 'preventiva', estado: 'programada', programada: iso(mediodia + DIA), motivo: 'Mantenimiento de seis meses' })
  rellenar(visita(uuid(593), SEMILLAS[5]!, { tipo: 'preventiva', estado: 'pendiente_validacion', programada: iso(mediodia - 2 * DIA), salud: 94 }), SEMILLAS[5]!, 99)

  const sistemaDe = (v: Guardada) => m.semilla(v.sistemaId)
  /** Una nota de salud inventada para la demostración: baja con cada hallazgo. */
  const saludDemo = (v: Guardada) => Math.max(50, 96 - 8 * v.hallazgos.length)
  /** Lo que se publicaría tal cual: el comentario del técnico y la nota calculada. Solo antes de cerrar, y nunca al cliente. */
  const propuesta = (v: Guardada): Api.Visita['propuesta'] => {
    if (m.usuario()?.rol === 'cliente' || v.estado === 'cerrada' || v.estado === 'cancelada') return null
    const dicho = v.respuestas.resumen_cliente
    return { resumen: (typeof dicho === 'string' && dicho.trim()) || null, salud: v.estado === 'programada' ? null : (v.salud ?? saludDemo(v)) }
  }
  /** Como el servidor al empezar: se escribe lo que el inversor sabe de cada hueco, una sola vez. */
  const rellenarDelInversor = (v: Guardada) => {
    if (v.lecturaInversor) return
    const s = sistemaDe(v), l = m.lectura(s)
    if (!l || l.antigua) return
    v.lecturaInversor = l
    const strings = s.sistema.strings, baterias = s.sistema.equipos.filter((q) => q.tipo === 'bateria').length, hayLuz = Number(l.valores['pv.potencia']) > RUIDO_W
    for (const h of campos(v.plantilla, ctx(s))) {
      const { metrica, repetirPor, unidad } = h.campo, str = strings.find((q) => h.clave.endsWith(`#${q.id}`))
      if (!metrica || v.respuestas[h.clave] !== undefined || (repetirPor === 'bateria' && baterias > 1)) continue
      // De noche un cero no dice nada del string. Y dos en un MPPT dan una sola corriente; la tensión sí es la de cada uno.
      if (repetirPor === 'string' && (!str || !hayLuz || (metrica.endsWith('.corriente') && strings.filter((q) => q.mppt === str.mppt).length > 1))) continue
      const x = l.valores[str ? metrica.replace('*', String(str.mppt)) : metrica]
      if (typeof x === 'number') v.respuestas[h.clave] = unidad === 'kW' ? Math.round(x / 10) / 100 : Math.round(x * 100) / 100
    }
  }
  // Las que ya vienen empezadas traen su lectura del inversor, como las que se empiezan.
  const entera = (v: Guardada): Api.Visita => {
    if (v.estado === 'en_curso') rellenarDelInversor(v)
    return { ...v, contacto: m.usuario()?.rol === 'cliente' ? null : contactoDe(sistemaDe(v)), propuesta: propuesta(v), avance: v.estado === 'cerrada' || v.estado === 'pendiente_validacion' ? 1 : avance(v.plantilla, ctx(sistemaDe(v)), v.respuestas, v.fotos.map((f) => f.campo))  }
  }
  const resumida = (v: Guardada): Api.VisitaResumen => { const { plantilla: _p, respuestas: _r, fotos: _f, hallazgos: _h, lecturaInversor: _l, cambios: _c, proxima: _x, propuesta: _y, ...r } = entera(v); return r }
  const una = (id?: string) => visitas.get(id ?? '') ?? no('no_existe', 'No existe.', 404)
  const borrador = (id?: string) => { const v = una(id); return v.estado === 'en_curso' ? v : no('no_en_curso', 'Esta visita no está en curso.') }
  /** Como el servidor: lo cerrado no cambia, y lo enviado solo lo corrige el administrador. */
  const editable = (id?: string) => {
    const v = una(id)
    if (v.estado === 'cerrada' || v.estado === 'cancelada') return no('bloqueada', 'La visita ya está cerrada y no admite cambios.')
    return v.estado === 'pendiente_validacion' && m.usuario()?.rol !== 'administrador' ? no('enviada', 'Ya se envió: espera la validación.') : v
  }
  const recientes = (a: { programada: string }, b: { programada: string }) => b.programada.localeCompare(a.programada)

  // La misma cuenta que el servidor y que la pantalla de cotizar.
  const precio = (lineas: Api.Cotizacion['lineas'], cubierto: boolean) => ({ moneda: 'DOP' as const, lineas, ...importesDe(lineas, cubierto) })
  const cotizaciones: Api.Cotizacion[] = [
    { id: uuid(8001), numero: 'C-0042', sistemaId: uuid(101), visitaId: uuid(501), hallazgoId: uuid(505), ...precio([{ concepto: 'Protector de sobretensión', cantidad: 1, precio: 8500 }, { concepto: 'Instalación', cantidad: 1, precio: 3500 }], false), motivo: 'Falta un protector de sobretensión', estado: 'enviada', vence: '2027-01-20', retornoAnios: null, cubierto: null },
    { id: uuid(8002), numero: 'C-0031', sistemaId: uuid(101), visitaId: uuid(501), hallazgoId: null, ...precio([{ concepto: 'Cambio de conector dañado', cantidad: 2, precio: 950 }], true), motivo: 'Conector dañado en un panel', estado: 'aceptada', vence: '2026-10-18', retornoAnios: null, cubierto: 'contrato' },
  ]
  const facturas: Api.Factura[] = [
    { id: uuid(8101), numero: 'F-0118', sistemaId: uuid(101), visitaId: uuid(501), cotizacionId: null, ...precio([{ concepto: 'Mantenimiento preventivo', cantidad: 1, precio: 6500 }], true), estado: 'cubierta', emitida: '2026-09-18' },
    { id: uuid(8102), numero: 'F-0067', sistemaId: uuid(101), visitaId: null, cotizacionId: null, ...precio([{ concepto: 'Limpieza de paneles', cantidad: 12, precio: 250 }], false), estado: 'pagada', emitida: '2026-03-20' },
  ]
  const solicitudes: Api.Solicitud[] = [{ id: uuid(7001), tipo: 'mantenimiento', detalle: 'Quisiera adelantar la limpieza.', creada: iso(t0 - 2 * DIA), estado: 'en_proceso', alertaId: null, equipoId: null }]
  const suyas = new Map(solicitudes.map((x) => [x.id, uuid(101)]))
  const hallazgo = (id?: string) => { for (const v of visitas.values()) { const h = v.hallazgos.find((x) => x.id === id); if (h) return { v, h } } return no('no_existe', 'No existe.', 404) }
  /** Las reglas del servidor, con sus mismas frases: el contrato cubre el mantenimiento; la garantía, las averías del equipo. */
  const cobertura = (id?: string): Api.Cobertura => {
    const { v, h } = hallazgo(id), sis = sistemaDe(v).sistema, c = sis.contrato, hoy = dia(m.ahora(sistemaDe(v)))
    if (h.tipo === 'mejora' || h.tipo === 'expansion') return { cubierto: null, explicacion: 'Las mejoras y ampliaciones no las cubre contrato ni garantía.' }
    if (h.tipo === 'danio_fisico') return { cubierto: null, explicacion: 'Un daño físico no lo cubre contrato ni garantía.' }
    if (h.tipo === 'inversor' || h.tipo === 'bateria') {
      const e = sis.equipos.find((x) => x.tipo === h.tipo), g = e?.garantias.find((x) => x.vence >= hoy)
      if (e && g) return { cubierto: 'garantia', explicacion: `${g.concepto} de ${e.marca} ${e.modelo}, vigente hasta el ${fechaCorta(g.vence)}. Decide el fabricante.` }
      return { cubierto: null, explicacion: 'El equipo no tiene garantía vigente registrada.' }
    }
    if (c?.cubreMantenimiento && c.vence >= hoy) return { cubierto: 'contrato', explicacion: `Cubierto por ${c.nombre}.` }
    return { cubierto: null, explicacion: c ? 'El contrato no cubre este trabajo o está vencido.' : 'No hay contrato de mantenimiento.' }
  }
  const escaneos = new Map<string, Api.Escaneo>()
  const emuladores = new Map<string, Api.EstadoEmulador>()
  const emulador = (id?: string) => { const s = m.semilla(id), e = emuladores.get(s.sistema.id); if (e) return e; const x: Api.EstadoEmulador = { activo: true, marca: s.sistema.equipos.find((q) => q.tipo === 'inversor')?.marca ?? '', velocidad: 1, pausado: false, horaSimulada: iso(m.ahora(s)), nubes: 0.2, redPresente: true, fallas: [] }; emuladores.set(s.sistema.id, x); return x }
  const revisar = (e: { tipo: Api.TipoSistema; equipos: { catalogoId: string; cantidad: number }[]; strings?: unknown[] }): Api.AvisoCompatibilidad[] => [
    ...(e.tipo !== 'inyeccion' && !e.equipos.some((q) => q.catalogoId.startsWith('eq-bat')) ? [{ codigo: 'sin_bateria', texto: 'Este tipo de sistema lleva batería y no hay ninguna.', gravedad: 'aviso' as const }] : []),
    ...(!e.equipos.some((q) => q.catalogoId.startsWith('eq-inv')) ? [{ codigo: 'sin_inversor', texto: 'Falta el inversor.', gravedad: 'aviso' as const }] : []),
    ...(!e.strings?.length ? [{ codigo: 'sin_strings', texto: 'Sin strings, el técnico no podrá anotar corrientes por string.', gravedad: 'info' as const }] : []),
  ]
  const catalogo = async () => (await import('@electsun/catalogo')).CATALOGO

  type GarantiasEscritas = readonly { concepto: string; vence: string; condiciones?: string | null }[] | undefined
  /** El estado de cada garantía lo calcula el servidor; aquí, igual. */
  const conEstado = (l: GarantiasEscritas): Api.EquipoInstalado['garantias'] => {
    const hoy = dia(m.ahora()), pronto = dia(m.ahora() + 90 * DIA)
    return (l ?? []).map((g) => ({ concepto: g.concepto, vence: g.vence, condiciones: g.condiciones ?? null, estado: g.vence < hoy ? 'vencida' : g.vence <= pronto ? 'por_vencer' : 'vigente' }))
  }
  const equipoDe = (c: Awaited<ReturnType<typeof catalogo>>[number] | undefined, q: Pick<Api.EquipoInstalado, 'catalogoId' | 'cantidad' | 'serie' | 'instalado'>, garantias?: GarantiasEscritas): Api.EquipoInstalado =>
    ({ id: nuevo(), ...q, tipo: c?.type === 'panel' ? 'panel' : c?.type === 'battery' ? 'bateria' : 'inversor', marca: c?.brand ?? '', modelo: c?.modelSeries ?? q.catalogoId ?? '', garantias: conEstado(garantias), ficha: [], notas: null })
  /** Como el servidor: lo cambiado pasa a la ficha al cerrar la visita, no antes. */
  const aplicarCambios = async (v: Guardada) => {
    const s = sistemaDe(v), sis = s.sistema, cat = await catalogo()
    let salio = false
    for (const c of v.cambios) {
      const sale = sis.equipos.find((q) => q.id === c.equipoId)
      const entra = c.catalogoId ? equipoDe(cat.find((q) => q.id === c.catalogoId), { catalogoId: c.catalogoId, cantidad: c.cantidad, serie: c.serie, instalado: dia(m.ahora(s)) }, c.garantias) : null
      if (!sale) { if (entra) sis.equipos = [...sis.equipos, entra]; continue }
      salio = true
      const queda = sale.cantidad - c.cantidad
      sis.equipos = sis.equipos.flatMap((q) => (q !== sale ? [q] : [...(queda > 0 ? [{ ...sale, cantidad: queda }] : []), ...(entra ? [entra] : [])]))
      if (queda <= 0) sis.strings = entra ? sis.strings.map((x) => (x.panelId === sale.id ? { ...x, panelId: entra.id } : x)) : sis.strings.filter((x) => x.panelId !== sale.id)
    }
    if (salio) m.averias.delete(sis.id)
  }

  const rutas: Rutas = {
    // Sin número propio, la demostración no inventa uno.
    soporte: () => { const n = process.env.EXPO_PUBLIC_WHATSAPP?.replace(/\D/g, '') || null; return { whatsapp: n, telefono: n } },
    crearSistema: async (p) => {
      const e = p.entrada!, cat = await catalogo(), id = nuevo()
      // Las garantías que trae el papel del equipo, con la misma regla de aviso que el servidor (90 días).
      const equipos: Api.EquipoInstalado[] = e.equipos.map((q) => equipoDe(cat.find((x) => x.id === q.catalogoId), { catalogoId: q.catalogoId, cantidad: q.cantidad, serie: q.serie ?? null, instalado: q.instalado ?? null }, q.garantias))
      const de = (t: string) => e.equipos.map((q) => ({ q, c: cat.find((x) => x.id === q.catalogoId && x.type === t) })).filter((x) => x.c), kwp = Math.round(de('panel').reduce((a, x) => a + (x.c!.powerW ?? 0) * x.q.cantidad, 0) / 100) / 10, kwh = de('battery').reduce((a, x) => a + (x.c!.capacityKWh ?? 0) * x.q.cantidad, 0), kw = de('inverter')[0]?.c?.powerKW ?? 5
      const s: Semilla = { cliente: e.cliente.nombre, direccion: e.direccion, suyo: false, salud: 100, planta: { tipo: e.tipo, kwp, inversorKw: kw, bateriaKwh: kwh, base: 350, aires: 900, semilla: cuenta % 97 }, sistema: { id, nombre: e.nombre, tipo: e.tipo, escena: e.escena ?? 'casa', sector: e.sector, potenciaKwp: kwp || null, cliente: null, zonaHoraria: 'America/Santo_Domingo', latitud: e.latitud, longitud: e.longitud, almacenamientoKwh: kwh || null, potenciaInversorKw: kw, equipos, strings: (e.strings ?? []).map((q) => ({ id: nuevo(), mppt: q.mppt, nombre: q.nombre, panelId: equipos.find((x) => x.catalogoId === q.panelCatalogoId)?.id ?? equipos[0]!.id, enSerie: q.enSerie, azimut: q.azimut ?? null, inclinacion: q.inclinacion ?? null })), contrato: e.contrato ?? null, tarifaKwh: 11.5, instalado: e.instalado ?? null } }
      m.nuevas.unshift(s)
      return { sistema: m.sistema(s), avisos: revisar(e) }
    },
    revisarSistema: (p) => revisar(p.entrada!),
    marcarAveria: (p) => { const s = m.semilla(p.id), e = p.entrada!; if (e.averiado) m.averias.set(s.sistema.id, { motivo: e.motivo ?? '', desde: iso(m.ahora(s)) }); else m.averias.delete(s.sistema.id); return m.resumen(s) },

    // Como el servidor: el cliente ve las cerradas y solo la próxima programada, sin lo que aún no se publicó.
    visitas: (p) => {
      const todas = [...visitas.values()].filter((v) => v.sistemaId === p.id).sort((a, b) => -recientes(a, b)), cliente = m.usuario()?.rol === 'cliente'
      const proxima = todas.find((v) => v.estado === 'programada')
      return todas.filter((v) => !cliente || v.estado === 'cerrada' || v === proxima).reverse().map(resumida).map((v) => (cliente && v.estado !== 'cerrada' ? { ...v, salud: null, resumen: null, avance: 0, portada: null } : v))
    },
    crearVisita: (p) => {
      const e = p.entrada!, s = m.semilla(p.id)
      // Como el servidor: sin motivo escrito, lo toma de lo que la originó.
      const motivo = e.motivo ?? (e.alertaId ? m.alertas(s).find((a) => a.id === e.alertaId)?.titulo : e.solicitudId ? solicitudes.find((x) => x.id === e.solicitudId)?.detalle : e.hallazgoId ? hallazgo(e.hallazgoId).h.titulo : null) ?? null
      return resumida(visita(nuevo(), s, { tipo: e.tipo, estado: 'programada', programada: e.programada, motivo, alertaId: e.alertaId ?? null, solicitudId: e.solicitudId ?? null, hallazgoId: e.hallazgoId ?? null }))
    },
    visita: (p) => { const v = una(p.id); return m.usuario()?.rol === 'cliente' && v.estado !== 'cerrada' ? no('no_existe', 'No existe.', 404) : entera(v) },
    // Lo enviado ya no está en la agenda del técnico: lo valida administración.
    pendientes: () => {
      const estados = ['programada', 'en_curso', ...(m.usuario()?.rol === 'administrador' ? ['pendiente_validacion'] : [])]
      return [...visitas.values()].filter((v) => estados.includes(v.estado)).sort((a, b) => -recientes(a, b)).map(resumida)
    },
    empezarVisita: (p) => { const v = editable(p.id); if (v.estado === 'programada') v.estado = 'en_curso'; rellenarDelInversor(v); return entera(v) },
    responder: (p) => {
      const v = editable(p.id); Object.assign(v.respuestas, p.entrada!.respuestas)
      if (v.estado === 'programada') v.estado = 'en_curso'
      // Si el administrador corrige algo ya enviado, la salud calculada lo sigue.
      if (v.estado === 'pendiente_validacion') v.salud = saludDemo(v)
      return entera(v)
    },
    subirFoto: () => no('multipart', 'Esta ruta no va en JSON.', 400),
    borrarFoto: (p) => { for (const v of visitas.values()) { const i = v.fotos.findIndex((f) => f.id === p.id); if (i >= 0) v.fotos.splice(i, 1) } return null },
    anotarHallazgo: (p) => {
      const v = editable(p.id), { clienteId, ...e } = p.entrada!, ya = clienteId ? enviados.get(clienteId) : undefined
      if (ya) return ya as Api.Hallazgo
      const h: Api.Hallazgo = { id: nuevo(), ...e, estado: 'abierto', fotos: [] }
      v.hallazgos.push(h); if (clienteId) enviados.set(clienteId, h)
      return h
    },
    enviarVisita: (p) => {
      const v = borrador(p.id), faltan = faltantes(v.plantilla, ctx(sistemaDe(v)), v.respuestas, v.fotos.map((f) => f.campo))
      if (faltan.length) throw new ErrorDatos(422, 'incompleta', `Faltan ${faltan.length} cosas.`, faltan)
      v.estado = 'pendiente_validacion'; v.salud = saludDemo(v)
      return entera(v)
    },
    guardarCambios: async (p) => {
      const v = editable(p.id), eq = sistemaDe(v).sistema.equipos, cat = await catalogo()
      v.cambios = p.entrada!.map((c) => { const sale = eq.find((q) => q.id === c.equipoId), entra = cat.find((q) => q.id === c.catalogoId)?.displayName; const nombre = sale ? `${sale.marca} ${sale.modelo}` : ''; return { accion: c.accion, equipoId: c.equipoId, catalogoId: c.catalogoId, cantidad: c.cantidad ?? 1, serie: c.serie ?? null, nota: c.nota ?? null, ...(c.garantias ? { garantias: c.garantias.map((g) => ({ ...g, condiciones: g.condiciones ?? null })) } : {}), descripcion: c.accion === 'agregado' ? `Entra ${entra}` : c.accion === 'retirado' ? `Sale ${nombre}` : `Sale ${nombre}, entra ${entra}` } })
      return entera(v)
    },
    cerrarVisita: async (p) => {
      const v = una(p.id), e = p.entrada!; Object.assign(v, { estado: 'cerrada', cerrada: iso(m.ahora()), resumen: e.resumen, salud: e.salud })
      const pedida = solicitudes.find((x) => x.id === v.solicitudId); if (pedida) pedida.estado = 'cerrada'
      if (v.hallazgoId) hallazgo(v.hallazgoId).h.estado = 'resuelto'
      await aplicarCambios(v)
      return entera(v)
    },

    cotizaciones: (p) => cotizaciones.filter((c) => c.sistemaId === p.id),
    facturas: (p) => facturas.filter((f) => f.sistemaId === p.id),
    coberturaHallazgo: (p) => cobertura(p.id),
    cotizarHallazgo: (p) => {
      const { v, h } = hallazgo(p.id), c = cobertura(p.id).cubierto
      const q: Api.Cotizacion = { id: nuevo(), numero: `C-00${43 + cotizaciones.length}`, sistemaId: v.sistemaId, visitaId: v.id, hallazgoId: h.id, ...precio(p.entrada!.lineas, !!c), moneda: p.entrada!.moneda ?? 'DOP', motivo: h.titulo, estado: 'enviada', vence: dia(t0 + 30 * DIA), retornoAnios: null, cubierto: c }
      cotizaciones.unshift(q); h.estado = 'en_cotizacion'
      return q
    },
    responderCotizacion: (p) => {
      const c = cotizaciones.find((x) => x.id === p.id) ?? no('no_existe', 'No existe.', 404)
      c.estado = p.entrada!.acepta ? 'aceptada' : 'rechazada'
      if (!c.hallazgoId) return c
      // Como el servidor: al aceptar, la reparación queda en la agenda en tres días a las 9; al rechazar, el hallazgo vuelve a estar abierto.
      if (!p.entrada!.acepta) hallazgo(c.hallazgoId).h.estado = 'abierto'
      else if (![...visitas.values()].some((v) => v.hallazgoId === c.hallazgoId && v.estado !== 'cerrada' && v.estado !== 'cancelada'))
        visita(nuevo(), m.semilla(c.sistemaId), { tipo: 'correctiva', estado: 'programada', programada: iso(mediodia + 3 * DIA - 3 * 3_600_000), motivo: c.motivo, hallazgoId: c.hallazgoId })
      return c
    },

    solicitar: (p) => {
      const s = m.semilla(p.id), activa = m.alertas(s).find((a) => !a.hasta), e = p.entrada!
      const solicitud: Api.Solicitud = { id: nuevo(), tipo: e.tipo, detalle: e.detalle ?? '', creada: iso(m.ahora(s)), estado: 'enviada', alertaId: e.alertaId ?? activa?.id ?? null, equipoId: e.equipoId ?? null }
      solicitudes.unshift(solicitud); suyas.set(solicitud.id, s.sistema.id)
      return { solicitud, whatsapp: null }
    },
    solicitudes: (p) => solicitudes.filter((x) => suyas.get(x.id) === p.id),
    catalogo: async (p) => { const q = (p.consulta?.q ?? '').toLowerCase(); return (await catalogo()).filter((c) => (!p.consulta?.tipo || c.type === p.consulta.tipo) && `${c.brand} ${c.displayName}`.toLowerCase().includes(q)).map((c) => ({ ...c })) },

    linksCercanos: () => [{ linkId: 'EL-DEMO-0002', metodo: 'wifi', senal: -54, inversor: 'LuxpowerTek LXP-LB-US 8K', simulado: true }, { linkId: 'EL-DEMO-0003', metodo: 'wifi', senal: -78, inversor: null, simulado: true }],
    vincular: (p) => {
      const s = m.semilla(p.id), e = p.entrada!
      if (e.codigo !== '123456') no('codigo', 'Ese código no es. En la demostración es 123456.', 400)
      const x: Api.Monitoreo = { linkId: e.linkId, enLinea: true, origen: 'emulado', metodo: e.metodo, inversorDetectado: s.sistema.equipos.find((q) => q.tipo === 'inversor')?.modelo ?? null, ultimaLectura: iso(m.ahora(s)) }
      m.monitoreo.set(s.sistema.id, x)
      return x
    },
    desvincular: (p) => { m.monitoreo.set(p.id!, null); return null },
    escanear: (p) => { const e: Api.Escaneo = { id: nuevo(), sistemaId: m.semilla(p.id).sistema.id, estado: 'pendiente', pedido: iso(m.ahora()), duracionMs: null, error: null, secciones: [], deducido: [] }; escaneos.set(e.id, e); return e },
    escaneo: (p) => {
      const e = escaneos.get(p.id!) ?? no('no_existe', 'No existe.', 404)
      if (e.estado === 'pendiente' && m.ahora() - Date.parse(e.pedido) > 2500) Object.assign(e, { estado: 'listo', duracionMs: 2310, ...escaneado(m.lectura(m.semilla(e.sistemaId)), m.semilla(e.sistemaId)) })
      return e
    },
    aplicarEscaneo: (p) => {
      const s = m.semilla((escaneos.get(p.id!) ?? no('no_existe', 'No existe.', 404)).sistemaId), inv = s.sistema.equipos.find((q) => q.tipo === 'inversor')
      if (inv && p.entrada!.campos.includes('Serie del inversor')) inv.serie = 'DEMO000012'
      return m.sistema(s)
    },
    emulador: (p) => emulador(p.id),
    ajustarEmulador: (p) => { const e = emulador(p.id), { hora, ...x } = p.entrada!; Object.assign(e, x, hora ? { horaSimulada: hora } : {}); return e },
  }
  return {
    rutas,
    subirFoto(id, f) {
      const ya = enviados.get(f.clienteId)
      if (ya) return ya as Api.Foto
      const v = borrador(id), x: Api.Foto = { ...foto(f.campo, f.rotulo, f.tipo, iso(m.ahora())), url: f.uri }
      v.fotos.push(x); enviados.set(f.clienteId, x)
      return x
    },
  }
}

/**
 * El escaneo profundo de la demostración: las mismas cifras que la ficha y «Todas las lecturas», porque salen de la misma
 * lectura. Lo que no llegó queda ausente.
 */
export function escaneado(l: Api.Lectura | null, s: Semilla): Pick<Api.Escaneo, 'secciones' | 'deducido'> {
  const v = l?.valores ?? {}, inv = s.sistema.equipos.find((q) => q.tipo === 'inversor')
  const f = (clave: string, etiqueta: string, nivel: 'normal' | 'aviso' | 'critica' = 'normal') => {
    const x = v[clave], m = metricaDe(clave)
    const valor = typeof x !== 'number' ? (typeof x === 'string' && x ? x : null) : `${x.toFixed(m?.decimales ?? 0)}${m?.unidad ? `${m.unidad === '%' ? '' : ' '}${m.unidad}` : ''}`
    return { clave, etiqueta, valor, nivel }
  }
  const mppts = [...new Set(s.sistema.strings.map((q) => q.mppt))].sort((a, b) => a - b)
  const conTension = mppts.filter((n) => Number(v[`pv.${n}.tension`]) > 0).length, deDia = Number(v['pv.potencia']) > RUIDO_W
  const falla = typeof v['falla.1'] === 'string' ? v['falla.1'] : null
  return {
    secciones: [
      { titulo: 'Paneles', filas: [f('pv.potencia', 'Potencia'), ...mppts.flatMap((n) => [f(`pv.${n}.tension`, `Tensión ${n}`), f(`pv.${n}.corriente`, `Corriente ${n}`)])] },
      ...(s.planta.bateriaKwh ? [{ titulo: 'Batería', filas: [f('bateria.soc', 'Carga'), f('bateria.soh', 'Salud'), f('bateria.tension', 'Tensión'), f('bateria.temperatura', 'Temperatura'), f('bateria.ciclos', 'Ciclos'), f('bateria.celda.max', 'Celda más alta')] }] : []),
      ...(s.planta.tipo === 'aislado' ? [] : [{ titulo: 'Red', filas: [f('red.tension', 'Tensión'), f('red.frecuencia', 'Frecuencia')] }]),
      ...(s.planta.generador ? [{ titulo: 'Generador', filas: [f('generador.potencia', 'Potencia'), f('generador.tension', 'Tensión')] }] : []),
      { titulo: 'Inversor', filas: [f('inversor.temperatura', 'Temperatura'), { clave: 'falla.1', etiqueta: 'Fallas', valor: l ? falla ?? 'Ninguna' : null, nivel: falla ? ('critica' as const) : ('normal' as const) }] },
    ],
    deducido: [
      { campo: 'Modelo del inversor', valor: `${inv?.marca ?? ''} ${inv?.modelo ?? ''}`.trim(), coincide: true, aplicable: false }, { campo: 'Serie del inversor', valor: 'DEMO000012', coincide: null, aplicable: true },
      { campo: 'Batería', valor: typeof v['bateria.tension'] === 'number' ? `Detectada (${v['bateria.tension'].toFixed(1)} V)` : 'No detectada', coincide: (typeof v['bateria.tension'] === 'number') === !!s.planta.bateriaKwh, aplicable: false },
      // De noche no hay tensión que contar: no se dice que falten.
      ...(deDia ? [{ campo: 'Entradas de paneles con tensión', valor: String(conTension), coincide: conTension === mppts.length, aplicable: false }] : []),
    ],
  }
}
