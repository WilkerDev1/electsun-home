/** Todas las tarjetas que un cliente puede tener en una página. Las del tablero de la computadora valen tal cual; aquí solo las que en el teléfono se pintan de otra manera. */
import type { ReactNode } from 'react'
import { usarQuieto } from '../../contexto'
import { diasLeidos } from '../../datos/inicio.ts'
import type { Sistema } from '../../datos/sistemas.ts'
import { Icono } from '../../iconos'
import { delTablero, type Piezas } from '../../panel/piezas'
import { GRAFICA } from '../../panel/useEditor'
import { navega } from '../../ui/Navegacion'
import { CarruselEquipos, CeldaAhorro, CeldaBalance, CeldaBateria, CeldaCalle, CeldaCalor, CeldaClima, CeldaDia, CeldaGeneracion, CeldaHoras, CeldaMes, CeldaPendiente, CeldaPropia, CeldaSalud, CeldasHoy, CeldaSemana } from '../bloques'
import { tarjetasDe } from '../ClienteEscritorio'
import { CeldaAutonomia, CeldaComparar, CeldaCortes, CeldaHistorico, CeldaHuella, CeldaPicos, CeldaRecords, GraficaPropia } from './Nuevas'
import { Tecnica } from './Tecnicas'

/** El paso de una tarjeta a su pantalla. */
function Entra({ a, t }: { a: string; t: string }) { const c = usarQuieto(); return <button type="button" className="celda sc-ir" onClick={() => navega(c, a, t)}><span className="crece">{t}</span><Icono n="derecha" t={18} /></button> }
const B = (x: ReactNode) => <div className="bloque llena">{x}</div>

/** Las que son iguales en el teléfono, en la computadora y en la ficha de Electsun. */
export const comunes = (s: Sistema): Piezas => {
  const pocos = diasLeidos(s) < 7
  return {
    historico: { alto: 520, ve: () => <CeldaHistorico /> },
    records: { w: 6, alto: 330, ve: () => B(<CeldaRecords />) },
    comparar: { w: 6, alto: 300, sin: pocos ? 'Falta una semana de lecturas' : null, ve: () => B(<CeldaComparar />) },
    huella: { w: 6, alto: 190, ve: () => B(<CeldaHuella />) },
    cortes: { w: 6, alto: 350, ve: () => B(<CeldaCortes />) },
    picos: { w: 6, alto: 420, ve: () => B(<CeldaPicos />) },
    autonomia: { w: 6, alto: 280, ve: () => B(<CeldaAutonomia />) },
    analisis: { titulo: true, alto: 620, ve: () => <Tecnica que="analisis" /> },
    strings: { w: 7, alto: 320, ve: () => <Tecnica que="strings" /> },
    vatios: { w: 5, alto: 260, ve: () => <Tecnica que="vatios" /> },
    llegada: { w: 7, alto: 380, ve: () => <Tecnica que="llegada" /> },
    grafica: { w: 6, alto: 320, ve: ({ config }) => B(<GraficaPropia config={config ?? GRAFICA} />) },
  }
}
export function piezasDe(s: Sistema, ancha: boolean): Piezas {
  const T = delTablero(tarjetasDe(s), { ahora: 6, hoy: 6, papeles: 12, equipos: 12, mes: 4, dia: 8 }), bat = s.planta.bateriaKwh > 0
  if (ancha) return { ...T, ...comunes(s), salud: { w: 5, alto: 260, ve: () => B(<CeldaSalud />) } }
  return { ...T, ...comunes(s),
    dia: { w: 6, alto: 420, ve: () => <div className="bloque"><CeldaDia /><div className="tres"><CeldasHoy /></div><Entra a="energia" t="Ver tu energía" /></div> },
    pendiente: { w: 6, alto: 160, ve: () => <div className="bloque"><CeldaPendiente /></div> },
    bateria: { w: 6, alto: 200, ve: () => <div className="bloque"><CeldaBateria /></div> },
    mes: { w: 6, alto: 260, ve: () => <div className="bloque"><CeldaMes fuerte={!bat} /></div> },
    semana: { w: 6, alto: 260, ve: () => <div className="bloque"><CeldaSemana /></div> },
    balance: { w: 6, alto: 330, ve: () => <div className="bloque"><CeldaBalance /></div> },
    equipos: { alto: 320, ve: () => <><h2 className="titular m-t">Tus equipos</h2><CarruselEquipos /></> },
    propia: { w: 6, alto: 260, ve: () => <div className="bloque"><CeldaPropia /></div> },
    ahorro: { w: 6, alto: 300, ve: () => <div className="bloque"><CeldaAhorro /><Entra a="dinero" t="Ver tu ahorro" /></div> },
    generacion: { w: 6, alto: 280, ve: () => <div className="bloque"><CeldaGeneracion /></div> },
    calor: { w: 6, alto: 300, ve: () => <div className="bloque"><CeldaCalor /></div> },
    clima: { w: 6, alto: 330, ve: () => <div className="bloque"><CeldaClima /><CeldaHoras /><Entra a="clima" t="Ver el clima" /></div> },
    calle: { w: 6, alto: 260, ve: () => <div className="bloque"><CeldaCalle /><Entra a="calle" t="Ver los cortes" /></div> },
    salud: { w: 6, alto: 200, ve: () => <div className="bloque"><CeldaSalud /></div> },
  }
}
