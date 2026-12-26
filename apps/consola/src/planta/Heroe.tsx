import { useCallback, useMemo, type ReactNode } from 'react'
import { Cielo } from '@/cielo/Cielo'
import { curvasDe } from '@/cielo/serie'
import type { Astros } from '@/cielo/tipos'
import type { Api } from '@electsun/contratos'
import { EDIFICIOS } from '@/escena/catalogo'
import { Escena } from '@/escena/Escena'
import { flujosDe, type Tramo } from '@/escena/flujos'
import { encuadre } from '@/escena/paquete'
import { horaDe, porciento } from '@/formato'
import { copaEn, planoDe } from '@/pantallas/plano'
import type { SharedValue } from '../base/animado'
import { useReloj } from '../base/reloj'
import { Arco, useAstros } from '../cielo/Arco'
import { Astro, CifraDelante, Mando } from '../cielo/Mando'
import type { Detalle, Dia } from '../datos'
import { di, vatios } from '../palabras'

export interface Etapa { ancho: number; alto: number; /** Dónde va la casa: en escritorio, a la derecha de las palabras. */ x: number; anchoCasa: number; /** Lo que ocupa lo de arriba. */ desde: number; dos: boolean; sol: number }

/** Todo lo que se mide del cielo, para el cielo y para la sala, que recibe su luz. */
export function useCielo(d: Detalle, dia: Dia | null, e: Etapa) {
  const { jornada } = useReloj(), ed = EDIFICIOS[d.escena], kwp = d.strings.reduce((s, x) => s + x.potenciaPico, 0) / 1000
  const plano = useMemo(() => {
    const p = planoDe({ forma: e.dos ? 'columna' : 'pila', ed, x: e.x, ancho: e.anchoCasa, margen: e.dos ? 24 : 6, entera: e.dos, texto: e.desde, hasta: e.alto + (e.dos ? 22 : 10) })
    // En escritorio los mandos están arriba a la derecha: ni el sol ni la luna se meten debajo.
    const orilla = e.sol / 2 + 4 // a medianoche la luna sigue entera en la pantalla
    return e.dos ? { ...p, marco: { ...p.marco, alto: Math.max(40, Math.min(p.marco.alto, p.marco.base - 80 - e.sol / 2)), baseLuna: Math.max(p.marco.baseLuna, 84 + e.sol / 2) } } : { ...p, marco: { ...p.marco, x: Math.max(p.marco.x, orilla), ancho: Math.min(p.marco.ancho, e.ancho - 2 * orilla) } }
  }, [ed, e.x, e.anchoCasa, e.dos, e.desde, e.alto, e.sol])
  const curvas = useMemo(() => curvasDe((dia?.puntos ?? []).map((q) => ({ ts: new Date(q.t * 1000).toISOString(), pv: q.pv, carga: q.carga, soc: q.soc }) as Api.Punto), jornada, kwp), [dia, jornada, kwp])
  return { plano, curvas, astros: useAstros(plano.marco, curvas) }
}

/** El cielo y la casa. El sol se arrastra; tocar la casa acerca los equipos. */
export function Heroe({ d, e, cielo, foco, pista, alTocarCasa, children }: { d: Detalle; e: Etapa; cielo: ReturnType<typeof useCielo>; foco: Tramo | null; pista: boolean; alTocarCasa: () => void; children?: ReactNode }) {
  const { minuto } = useReloj(), { plano: p, curvas, astros } = cielo, ed = EDIFICIOS[d.escena], tipo: Api.TipoSistema = d.bateria ? 'hibrido' : 'inyeccion'
  const pv = d.strings.reduce((s, x) => s + x.potencia, 0), aOscuras = d.casa.recibe < 1 && d.casa.pide > 5
  // En pausa los pulsos se paran: la planta también.
  const flujos = d.pausado || aOscuras ? null : flujosDe({ pv, carga: d.casa.recibe, red: d.red.potencia, bateria: d.bateria?.potencia ?? null }, tipo)
  const camara = useMemo(() => encuadre(ed, foco, { ancho: Math.min(1, e.anchoCasa / p.casa.ancho), alto: 1 }), [ed, foco, e.anchoCasa, p.casa.ancho]), nubes = Math.round(d.clima.nubes * 25) / 25
  const tapa = useCallback((a: number, b: number) => copaEn(p, ed.copas, a, b), [p, ed])
  return (
    <section className="heroe" aria-label="La planta" data-cerca={(foco && !e.dos) || undefined} data-funde={!e.dos || undefined} style={{ height: e.alto }}>
      <Cielo ancho={e.ancho} alto={e.alto} horizonte={p.marco.base} astros={astros as never} nubes={nubes} />
      <Arco marco={p.marco} curvas={curvas} />
      <Astro astros={astros} tamano={e.sol} sol={vatios(pv)} luna={d.bateria ? porciento(d.bateria.soc) : null} tapa={tapa} />
      <div className="tierra"><div className="casa-3d" style={{ left: p.casa.x, top: p.casa.y }}><Escena escena={d.escena} tipo={tipo} ancho={p.casa.ancho} flujos={flujos} luces={!aOscuras} nubes={nubes} camara={camara} resaltado={foco} etiqueta={`${ed.nombre} con ${d.strings.length} grupos de paneles${d.bateria ? ' y batería' : ''}`} /></div></div>
      <CifraDelante astros={astros} tamano={e.sol} sol={vatios(pv)} />
      <Mando marco={p.marco} astros={astros as SharedValue<Astros>} alto={e.alto} pista={pista} tamano={e.sol} voz={`${horaDe(minuto)}. Paneles ${di(vatios(pv))}, casa ${di(vatios(d.casa.recibe))}`} alTocarCasa={alTocarCasa} />
      {children}
    </section>
  )
}
