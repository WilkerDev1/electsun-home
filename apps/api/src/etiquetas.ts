/**
 * Cómo se lee en español cada valor de los contratos, para los desplegables de las tablas y para el CSV. Un valor que
 * no esté aquí sale con sus guiones como espacios.
 */
const ETIQUETAS: Record<string, string> = {
  inyeccion: 'Inyección', hibrido: 'Híbrido', aislado: 'Aislado',
  panel: 'Panel', inversor: 'Inversor', bateria: 'Batería', monitoreo: 'Monitoreo', otro: 'Otro',
  apagon: 'Corte de red', voltaje_calle: 'Tensión de red', suelto_de_calle: 'Desconectado de la red', sin_conexion: 'Sin conexión', bateria_baja: 'Batería baja', bateria_caliente: 'Temperatura alta en la batería',
  bateria_sin_lectura: 'Batería sin lectura', inversor_caliente: 'Temperatura alta en el inversor', falla_equipo: 'Falla de equipo', aviso_equipo: 'Aviso de equipo',
  garantia: 'Garantía', contrato: 'Contrato',
  puesta_en_marcha: 'Puesta en marcha', preventiva: 'Preventiva', correctiva: 'Correctiva',
  programada: 'Programada', en_curso: 'En curso', pendiente_validacion: 'Por validar', cerrada: 'Cerrada', cancelada: 'Cancelada',
  vigente: 'Vigente', por_vencer: 'Por vencer', vencida: 'Vencida', sin_garantia: 'Sin garantía anotada',
  borrador: 'Borrador', enviada: 'Enviada', aceptada: 'Aceptada', rechazada: 'Rechazada', pendiente: 'Pendiente', pagada: 'Pagada', cubierta: 'Cubierta',
  problema: 'Problema', revision: 'Revisión', mantenimiento: 'Mantenimiento', expansion: 'Ampliación', en_proceso: 'En proceso',
  efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta', cheque: 'Cheque',
}
/** Estas dos comparten palabras con otras listas y dicen otra cosa. */
export const GRAVEDAD = { critica: 'Crítica', aviso: 'Aviso', info: 'Información' } as const
export const ESTADO_SISTEMA = { falla: 'Con falla', aviso: 'Con aviso', sin_conexion: 'Sin conexión', sin_datos: 'Sin datos', bien: 'Bien' } as const

export function etiqueta(valor: string): string {
  if (Object.hasOwn(ETIQUETAS, valor)) return ETIQUETAS[valor]!
  const t = valor.replaceAll('_', ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}
