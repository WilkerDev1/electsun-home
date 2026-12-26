import { useMemo } from 'react'
import { Image } from 'react-native'
import type { Api } from '@electsun/contratos'
import { EDIFICIOS } from '@/escena/catalogo'
import { useReloj } from '@/reloj/Reloj'
import type { Pendiente } from '../cola'
import type { Jornada, Lugar } from '@/reloj/sol'
import { fotoDemo } from './fotos'
import { simular } from './planta'
import { SEMILLAS, uuid } from './semillas'
import { escaneado } from './servicios'
import { sinDatos, situar } from './situacion'

const imagen = (r: unknown) => (typeof r === 'number' ? Image.resolveAssetSource(r)?.uri ?? '' : typeof r === 'string' ? r : (r as { uri: string }).uri)

/** Datos fijos y ficticios para el muestrario: no dependen de la fuente en uso. */
export function useDatosMuestra() {
  const { jornada, lugar } = useReloj()
  return useMemo(() => crear(jornada, lugar), [jornada, lugar])
}
function crear(jornada: Jornada, lugar: Lugar) {
  const s = SEMILLAS[0]!
  const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
  const alerta = (k: number, asunto: Api.Asunto, gravedad: Api.Alerta['gravedad'], titulo: string, detalle: string, accion: Api.Alerta['accion'], desde: number, hasta: number | null = null): Api.Alerta =>
    ({ id: uuid(9100 + k), codigo: 'muestra', asunto, gravedad, titulo, detalle, accion, tecnico: null, desde: hace(desde), hasta: hasta === null ? null : hace(hasta) })
  const visita = (k: number, v: Partial<Api.VisitaResumen>): Api.VisitaResumen =>
    ({ id: uuid(9200 + k), sistemaId: s.sistema.id, sistema: s.sistema.nombre, sector: s.sistema.sector, tipo: 'preventiva', estado: 'cerrada', programada: '2026-09-18T15:00:00Z', cerrada: '2026-09-18T15:00:00Z', tecnico: null, resumen: null, salud: null, portada: null, contacto: null, motivo: null, alertaId: null, solicitudId: null, hallazgoId: null, avance: 1, ...v })
  const salud: Api.Salud = {
    puntaje: 78, estado: 'atencion', resumen: 'Los paneles rinden algo menos', calculada: hace(5), ultimaVisita: null, historial: [],
    componentes: [
      { clave: 'produccion', etiqueta: 'Producción', peso: 40, puntaje: 68, explicacion: 'Produce menos de lo esperado este mes' }, { clave: 'equipos', etiqueta: 'Equipos', peso: 25, puntaje: 100, explicacion: 'Sin fallas en 30 días' },
      { clave: 'bateria', etiqueta: 'Batería', peso: 15, puntaje: null, explicacion: 'La batería no da este dato' }, { clave: 'mantenimiento', etiqueta: 'Mantenimiento', peso: 20, puntaje: 55, explicacion: 'Toca limpiar los paneles' },
    ],
  }
  const strings = s.sistema.strings, foto = (k: number, campo: string, rotulo: string, tipo: Api.Foto['tipo']): Api.Foto => ({ id: uuid(9300 + k), url: fotoDemo(campo), tipo, rotulo, tomada: hace(30), sha256: '', campo })
  const lectura: Api.Lectura = { ts: hace(2), origen: 'emulado', antigua: false, fallidas: [], valores: { 'pv.potencia': 4210, 'carga.potencia': 1390, 'red.potencia': -640, 'red.tension': 238.4, 'red.frecuencia': 60, 'bateria.soc': 82, 'bateria.soh': 98, 'bateria.temperatura': 31.5, 'bateria.ciclos': 412, 'inversor.temperatura': 47.2, 'inversor.estado': 'falla' } }
  const papel = (lineas: Api.Factura['lineas'], cubierto = false) => { const subtotal = lineas.reduce((a, l) => a + l.cantidad * l.precio, 0), impuesto = Math.round(subtotal * 0.18); return { moneda: 'DOP' as const, lineas, subtotal, impuesto, total: cubierto ? 0 : subtotal + impuesto } }
  const cliente = (i: number, x: Partial<Api.SistemaResumen>): Api.SistemaResumen => { const q = SEMILLAS[i]!; return { id: q.sistema.id, nombre: q.sistema.nombre, tipo: q.sistema.tipo, escena: q.sistema.escena, sector: q.sistema.sector, potenciaKwp: q.sistema.potenciaKwp, salud: q.salud, alertasActivas: 0, averiado: null, cliente: q.cliente, monitoreo: { linkId: 'EL-DEMO-0001', enLinea: true, origen: 'emulado', metodo: 'qr', inversorDetectado: null, ultimaLectura: hace(1) }, situacion: situar({ pv: 4210, carga: 1390, red: -640, bateria: null, soc: null }, { tipo: q.sistema.tipo, sinLuz: false, bateriaKwh: 0, nube: null, minuto: 1240 }), ...x } }
  const contacto = (nombre: string, sector: string) => ({ nombre, telefono: '809-555-0100', direccion: `Calle de ejemplo, ${sector}`, latitud: lugar.latitud, longitud: lugar.longitud })
  return {
    lectura, escaneo: escaneado(lectura, s), historial: ['2026-04-01', '2026-05-01', '2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'].map((fecha, i) => ({ fecha, puntaje: [88, 86, 81, 74, 71, 92, 93, 94, 92][i]! })),
    solicitudes: [{ id: uuid(9401), tipo: 'problema', detalle: 'Anoche se apagó dos veces.', creada: hace(190), estado: 'en_proceso', alertaId: null, equipoId: null }, { id: uuid(9402), tipo: 'mantenimiento', detalle: '', creada: hace(12_000), estado: 'cerrada', alertaId: null, equipoId: null }] satisfies Api.Solicitud[],
    cotizaciones: [
      { id: uuid(9501), numero: 'C-0042', sistemaId: s.sistema.id, visitaId: null, hallazgoId: null, ...papel([{ concepto: 'Protector de sobretensión', cantidad: 1, precio: 8500 }, { concepto: 'Instalación', cantidad: 1, precio: 3500 }]), motivo: 'Falta un protector de sobretensión', estado: 'enviada', vence: '2027-01-20', retornoAnios: null, cubierto: null },
      { id: uuid(9502), numero: 'C-0031', sistemaId: s.sistema.id, visitaId: null, hallazgoId: null, ...papel([{ concepto: 'Cambio de conector dañado', cantidad: 2, precio: 950 }], true), motivo: 'Conector dañado en un panel', estado: 'aceptada', vence: '2026-10-18', retornoAnios: null, cubierto: 'contrato' },
    ] satisfies Api.Cotizacion[],
    factura: { id: uuid(9503), numero: 'F-0118', sistemaId: s.sistema.id, visitaId: null, cotizacionId: null, ...papel([{ concepto: 'Limpieza de paneles', cantidad: 12, precio: 250 }]), estado: 'pendiente', emitida: '2026-12-18' } satisfies Api.Factura,
    clientes: [
      cliente(6, { alertasActivas: 1, situacion: situar({ pv: 0, carga: 900, red: 900, bateria: null, soc: null }, { tipo: 'inyeccion', sinLuz: false, bateriaKwh: 0, nube: null, minuto: 1240, falla: true }) }), cliente(4, { salud: null, alertasActivas: 1, situacion: sinDatos('Sin conexión desde las 11:40 am', 'hibrido', true, uuid(9001)) }),
      cliente(3, { salud: 64, alertasActivas: 1, situacion: { ...situar({ pv: 900, carga: 1390, red: 490, bateria: null, soc: null }, { tipo: 'inyeccion', sinLuz: false, bateriaKwh: 0, nube: null, minuto: 1240 }), tono: 'aviso', frase: 'Produce menos de lo esperado', fraseCampo: 'Produce menos de lo esperado' } }), cliente(5, { salud: null, monitoreo: null, situacion: sinDatos('Tu sistema aún no está conectado', 'inyeccion', false, null, 'El sistema aún no está conectado') }), cliente(0, {}),
    ],
    delDia: [
      visita(11, { estado: 'programada', tipo: 'correctiva', cerrada: null, programada: hace(-40), motivo: 'El inversor avisa de una falla', contacto: contacto('Cliente de ejemplo 4', 'Los Prados') }), visita(12, { estado: 'en_curso', cerrada: null, programada: hace(-160), avance: 0.42, motivo: 'Produce menos de lo esperado', contacto: contacto('Cliente de ejemplo 1', 'Naco') }), visita(13, { estado: 'pendiente_validacion', cerrada: null, programada: hace(1600), contacto: contacto('Cliente de ejemplo 3', 'Gazcue') }),
    ],
    contexto: { tipo: s.sistema.tipo, string: strings.map((q) => ({ id: q.id, nombre: q.nombre })), bateria: s.sistema.equipos.filter((q) => q.tipo === 'bateria').map((q) => ({ id: q.id, nombre: q.modelo })) },
    respuestas: { cielo: 'despejado', suciedad: 'polvo', tierra_ok: false, terminales_ok: false, v_l1_l2: 256, ...Object.fromEntries(strings.flatMap((q, i) => [[`string_corriente#${q.id}`, i ? 9.8 : 13.1], [`string_voltaje#${q.id}`, i ? 309.8 : 312.4]])) } as Record<string, Api.Respuesta>,
    fotos: [foto(1, 'antes_paneles', 'Paneles', 'antes'), foto(2, 'suciedad', 'Suciedad', 'danio')], fotoNoche: imagen(EDIFICIOS.casa.noche),
    hallazgos: [{ id: uuid(9601), tipo: 'averia', severidad: 'alta', titulo: 'Tierra desconectada', descripcion: 'El cable de tierra del inversor está suelto.', estado: 'abierto', fotos: [] }, { id: uuid(9602), tipo: 'sombra', severidad: 'media', titulo: 'Sombra de una mata', descripcion: 'Tapa dos paneles desde las 3 pm.', estado: 'en_cotizacion', fotos: [] }, { id: uuid(9603), tipo: 'mejora', severidad: 'baja', titulo: 'Falta un protector de sobretensión', descripcion: '', estado: 'resuelto', fotos: [] }] satisfies Api.Hallazgo[],
    cambios: [{ accion: 'reemplazado', equipoId: s.sistema.equipos[1]!.id, catalogoId: 'x', cantidad: 1, serie: 'DEMO000099', nota: 'Garantía del fabricante', descripcion: 'Sale el inversor anterior, entra uno nuevo de 8 kW' }] satisfies Api.CambioEquipo[],
    pendientes: [{ tipo: 'foto', visitaId: '', foto: { uri: '', tipo: 'antes', rotulo: '', campo: '', clienteId: 'a' } }, { tipo: 'foto', visitaId: '', foto: { uri: '', tipo: 'antes', rotulo: '', campo: '', clienteId: 'b' } }] satisfies Pendiente[],
    dia: simular(s.planta, jornada, lugar, 1435), salud, equipos: s.sistema.equipos,
    alertas: [
      alerta(1, 'apagon', 'info', 'Se fue la luz', 'Tu casa sigue con energía. No tienes que hacer nada.', 'ninguna', 47), alerta(2, 'falla_equipo', 'critica', 'El inversor reporta una falla', 'Escríbenos para revisarlo hoy.', 'contactar', 130),
      alerta(3, 'bateria_baja', 'aviso', 'Queda poca batería', 'Apaga lo que no necesites.', 'ninguna', 9), alerta(4, 'voltaje_calle', 'info', 'El voltaje de la calle estuvo bajo', 'Duró 12 minutos.', 'ninguna', 4400, 4388),
    ],
    visitas: [visita(1, { estado: 'programada', programada: '2027-01-14T14:00:00Z', cerrada: null, motivo: 'Limpieza y revisión' }), visita(2, { resumen: 'Paneles limpios y conexiones ajustadas. Todo produce como debe.', salud: 92 }), visita(3, { tipo: 'puesta_en_marcha', programada: '2025-03-14T15:00:00Z', cerrada: '2025-03-14T15:00:00Z', resumen: 'Sistema instalado y probado.' })],
  }
}
