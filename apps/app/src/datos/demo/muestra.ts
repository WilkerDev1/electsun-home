import type { Api } from '@electsun/contratos'
import { useReloj } from '@/reloj/Reloj'
import { simular } from './planta'
import { SEMILLAS, uuid } from './semillas'

/** Datos fijos y ficticios para el muestrario: no dependen de la fuente en uso. */
export function useDatosMuestra() {
  const { jornada, lugar } = useReloj(), s = SEMILLAS[0]!
  const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
  const alerta = (k: number, gravedad: Api.Alerta['gravedad'], titulo: string, detalle: string, accion: Api.Alerta['accion'], desde: number, hasta: number | null = null): Api.Alerta =>
    ({ id: uuid(9100 + k), codigo: 'muestra', gravedad, titulo, detalle, accion, tecnico: null, desde: hace(desde), hasta: hasta === null ? null : hace(hasta) })
  const visita = (k: number, v: Partial<Api.VisitaResumen>): Api.VisitaResumen =>
    ({ id: uuid(9200 + k), sistemaId: s.sistema.id, sistema: s.sistema.nombre, sector: s.sistema.sector, tipo: 'preventiva', estado: 'cerrada', programada: '2026-09-18T15:00:00Z', cerrada: '2026-09-18T15:00:00Z', tecnico: null, resumen: null, salud: null, portada: null, motivo: null, alertaId: null, solicitudId: null, hallazgoId: null, avance: 1, ...v })
  const salud: Api.Salud = {
    puntaje: 78, estado: 'atencion', resumen: 'Los paneles rinden algo menos', calculada: hace(5), ultimaVisita: null, historial: [],
    componentes: [
      { clave: 'produccion', etiqueta: 'Producción', peso: 40, puntaje: 68, explicacion: 'Produce menos de lo esperado este mes' }, { clave: 'equipos', etiqueta: 'Equipos', peso: 25, puntaje: 100, explicacion: 'Sin fallas en 30 días' },
      { clave: 'bateria', etiqueta: 'Batería', peso: 15, puntaje: null, explicacion: 'La batería no da este dato' }, { clave: 'mantenimiento', etiqueta: 'Mantenimiento', peso: 20, puntaje: 55, explicacion: 'Toca limpiar los paneles' },
    ],
  }
  return {
    dia: simular(s.planta, jornada, lugar, 1435), salud, equipos: s.sistema.equipos,
    alertas: [
      alerta(1, 'info', 'Se fue la luz', 'La batería mantiene la casa. No tienes que hacer nada.', 'ninguna', 47), alerta(2, 'critica', 'El inversor reporta una falla', 'Escríbenos para revisarlo.', 'contactar', 130),
      alerta(3, 'aviso', 'Batería baja', 'Reduce el consumo hasta que vuelva la luz.', 'ninguna', 9), alerta(4, 'info', 'El voltaje de la calle estuvo bajo', 'Duró 12 minutos.', 'ninguna', 4400, 4388),
    ],
    visitas: [visita(1, { estado: 'programada', programada: '2027-01-14T14:00:00Z', cerrada: null, motivo: 'Limpieza y revisión' }), visita(2, { resumen: 'Paneles limpios y conexiones ajustadas. Todo produce como debe.', salud: 92 }), visita(3, { tipo: 'puesta_en_marcha', programada: '2025-03-14T15:00:00Z', cerrada: '2025-03-14T15:00:00Z', resumen: 'Sistema instalado y probado.' })],
  }
}
