import { useCallback, useMemo, type ReactNode } from 'react'
import { Cielo } from '@/cielo/Cielo'
import { curvasDe } from '@/cielo/serie'
import type { Astros } from '@/cielo/tipos'
import type { Api } from '@electsun/contratos'
import { EDIFICIOS } from '@/escena/catalogo'
import { Escena } from '@/escena/Escena'
import { flujosDe, type Flujos, type Tramo } from '@/escena/flujos'
import { encuadre } from '@/escena/paquete'
import { horaDe, porciento } from '@/formato'
import { copaEn, planoDe } from '@/plano'
import type { SharedValue } from '../base/animado'
import { useReloj } from '../base/reloj'
import { Arco, useAstros } from '../cielo/Arco'
import { Astro, CifraDelante, Mando } from '../cielo/Mando'
import type { Detalle } from '../datos'
import { di, vatios, type Cifra } from '../palabras'

export interface Etapa { ancho: number; alto: number; /** Dónde va la casa: en escritorio, a la derecha de las palabras. */ x: number; anchoCasa: number; /** Lo que ocupa lo de arriba. */ desde: number; dos: boolean; sol: number }

/** Un rato del día, medido o simulado. Lo nulo no se sabe. */
interface Rato { t: number; pv: number | null; carga: number | null; soc: number | null }
const NADA: readonly Rato[] = []
/** Todo lo que se mide del cielo, para el cielo y para la sala, que recibe su luz. */
export function useCielo({ escena, kwp, puntos = NADA }: { escena: Api.Escena; kwp: number; puntos?: readonly Rato[] }, e: Etapa) {
  const { jornada } = useReloj(), ed = EDIFICIOS[escena]
  const plano = useMemo(() => {
    const p = planoDe({ forma: e.dos ? 'columna' : 'pila', ed, x: e.x, ancho: e.anchoCasa, margen: e.dos ? 24 : 6, entera: e.dos, texto: e.desde, hasta: e.alto + (e.dos ? 22 : 10) })
    // En escritorio los mandos están arriba a la derecha: ni el sol ni la luna se meten debajo.
    const orilla = e.sol / 2 + 4 // a medianoche la luna sigue entera en la pantalla
    return e.dos ? { ...p, marco: { ...p.marco, alto: Math.max(40, Math.min(p.marco.alto, p.marco.base - 80 - e.sol / 2)), baseLuna: Math.max(p.marco.baseLuna, 84 + e.sol / 2) } } : { ...p, marco: { ...p.marco, x: Math.max(p.marco.x, orilla), ancho: Math.min(p.marco.ancho, e.ancho - 2 * orilla) } }
  }, [ed, e.x, e.anchoCasa, e.dos, e.desde, e.alto, e.sol]) // eslint-disable-line react/exhaustive-deps
  const curvas = useMemo(() => curvasDe(puntos.map((q) => ({ ts: new Date(q.t * 1000).toISOString(), pv: q.pv, carga: q.carga, soc: q.soc }) as Api.Punto), jornada, kwp), [puntos, jornada, kwp])
  return { plano, curvas, astros: useAstros(plano.marco, curvas) }
}

interface Pintura { e: Etapa; cielo: ReturnType<typeof useCielo>; escena: Api.Escena; tipo: Api.TipoSistema; /** Nulo: nada corre por los cables. */ flujos: Flujos | null; luces: boolean; nubes: number; foco: Tramo | null; /** Lo que dan los paneles y lo que queda en la batería, si se sabe. */ sol: Cifra | null; luna: Cifra | null; /** Lo que se sabe ya es viejo. */ apagada?: boolean; /** Sin la curva de los paneles detrás. */ sinArco?: boolean; etiqueta: string }
/** El cielo a su hora, el día que han dado los paneles y la casa con su energía corriendo. */
export function Paisaje({ e, cielo, escena, tipo, flujos, luces, nubes, foco, sol, luna, apagada, sinArco, etiqueta }: Pintura) {
  const { plano: p, curvas, astros } = cielo, ed = EDIFICIOS[escena]
  const camara = useMemo(() => encuadre(ed, foco, { ancho: Math.min(1, e.anchoCasa / p.casa.ancho), alto: 1 }), [ed, foco, e.anchoCasa, p.casa.ancho])
  const tapa = useCallback((a: number, b: number) => copaEn(p, ed.copas, a, b), [p, ed])
  return (
    <>
      <Cielo ancho={e.ancho} alto={e.alto} horizonte={p.marco.base} astros={astros as never} nubes={nubes} />
      {sinArco ? null : <Arco marco={p.marco} curvas={curvas} />}
      <Astro astros={astros} tamano={e.sol} tapa={tapa} />
      <div className="tierra"><div className="casa-3d" style={{ left: p.casa.x, top: p.casa.y }}><Escena escena={escena} tipo={tipo} ancho={p.casa.ancho} flujos={flujos} luces={luces} nubes={nubes} camara={camara} resaltado={foco} {...(apagada && { apagada })} etiqueta={etiqueta} /></div></div>
      <CifraDelante astros={astros} tamano={e.sol} sol={sol} luna={luna} />
    </>
  )
}

/** La planta simulada. El sol se arrastra; tocar la casa acerca los equipos. */
export function Heroe({ d, e, cielo, foco, pista, alTocarCasa, children }: { d: Detalle; e: Etapa; cielo: ReturnType<typeof useCielo>; foco: Tramo | null; pista: boolean; alTocarCasa: () => void; children?: ReactNode }) {
  const { minuto } = useReloj(), ed = EDIFICIOS[d.escena], tipo: Api.TipoSistema = d.bateria ? 'hibrido' : 'inyeccion'
  const pv = d.strings.reduce((s, x) => s + x.potencia, 0), aOscuras = d.casa.recibe < 1 && d.casa.pide > 5
  // En pausa los pulsos se paran: la planta también.
  const flujos = d.pausado || aOscuras ? null : flujosDe({ pv, carga: d.casa.recibe, red: d.red.potencia, bateria: d.bateria?.potencia ?? null }, tipo)
  return (
    <section className="heroe" aria-label="La planta" data-cerca={(foco && !e.dos) || undefined} data-funde={!e.dos || undefined} style={{ height: e.alto }}>
      <Paisaje e={e} cielo={cielo} escena={d.escena} tipo={tipo} flujos={flujos} luces={!aOscuras} nubes={Math.round(d.clima.nubes * 25) / 25} foco={foco} sol={vatios(pv)} luna={d.bateria ? porciento(d.bateria.soc) : null} etiqueta={`${ed.nombre} con ${d.strings.length} grupos de paneles${d.bateria ? ' y batería' : ''}`} />
      <Mando marco={cielo.plano.marco} astros={cielo.astros as SharedValue<Astros>} alto={e.alto} pista={pista} tamano={e.sol} voz={`${horaDe(minuto)}. Paneles ${di(vatios(pv))}, consumo ${di(vatios(d.casa.recibe))}`} alTocarCasa={alTocarCasa} />
      {children}
    </section>
  )
}
