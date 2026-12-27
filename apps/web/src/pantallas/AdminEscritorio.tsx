import { useMemo, type ReactNode } from 'react'
import { usar } from '../contexto'
import { tituloDia } from '../datos/app.ts'
import { FLOTA } from '../datos/flota.ts'
import { Panel } from '../panel/Panel'
import type { Puesta } from '../panel/rejilla.ts'
import { usePanel, type Tarjeta } from '../panel/usePanel'
import { Escritorio } from '../ui/Escritorio'
import { CeldaCargaEquipo, CeldaCobros, CeldaContratos, CeldaCotizado, CeldaDinero, CeldaRinde, CeldaSolicitudes, EquipoHoy } from './admin/piezas'
import { CeldaHitos } from './admin/Hitos'
import { verVisita } from './admin/comun'
import { useOperacion } from './TecnicoEscritorio'
import { PrimerPaso } from './PrimerPaso'

const B = (x: ReactNode, c = '') => <div className={`bloque llena ${c}`}>{x}</div>, N = 'Negocio', E = 'Equipo', F = 'Flota'
/** Lo propio de la oficina. Lo demás —mapa, tabla, ficha, avisos— es lo mismo que usa el técnico. */
function useTarjetas() {
  const c = usar(), { ir, tocarSistema, panel } = c, { tarjetas: O, doblada } = useOperacion(false), va = (id: string) => (de?: string) => ir({ id, de })
  const mias = useMemo<Tarjeta[]>(() => [
    { id: 'equipo', nombre: 'El equipo', n: 'personas', grupo: E, tallas: [{ w: 13, h: 6 }, { w: 16, h: 6 }, { w: 24, h: 6 }], pinta: () => B(<EquipoHoy abrir={(id) => verVisita(c, id)} />) },
    { id: 'dinero', nombre: 'Dinero', n: 'billete', grupo: N, tallas: [{ w: 8, h: 6 }, { w: 11, h: 6 }], pinta: () => B(<CeldaDinero al={(q) => ir({ id: q })} />, 'ad-din-b') },
    { id: 'solicitudes', nombre: 'Solicitudes', n: 'ayuda', grupo: N, tallas: [{ w: 7, h: 6 }, { w: 9, h: 6 }], pinta: () => B(<CeldaSolicitudes abrir={va('solicitudes')} />, 'rueda-v') },
    { id: 'cotizado', nombre: 'Cotizaciones', n: 'factura', grupo: N, tallas: [{ w: 7, h: 6 }, { w: 10, h: 6 }], pinta: () => B(<CeldaCotizado abrir={va('cotizaciones')} />) },
    { id: 'cobros', nombre: 'Por cobrar', n: 'billete', grupo: N, tallas: [{ w: 8, h: 6 }, { w: 11, h: 6 }], pinta: () => B(<CeldaCobros abrir={va('cobros')} />, 'rueda-v') },
    { id: 'contratos', nombre: 'Contratos', n: 'documento', grupo: N, tallas: [{ w: 8, h: 8 }, { w: 9, h: 9 }], pinta: () => B(<CeldaContratos abrir={va('contratos')} />) },
    { id: 'rinde', nombre: 'Rendimiento', n: 'grafica', grupo: F, tallas: [{ w: 12, h: 8 }, { w: 16, h: 8 }, { w: 24, h: 10 }], pinta: () => B(<CeldaRinde sel={panel?.id} elegir={(id) => tocarSistema(id)} />) },
    { id: 'hitos', nombre: 'Hitos', n: 'hoja', grupo: F, tallas: [{ w: 10, h: 6 }, { w: 13, h: 6 }], pinta: () => B(<CeldaHitos />, 'hito') },
    { id: 'cargaeq', nombre: 'Carga del equipo', n: 'reloj', grupo: E, tallas: [{ w: 8, h: 5 }, { w: 10, h: 5 }], pinta: () => B(<CeldaCargaEquipo abrir={va('tecnicos')} />) },
  ], [ir, tocarSistema, panel?.id]) // eslint-disable-line
  return { tarjetas: [...mias, ...O.filter((t) => !['agenda', 'ruta', 'carga', 'atajos'].includes(t.id))], doblada }
}
const FABRICA: Puesta[] = [['equipo', 1], ['dinero', 0], ['mapa', 0], ['solicitudes', 0], ['cotizado', 0], ['necesitan', 1], ['rinde', 1], ['contratos', 0], ['hitos', 0], ['tabla', 1], ['cobros', 0], ['links', 0], ['cargaeq', 1], ['flota', 1], ['actividad', 1], ['vence', 1]].map(([id, t]) => ({ id: id as string, t: t as number }))
export function AdminEscritorio() {
  const { tarjetas, doblada } = useTarjetas(), P = usePanel(tarjetas, FABRICA)
  return <Escritorio titulo={tituloDia(true)} panel={P}>{!FLOTA.length && <PrimerPaso corta />}<div className="tablero-p"><Panel p={P} dobla={doblada ? 'ficha' : undefined} /></div></Escritorio>
}
