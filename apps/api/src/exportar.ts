/**
 * Las series y las tablas como CSV. Se arman desde la respuesta ya validada y recortada para esa cuenta: en el CSV
 * no puede salir nada que no salga en el JSON. Las horas van en la hora del lugar; un dato que falta, en blanco.
 */
import { encendida, type Api, type Funcion, type NombreApi, type Salida } from '@electsun/contratos'
import { tabla, type Columna } from './csv.ts'
import { fechaHora } from './dominio/tiempo.ts'
import { ESTADO_SISTEMA, etiqueta, GRAVEDAD } from './etiquetas.ts'

export interface Lugar { zona: string; hoy: string; apagadas?: ReadonlySet<Funcion> }
export interface Archivo { nombre: string; texto: string }
type Consulta = { periodo?: string; tramo?: 'horas' | 'dias' }
type Exportar<K extends NombreApi> = (s: Salida<K>, lugar: Lugar, consulta: Consulta) => Archivo

const v = (d: Api.Dato | null) => d?.valor ?? null
const leer = (x: string | null | undefined) => (x ? etiqueta(x) : null)
const con = (zona: string) => (t: string | null | undefined) => (t ? fechaHora(new Date(t), zona) : null)
const archivo = <T>(nombre: string, columnas: Columna<T>[], filas: T[]): Archivo => ({ nombre: `${nombre}.csv`, texto: tabla(columnas, filas) })
const unidad = (titulo: string, u: string | null) => (u ? `${titulo} (${u})` : titulo)

export const EXPORTAR: { [K in NombreApi]?: Exportar<K> } = {
  historia: (s, l) => {
    const t = con(l.zona), u = s.unidad
    return archivo(`historia-${s.periodo}-${l.hoy}`, [
      [s.periodo === 'dia' ? 'Momento' : 'Desde', (p) => t(p.ts)],
      [`Sol (${u})`, (p) => p.pv],
      [`Consumo (${u})`, (p) => p.carga],
      [`Red neto (${u})`, (p) => p.red],
      [`Batería neto (${u})`, (p) => p.bateria],
      ['Carga de la batería (%)', (p) => p.soc],
      [`Del sol (${u})`, (p) => p.origen?.solar],
      [`De la batería (${u})`, (p) => p.origen?.bateria],
      [`De la red (${u})`, (p) => p.origen?.red],
      ['Sin red (min)', (p) => p.sinLuzMin],
    ], s.puntos)
  },
  salud: (s, l) => archivo(`salud-${l.hoy}`, [['Fecha', (p) => p.fecha], ['Salud (0 a 100)', (p) => p.puntaje]], s.historial),
  clima: (s, l, q) => {
    const t = con(l.zona), fuente = s.atribucion ?? s.fuente
    if (q.tramo === 'dias') {
      return archivo(`clima-7-dias-${l.hoy}`, [
        ['Fecha', (d) => d.fecha],
        ['Condición', (d) => leer(d.condicion)],
        ['Mínima (°C)', (d) => d.temperaturaMinC],
        ['Máxima (°C)', (d) => d.temperaturaMaxC],
        ['Humedad (%)', (d) => d.humedadPct],
        ['Viento máximo (km/h)', (d) => d.vientoMaxKmh],
        ['Nubes (0 a 1)', (d) => d.nubes],
        ['Lluvia (mm)', (d) => d.lluviaMm],
        ['UV máximo con cielo despejado', (d) => d.uvMaxDespejado],
        ['Irradiación (kWh/m², estimada)', (d) => d.irradiacionEstimadaKwhM2],
        ['Día completo', (d) => d.completo],
        ['Fuente', () => fuente],
      ], s.dias)
    }
    return archivo(`clima-48-horas-${l.hoy}`, [
      ['Momento', (h) => t(h.ts)],
      ['Horas que cubre', (h) => h.horas],
      ['Condición', (h) => leer(h.condicion)],
      ['Temperatura (°C)', (h) => h.temperaturaC],
      ['Sensación (°C)', (h) => h.sensacionC],
      ['Humedad (%)', (h) => h.humedadPct],
      ['Viento (km/h)', (h) => h.vientoKmh],
      ['Nubes (0 a 1)', (h) => h.nubes],
      ['Lluvia (mm)', (h) => h.lluviaMm],
      ['UV con cielo despejado', (h) => h.uvDespejado],
      ['Irradiancia (W/m², estimada)', (h) => h.irradianciaEstimadaWm2],
      ['Fuente', () => fuente],
    ], s.horas)
  },
  pronostico: (s, l, q) => {
    const t = con(l.zona)
    if (q.tramo === 'dias') {
      return archivo(`pronostico-7-dias-${l.hoy}`, [
        ['Fecha', (d) => d.fecha], ['Esperado (kWh, estimado)', (d) => v(d.kwh)], ['Bajo (kWh)', (d) => d.bajo], ['Alto (kWh)', (d) => d.alto],
      ], s.dias)
    }
    return archivo(`pronostico-horas-${l.hoy}`, [
      ['Momento', (h) => t(h.ts)], ['Esperado (kWh, estimado)', (h) => h.kwh], ['Bajo (kWh)', (h) => h.bajo], ['Alto (kWh)', (h) => h.alto], ['Medido (kWh)', (h) => h.real],
    ], s.horas)
  },
  rendimiento: (s) => archivo(`rendimiento-${s.periodo}-${s.desde}`, [
    ['Fecha', (p) => p.fecha], ['Generado (kWh)', (p) => p.kwh], ['kWh por kWp', (p) => p.kwhPorKwp], ['Esperado (kWh, estimado)', (p) => p.esperadoKwh],
  ], s.puntos),
  ahorro: (s) => archivo(`ahorro-${s.periodo}-${s.actual.desde}`, [
    ['Fecha', (p) => p.fecha],
    ['Generado (kWh)', (p) => v(p.generacionKwh)],
    ['Consumo (kWh)', (p) => v(p.consumoKwh)],
    ['Sin importar de la red (kWh)', (p) => v(p.propioKwh)],
    ['CO2 evitado (kg, estimado)', (p) => v(p.co2Kg)],
    // Al técnico no le llega ningún importe: tampoco la columna.
    s.puntos.some((p) => p.ahorro !== null) && ['Ahorro (RD$, estimado)', (p) => v(p.ahorro)],
  ], s.puntos),
  bateria: (s) => archivo(`bateria-${s.periodo}-${s.desde}`, [
    ['Fecha', (p) => p.fecha], ['Cargado (kWh)', (p) => p.cargadoKwh], ['Usado (kWh)', (p) => p.usadoKwh],
  ], s.puntos),
  calle: (s) => archivo(`calle-${s.periodo}-${s.desde}`, [
    ['Fecha', (p) => p.fecha], ['Sin red (min)', (p) => p.minutosSinLuz], ['Cortes de red', (p) => p.cortes],
  ], s.puntos),
  calor: (s) => archivo(`calor-${s.dato}-${s.desde}`, [
    ['Fecha', (d) => d.fecha],
    ...Array.from({ length: 24 }, (_, h): Columna<Api.Calor['dias'][number]> => [`${String(h).padStart(2, '0')} h (kWh)`, (d) => d.horas[h]]),
  ], s.dias),
  series: (s, l) => {
    const t = con(l.zona)
    return archivo(`series-${s.desde.slice(0, 10)}-${s.hasta.slice(0, 10)}`, [
      ['Momento', (i) => t(s.ts[i])],
      ...s.series.map((x): Columna<number> => [unidad(x.etiqueta, x.unidad), (i) => x.valores[i]]),
    ], s.ts.map((_, i) => i))
  },

  listaSistemas: (s, l) => {
    const t = con(l.zona)
    return archivo(`sistemas-${l.hoy}`, [
      ['Sistema', (f) => f.nombre],
      s.filas.some((f) => f.cliente !== null) && ['Cliente', (f) => f.cliente],
      ['Sector', (f) => f.sector],
      ['Provincia', (f) => f.provincia],
      ['Tipo', (f) => etiqueta(f.tipo)],
      ['Estado', (f) => ESTADO_SISTEMA[f.estado]],
      ['Ahora', (f) => f.situacion.frase],
      ['Potencia (kWp)', (f) => f.potenciaKwp],
      ['Salud (0 a 100)', (f) => f.salud],
      ['Alertas', (f) => f.alertas],
      ['Batería (%)', (f) => v(f.socPct)],
      ['Produciendo (W)', (f) => v(f.produccionW)],
      ['Consumo (W)', (f) => v(f.consumoW)],
      ['Generado hoy (kWh)', (f) => v(f.hoyKwh)],
      ['Rendimiento 7 días (1 = normal)', (f) => v(f.rendimiento)],
      ['Técnico', (f) => f.tecnico?.nombre],
      ['Instalado', (f) => f.instalado],
      ['Última lectura', (f) => t(f.ultimaLectura)],
    ], s.filas)
  },
  listaClientes: (s, l) => {
    const t = con(l.zona)
    return archivo(`clientes-${l.hoy}`, [
      ['Cliente', (f) => f.nombre],
      ['Correo', (f) => f.correo],
      ['Teléfono', (f) => f.telefono],
      ['Sistemas', (f) => f.sistemas.map((x) => x.nombre).join(' / ')],
      ['Provincias', (f) => f.provincias.join(' / ')],
      ['Potencia (kWp)', (f) => f.potenciaKwp],
      ['Alertas', (f) => f.alertas],
      ['Próxima visita', (f) => t(f.proximaVisita)],
      ['Con cuenta', (f) => f.cuenta],
      ['Contacto', (f) => f.contacto?.nombre],
      ['Última visita', (f) => t(f.ultimaVisita ?? null)],
      encendida('planes', l.apagadas ?? []) && ['Planes vigentes', (f) => f.planes && `${f.planes.vigentes} de ${f.planes.de}`],
      ...(encendida('cobros', l.apagadas ?? []) && s.filas.some((f) => f.debe) ? (['DOP', 'USD'] as const).flatMap((m): Columna<Api.FilaCliente>[] => [
        [`Debe (${m})`, (f) => f.debe?.find((d) => d.moneda === m)?.total], [`Debe desde (${m})`, (f) => f.debe?.find((d) => d.moneda === m)?.desde],
      ]) : []),
      ['Cliente desde', (f) => f.desde],
    ], s.filas)
  },
  listaVisitas: (s, l) => {
    const t = con(l.zona)
    return archivo(`visitas-${l.hoy}`, [
      ['Programada', (f) => t(f.programada)],
      ['Sistema', (f) => f.sistema],
      s.filas.some((f) => f.cliente !== null) && ['Cliente', (f) => f.cliente],
      ['Sector', (f) => f.sector],
      ['Provincia', (f) => f.provincia],
      ['Tipo', (f) => etiqueta(f.tipo)],
      ['Estado', (f) => etiqueta(f.estado)],
      ['Técnico', (f) => f.tecnico],
      ['Motivo', (f) => f.motivo],
      ['Cerrada', (f) => t(f.cerrada)],
      ['Salud (0 a 100)', (f) => f.salud],
      ['Resumen', (f) => f.resumen],
    ], s.filas)
  },
  listaAlertas: (s, l) => {
    const t = con(l.zona)
    return archivo(`alertas-${l.hoy}`, [
      ['Desde', (f) => t(f.alerta.desde)],
      ['Hasta', (f) => t(f.alerta.hasta)],
      ['Sistema', (f) => f.sistema],
      ['Provincia', (f) => f.provincia],
      ['Gravedad', (f) => GRAVEDAD[f.alerta.gravedad]],
      ['Asunto', (f) => etiqueta(f.alerta.asunto)],
      ['Alerta', (f) => f.alerta.titulo],
      ['Detalle', (f) => f.alerta.detalle],
      s.filas.some((f) => f.alerta.tecnico !== null) && ['Técnico', (f) => f.alerta.tecnico],
    ], s.filas)
  },
  listaEquipos: (s, l) => archivo(`equipos-${l.hoy}`, [
    ['Sistema', (f) => f.sistema],
    ['Tipo', (f) => etiqueta(f.tipo)],
    ['Marca', (f) => f.marca],
    ['Modelo', (f) => f.modelo],
    ['Cantidad', (f) => f.cantidad],
    ['Serie', (f) => f.serie],
    ['Instalado', (f) => f.instalado],
    ['Garantía hasta', (f) => f.garantiaVence],
    ['Garantía', (f) => etiqueta(f.garantiaEstado ?? 'sin_garantia')],
  ], s.filas),
  listaCotizaciones: (s, l) => archivo(`cotizaciones-${l.hoy}`, [
    ['Número', (f) => f.numero],
    ['Sistema', (f) => f.sistema],
    s.filas.some((f) => f.cliente !== null) && ['Cliente', (f) => f.cliente],
    ['Motivo', (f) => f.motivo],
    ['Estado', (f) => etiqueta(f.estado)],
    ['Vence', (f) => f.vence],
    ['Moneda', (f) => f.moneda],
    ['Total', (f) => f.total],
  ], s.filas),
  listaCotizacionesTodas: (s, l) => archivo(`cotizaciones-${l.hoy}`, [
    ['Número', (f) => f.numero],
    ['Sistema', (f) => f.sistema ?? 'Sin sistema'],
    s.filas.some((f) => f.cliente !== null) && ['Cliente', (f) => f.cliente],
    ['Motivo', (f) => f.motivo],
    ['Estado', (f) => etiqueta(f.estado)],
    ['Vence', (f) => f.vence],
    ['Moneda', (f) => f.moneda],
    ['Total', (f) => f.total],
  ], s.filas),
  listaSolicitudes: (s, l) => {
    const t = con(l.zona)
    return archivo(`solicitudes-${l.hoy}`, [
      ['Pedida', (f) => t(f.creada)],
      ['Sistema', (f) => f.sistema],
      ['Sector', (f) => f.sector],
      ['Cliente', (f) => f.cliente],
      ['Tipo', (f) => etiqueta(f.tipo)],
      ['Detalle', (f) => f.detalle],
      ['Estado', (f) => etiqueta(f.estado)],
      ['Visita', (f) => (f.visita ? t(f.visita.programada) : null)],
      ['Técnico', (f) => f.visita?.tecnico ?? null],
      ['Cerrada', (f) => (f.cerrada ? t(f.cerrada.ts) : null)],
      ['Atendida por', (f) => f.cerrada?.por ?? null],
      ['Nota', (f) => f.nota],
    ], s.filas)
  },
  listaFacturas: (s, l) => archivo(`facturas-${l.hoy}`, [
    ['Número', (f) => f.numero],
    ['Sistema', (f) => f.sistema],
    s.filas.some((f) => f.cliente !== null) && ['Cliente', (f) => f.cliente],
    ['Concepto', (f) => f.concepto ?? null],
    s.filas.some((f) => f.comprobante) && ['Comprobante', (f) => f.comprobante ?? null],
    ['Estado', (f) => etiqueta(f.estado)],
    ['Emitida', (f) => f.emitida],
    ['Moneda', (f) => f.moneda],
    ['Total', (f) => f.total],
    ['Pagada', (f) => f.pagada],
    ['Forma de pago', (f) => leer(f.formaPago)],
  ], s.filas),
}
