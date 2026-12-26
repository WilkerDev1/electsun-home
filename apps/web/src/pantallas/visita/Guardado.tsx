import { Icono } from '../../iconos'
import { olvidaRechazos } from '../../datos/app.ts'
import { useSenal } from './almacen.ts'

/** Siempre dice que está guardado. Sin señal no es un error: es lo normal, y lo que falta por subir se ve en pequeño. */
export function Guardado({ siempre, claro }: { /** Dentro de la visita se ve siempre; fuera, solo si hay algo por subir. */ siempre?: boolean; claro?: boolean }) {
  const { senal, cola, mal, sinDisco, aqui } = useSenal()
  // Lo que el servidor no aceptó, o no cabe en el aparato, no se calla.
  if (mal?.length || sinDisco) return <button type="button" className={`vi-guardado ${claro ? 'claro' : ''}`} data-estado="mal" title={mal?.join('\n')} onClick={() => void olvidaRechazos()}><Icono n="alerta" t={18} /><b>{mal?.length ? 'No entró' : 'Sin espacio'}</b><small>{mal?.length ? `${mal[0]}${mal.length > 1 ? `, y ${mal.length - 1} más` : ''}` : 'No cierres la app hasta tener señal'}</small></button>
  if (!siempre && senal && !cola) return null
  return <span className={`vi-guardado ${claro ? 'claro' : ''}`} role="status" data-estado={!senal ? 'aqui' : cola ? 'sube' : 'listo'}><Icono n={senal && cola ? 'arriba' : 'hecho'} t={18} /><b>Guardado</b><small>{!senal ? (cola ? `Sin señal, ${cola} por subir` : 'Sin señal') : cola ? 'Subiendo' : aqui ? 'Sube al enviar' : 'Subido'}</small></span>
}
