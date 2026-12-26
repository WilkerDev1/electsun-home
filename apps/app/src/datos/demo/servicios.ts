import type { Api } from '@electsun/contratos'
import { avance, campos, faltantes, PLANTILLA, type Contexto } from '@electsun/contratos/visita'
import { ErrorDatos, type FotoNueva } from '../fuente'
import { Image } from 'react-native'
import { EDIFICIOS } from '@/escena/catalogo'
import type { Manejo, Mundo } from './fuenteDemo'
import { SEMILLAS, uuid, type Semilla } from './semillas'

type Rutas = Omit<Manejo, 'entrar' | 'entrarDemo' | 'salir' | 'yo' | 'sistemas' | 'sistema' | 'cambiarEscena' | 'ahora' | 'historia' | 'salud' | 'alertas'>
const no = (codigo: string, mensaje: string, estado = 409): never => { throw new ErrorDatos(estado, codigo, mensaje) }
const DIA = 86_400_000
const ITBIS = 0.18

/** Visitas, servicios, vinculación y escaneo de la demostración. Vive en memoria: al recargar vuelve a empezar. */
export function servicios(m: Mundo): { rutas: Rutas; subirFoto: (visitaId: string, f: FotoNueva) => Api.Foto } {
  let cuenta = 20_000
  const nuevo = () => uuid(cuenta++), t0 = m.ahora(), iso = (ms: number) => new Date(ms).toISOString(), dia = (ms: number) => iso(ms).slice(0, 10)
  const mediodia = t0 - (t0 % DIA) + 16 * 3_600_000
  const muestra = (() => { const r = EDIFICIOS.casa.dia as unknown; return typeof r === 'number' ? Image.resolveAssetSource(r)?.uri ?? '' : typeof r === 'string' ? r : (r as { uri: string }).uri })()
  const foto = (campo: string, rotulo: string, tipo: Api.Foto['tipo'], tomada: string): Api.Foto => ({ id: nuevo(), url: muestra, tipo, rotulo, tomada, sha256: '0'.repeat(64), campo })
  const enviados = new Map<string, Api.Foto | Api.Hallazgo>()

  const ctx = (s: Semilla): Contexto => ({
    tipo: s.sistema.tipo, string: s.sistema.strings.map((q) => ({ id: q.id, nombre: q.nombre })), bateria: s.sistema.equipos.filter((q) => q.tipo === 'bateria').map((q) => ({ id: q.id, nombre: `${q.marca} ${q.modelo}` })),
  })
  const contacto = (s: Semilla) => ({ nombre: s.cliente, telefono: '809-555-0100', direccion: `Calle de ejemplo, ${s.sistema.sector}`, latitud: s.sistema.latitud, longitud: s.sistema.longitud })

  type Guardada = Omit<Api.Visita, 'contacto' | 'avance'>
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
      const c = h.campo, medio = c.id === 'string_corriente' ? 13.1 : c.id === 'v_l1_l2' ? 238 : c.min !== undefined && c.max !== undefined ? Math.round(((c.min + Math.min(c.max, c.min + 100)) / 2) * 10) / 10 : 12
      if (c.tipo === 'foto') v.fotos.push(foto(h.clave, h.etiqueta, c.id.startsWith('despues') ? 'despues' : 'antes', v.programada))
      else v.respuestas[h.clave] = c.tipo === 'si_no' ? true : c.tipo === 'opcion' ? c.opciones![0]!.valor : c.tipo === 'texto' ? (c.obligatorio ? 'Paneles limpios y conexiones ajustadas. Todo produce como debe.' : null) : medio
    }
    if (!buena) { v.respuestas.suciedad = 'excremento_de_aves'; v.fotos.push(foto('suciedad', 'Suciedad', 'danio', v.programada)) }
    v.portada = v.fotos.at(-1)?.url ?? null
    return v
  }
  SEMILLAS.forEach((s, i) => {
    const k = 500 + i * 10
    visita(uuid(k), s, { tipo: 'puesta_en_marcha', estado: 'cerrada', programada: '2025-03-14T15:00:00.000Z', cerrada: '2025-03-14T15:00:00.000Z', resumen: 'Sistema instalado y probado.', salud: 100 })
    const h = rellenar(visita(uuid(k + 1), s, { tipo: 'preventiva', estado: 'cerrada', programada: '2026-09-18T15:00:00.000Z', cerrada: '2026-09-18T15:00:00.000Z', resumen: 'Paneles limpios y conexiones ajustadas. Todo produce como debe.', salud: 92, proxima: '2027-01-14' }), s, 99, false)
    h.hallazgos.push({ id: uuid(k + 5), tipo: 'mejora', severidad: 'baja', titulo: 'Falta un protector de sobretensión', descripcion: 'Con él, una subida de la calle no llega al inversor.', estado: i === 0 ? 'en_cotizacion' : 'abierto', fotos: [] })
    if (s.suyo) visita(uuid(k + 2), s, { tipo: 'preventiva', estado: 'programada', programada: '2027-01-14T14:00:00.000Z', motivo: 'Limpieza y revisión' })
  })
  visita(uuid(590), SEMILLAS[6]!, { tipo: 'correctiva', estado: 'programada', programada: iso(mediodia - 3 * 3_600_000), motivo: 'El inversor avisa de una falla', alertaId: uuid(9004) })
  rellenar(visita(uuid(591), SEMILLAS[3]!, { tipo: 'preventiva', estado: 'en_curso', programada: iso(mediodia + 1.5 * 3_600_000), motivo: 'Produce menos de lo esperado' }), SEMILLAS[3]!, 4, false)
  visita(uuid(592), SEMILLAS[4]!, { tipo: 'preventiva', estado: 'programada', programada: iso(mediodia + DIA), motivo: 'Mantenimiento de seis meses' })
  rellenar(visita(uuid(593), SEMILLAS[5]!, { tipo: 'preventiva', estado: 'pendiente_validacion', programada: iso(mediodia - 2 * DIA) }), SEMILLAS[5]!, 99)

  const sistemaDe = (v: Guardada) => m.semilla(v.sistemaId)
  const entera = (v: Guardada): Api.Visita => ({ ...v, contacto: m.usuario()?.rol === 'cliente' ? null : contacto(sistemaDe(v)), avance: v.estado === 'cerrada' || v.estado === 'pendiente_validacion' ? 1 : avance(v.plantilla, ctx(sistemaDe(v)), v.respuestas, v.fotos.map((f) => f.campo)) })
  const resumida = (v: Guardada): Api.VisitaResumen => { const { plantilla: _p, respuestas: _r, fotos: _f, hallazgos: _h, lecturaInversor: _l, cambios: _c, proxima: _x, ...r } = entera(v); return r }
  const una = (id?: string) => visitas.get(id ?? '') ?? no('no_existe', 'No existe.', 404)
  const borrador = (id?: string) => { const v = una(id); return v.estado === 'en_curso' ? v : no('no_en_curso', 'Esta visita no está en curso.') }
  const recientes = (a: { programada: string }, b: { programada: string }) => b.programada.localeCompare(a.programada)

  const precio = (lineas: Api.Cotizacion['lineas'], cubierto: boolean) => { const subtotal = lineas.reduce((a, l) => a + l.cantidad * l.precio, 0), impuesto = Math.round(subtotal * ITBIS); return { moneda: 'DOP' as const, lineas, subtotal, impuesto, total: cubierto ? 0 : subtotal + impuesto } }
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
  const cobertura = (id?: string): Api.Cobertura => {
    const { v, h } = hallazgo(id), c = sistemaDe(v).sistema.contrato
    return h.tipo === 'mejora' || h.tipo === 'expansion' ? { cubierto: null, explicacion: 'Es una mejora: el contrato no la cubre.' } : c ? { cubierto: 'contrato', explicacion: `Lo cubre ${c.nombre}, vigente hasta el ${c.vence}.` } : { cubierto: null, explicacion: 'Sin contrato vigente.' }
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

  const rutas: Rutas = {
    crearSistema: async (p) => {
      const e = p.entrada!, cat = await catalogo(), id = nuevo()
      const equipos: Api.EquipoInstalado[] = e.equipos.map((q) => { const c = cat.find((x) => x.id === q.catalogoId); return { id: nuevo(), catalogoId: q.catalogoId, tipo: c?.type === 'panel' ? 'panel' : c?.type === 'battery' ? 'bateria' : 'inversor', marca: c?.brand ?? '', modelo: c?.modelSeries ?? q.catalogoId, cantidad: q.cantidad, serie: q.serie ?? null, instalado: q.instalado ?? null, garantias: [], ficha: [], notas: null } })
      const de = (t: string) => e.equipos.map((q) => ({ q, c: cat.find((x) => x.id === q.catalogoId && x.type === t) })).filter((x) => x.c), kwp = Math.round(de('panel').reduce((a, x) => a + (x.c!.powerW ?? 0) * x.q.cantidad, 0) / 100) / 10, kwh = de('battery').reduce((a, x) => a + (x.c!.capacityKWh ?? 0) * x.q.cantidad, 0), kw = de('inverter')[0]?.c?.powerKW ?? 5
      const s: Semilla = { cliente: e.cliente.nombre, suyo: false, salud: 100, planta: { tipo: e.tipo, kwp, inversorKw: kw, bateriaKwh: kwh, base: 350, aires: 900, semilla: cuenta % 97 }, sistema: { id, nombre: e.nombre, tipo: e.tipo, escena: e.escena ?? 'casa', sector: e.sector, potenciaKwp: kwp || null, cliente: null, zonaHoraria: 'America/Santo_Domingo', latitud: e.latitud, longitud: e.longitud, almacenamientoKwh: kwh || null, potenciaInversorKw: kw, equipos, strings: (e.strings ?? []).map((q) => ({ id: nuevo(), mppt: q.mppt, nombre: q.nombre, panelId: equipos.find((x) => x.catalogoId === q.panelCatalogoId)?.id ?? equipos[0]!.id, enSerie: q.enSerie, azimut: q.azimut ?? null, inclinacion: q.inclinacion ?? null })), contrato: null, tarifaKwh: 11.5, instalado: e.instalado ?? null } }
      m.nuevas.unshift(s)
      return { sistema: m.sistema(s), avisos: revisar(e) }
    },
    revisarSistema: (p) => revisar(p.entrada!),
    marcarAveria: (p) => { const s = m.semilla(p.id), e = p.entrada!; if (e.averiado) m.averias.set(s.sistema.id, { motivo: e.motivo ?? '', desde: iso(m.ahora(s)) }); else m.averias.delete(s.sistema.id); return m.resumen(s) },

    visitas: (p) => [...visitas.values()].filter((v) => v.sistemaId === p.id && (m.usuario()?.rol !== 'cliente' || v.estado === 'cerrada' || v.estado === 'programada')).sort(recientes).map(resumida),
    crearVisita: (p) => { const e = p.entrada!; return resumida(visita(nuevo(), m.semilla(p.id), { tipo: e.tipo, estado: 'programada', programada: e.programada, motivo: e.motivo ?? null, alertaId: e.alertaId ?? null, solicitudId: e.solicitudId ?? null, hallazgoId: e.hallazgoId ?? null })) },
    visita: (p) => entera(una(p.id)),
    pendientes: () => [...visitas.values()].filter((v) => v.estado !== 'cerrada' && v.estado !== 'cancelada').sort((a, b) => -recientes(a, b)).map(resumida),
    empezarVisita: (p) => { const v = una(p.id); if (v.estado === 'programada') v.estado = 'en_curso'; v.lecturaInversor ??= m.lectura(sistemaDe(v)); return entera(v) },
    responder: (p) => { const v = borrador(p.id); Object.assign(v.respuestas, p.entrada!.respuestas); return entera(v) },
    subirFoto: () => no('multipart', 'Esta ruta no va en JSON.', 400),
    borrarFoto: (p) => { for (const v of visitas.values()) { const i = v.fotos.findIndex((f) => f.id === p.id); if (i >= 0) v.fotos.splice(i, 1) } return null },
    anotarHallazgo: (p) => {
      const v = borrador(p.id), { clienteId, ...e } = p.entrada!, ya = clienteId ? enviados.get(clienteId) : undefined
      if (ya) return ya as Api.Hallazgo
      const h: Api.Hallazgo = { id: nuevo(), ...e, estado: 'abierto', fotos: [] }
      v.hallazgos.push(h); if (clienteId) enviados.set(clienteId, h)
      return h
    },
    enviarVisita: (p) => {
      const v = borrador(p.id), faltan = faltantes(v.plantilla, ctx(sistemaDe(v)), v.respuestas, v.fotos.map((f) => f.campo))
      if (faltan.length) throw new ErrorDatos(422, 'incompleta', `Faltan ${faltan.length} cosas.`, faltan)
      v.estado = 'pendiente_validacion'
      return entera(v)
    },
    guardarCambios: async (p) => {
      const v = borrador(p.id), eq = sistemaDe(v).sistema.equipos, cat = await catalogo()
      v.cambios = p.entrada!.map((c) => { const sale = eq.find((q) => q.id === c.equipoId), entra = cat.find((q) => q.id === c.catalogoId)?.displayName; const nombre = sale ? `${sale.marca} ${sale.modelo}` : ''; return { accion: c.accion, equipoId: c.equipoId, catalogoId: c.catalogoId, cantidad: c.cantidad ?? 1, serie: c.serie ?? null, nota: c.nota ?? null, descripcion: c.accion === 'agregado' ? `Entra ${entra}` : c.accion === 'retirado' ? `Sale ${nombre}` : `Sale ${nombre}, entra ${entra}` } })
      return entera(v)
    },
    cerrarVisita: (p) => { const v = una(p.id), e = p.entrada!; Object.assign(v, { estado: 'cerrada', cerrada: iso(m.ahora()), resumen: e.resumen, salud: e.salud }); return entera(v) },

    cotizaciones: (p) => cotizaciones.filter((c) => c.sistemaId === p.id),
    facturas: (p) => facturas.filter((f) => f.sistemaId === p.id),
    coberturaHallazgo: (p) => cobertura(p.id),
    cotizarHallazgo: (p) => {
      const { v, h } = hallazgo(p.id), c = cobertura(p.id).cubierto
      const q: Api.Cotizacion = { id: nuevo(), numero: `C-00${43 + cotizaciones.length}`, sistemaId: v.sistemaId, visitaId: v.id, hallazgoId: h.id, ...precio(p.entrada!.lineas, !!c), moneda: p.entrada!.moneda ?? 'DOP', motivo: h.titulo, estado: 'enviada', vence: dia(t0 + 30 * DIA), retornoAnios: null, cubierto: c }
      cotizaciones.unshift(q); h.estado = 'en_cotizacion'
      return q
    },
    responderCotizacion: (p) => { const c = cotizaciones.find((x) => x.id === p.id) ?? no('no_existe', 'No existe.', 404); c.estado = p.entrada!.acepta ? 'aceptada' : 'rechazada'; return c },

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
    aplicarEscaneo: (p) => m.sistema(m.semilla((escaneos.get(p.id!) ?? no('no_existe', 'No existe.', 404)).sistemaId)),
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

/** Escaneo profundo inventado, con la forma del de verdad: secciones, un aviso, un hueco y lo que se deduce. */
export function escaneado(l: Api.Lectura | null, s: Semilla): Pick<Api.Escaneo, 'secciones' | 'deducido'> {
  const v = l?.valores ?? {}, n = (k: string, u: string, d = 0) => (typeof v[k] === 'number' ? `${(v[k] as number).toFixed(d)} ${u}` : null), inv = s.sistema.equipos.find((q) => q.tipo === 'inversor')
  const f = (clave: string, etiqueta: string, valor: string | null, nivel: 'normal' | 'aviso' | 'critica' = 'normal') => ({ clave, etiqueta, valor, nivel })
  return {
    secciones: [
      { titulo: 'Paneles', filas: [f('pv.potencia', 'Potencia', n('pv.potencia', 'W')), f('pv.1.tension', 'Tensión 1', '312.4 V'), f('pv.1.corriente', 'Corriente 1', '8.1 A'), f('pv.2.tension', 'Tensión 2', '309.8 V'), f('pv.2.corriente', 'Corriente 2', '5.2 A', 'aviso')] },
      ...(s.planta.bateriaKwh ? [{ titulo: 'Batería', filas: [f('bateria.soc', 'Carga', n('bateria.soc', '%')), f('bateria.soh', 'Salud', n('bateria.soh', '%')), f('bateria.tension', 'Tensión', '53.1 V'), f('bateria.temperatura', 'Temperatura', n('bateria.temperatura', '°C', 1)), f('bateria.ciclos', 'Ciclos', n('bateria.ciclos', '')), f('bateria.celda.max', 'Celda más alta', null)] }] : []),
      { titulo: 'Red', filas: [f('red.tension', 'Tensión', n('red.tension', 'V', 1)), f('red.frecuencia', 'Frecuencia', n('red.frecuencia', 'Hz', 2))] },
      { titulo: 'Inversor', filas: [f('inversor.temperatura', 'Temperatura', n('inversor.temperatura', '°C', 1)), f('falla.1', 'Fallas', v['inversor.estado'] === 'falla' ? 'E08' : '0', v['inversor.estado'] === 'falla' ? 'critica' : 'normal')] },
    ],
    deducido: [
      { campo: 'Modelo del inversor', valor: `${inv?.marca ?? ''} ${inv?.modelo ?? ''}`.trim(), coincide: true, aplicable: false }, { campo: 'Serie del inversor', valor: 'DEMO000012', coincide: null, aplicable: true },
      { campo: 'Batería', valor: s.planta.bateriaKwh ? 'Detectada (53.1 V)' : 'No detectada', coincide: true, aplicable: false }, { campo: 'Strings con tensión', valor: '2', coincide: s.sistema.strings.length === 2, aplicable: false },
    ],
  }
}
