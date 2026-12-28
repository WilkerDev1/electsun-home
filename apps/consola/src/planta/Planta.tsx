import type { Perfil } from '@electsun/contratos'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { situar } from '@/situacion'
import { EDIFICIOS } from '@/escena/catalogo'
import type { Tramo } from '@/escena/flujos'
import { fechaCorta, fechaLarga, horaDe, porciento } from '@/formato'
import { esOscura } from '@electsun/tokens'
import { useReducedMotion } from '../base/animado'
import { useReloj } from '../base/reloj'
import type { Cinta } from '../bus/cinta'
import { Instrumento } from '../bus/Instrumento'
import type { Detalle, Dia, Entrada, Lugares } from '../datos'
import { paraLaFrase } from '../equipos/BateriaPorDentro'
import type { Manifiesto } from '../equipos/Equipo'
import { averias, normalidad, tocada, vatios } from '../palabras'
import { planoSala } from '../sala/plano'
import { Latidos } from '../bus/Latidos'
import { Aparatos, Sala, type Pieza } from '../sala/Sala'
import { Hoja } from '../ui/Hoja'
import { Boton, Cifra, Simulada } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import { Elegir } from './Elegir'
import { FichaDe } from './Fichas'
import { Heroe, useCielo, type Etapa } from './Heroe'
import { Muelle, Nubes, Pausa, Provocar, Velocidad, type Panel } from './Mandos'
import { PanelCable, useSitioCable } from './PanelCable'

export interface Medidas { ancho: number; alto: number; escala: number; tactil: boolean }
/** El alto es el de la pantalla con las barras del navegador puestas: cuando se esconden, nada salta. */
export function useMedidas(): Medidas {
  const vara = useRef<HTMLElement | null>(null)
  const leer = () => ({ ancho: document.documentElement.clientWidth, alto: vara.current?.offsetHeight || innerHeight, escala: (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16, tactil: matchMedia('(pointer: coarse)').matches })
  const [m, poner] = useState(leer)
  useEffect(() => {
    const v = vara.current = document.createElement('i'), f = () => poner((a) => { const b = leer(); return JSON.stringify(a) === JSON.stringify(b) ? a : b }), o = new ResizeObserver(f)
    v.style.cssText = 'position:absolute;top:0;width:1rem;height:100svh;visibility:hidden;pointer-events:none'
    document.body.append(v); f(); o.observe(document.documentElement); o.observe(v)
    return () => { o.disconnect(); v.remove() }
  }, [])
  return m
}

export type Forma = 'movil' | 'acostado' | 'ancho'
const MUELLE = 84
export function repartir({ ancho: W, alto: H, escala: k }: Medidas): { forma: Forma; heroe: number; anchoSala: number; libreSala: number } {
  if (W >= 640 && H < 520 && W > H * 1.4 && k <= 1.2) { const h = Math.round(Math.min(W * 0.47, 460)); return { forma: 'acostado', heroe: h, anchoSala: W - h, libreSala: H - 8 } }
  if (W >= 900 && k <= 1.4) return { forma: 'ancho', heroe: 0, anchoSala: W, libreSala: Math.min(480 * k, H * 0.44) }
  // El cielo cede hasta donde la sala entera, con los mandos, cabe en la primera vista.
  const heroe = Math.round(Math.max(216, Math.min(H * 0.4, 460, H - 362 * k - MUELLE)))
  return { forma: 'movil', heroe, anchoSala: W, libreSala: H - heroe - MUELLE }
}

/** El cielo y la casa, según lo que quede libre. `alto`: el de la pantalla; `sala`: el de la sala de máquinas. */
export function etapaDe(r: ReturnType<typeof repartir>, alto: number, sala: number, k: number): Etapa {
  if (r.forma === 'acostado') return { ancho: r.heroe, alto, x: 0, anchoCasa: r.heroe, desde: 58, dos: false, sol: 60 }
  if (r.forma === 'movil') return { ancho: r.anchoSala, alto: r.heroe, x: 0, anchoCasa: r.anchoSala, desde: 54 * k, dos: false, sol: r.anchoSala >= 700 ? 76 : 60 }
  const borde = r.anchoSala >= 1100 ? 40 : 20, col = (r.anchoSala >= 1600 ? 460 : r.anchoSala >= 1100 ? 390 : 340) * Math.min(k, 1.2)
  return { ancho: r.anchoSala, alto: Math.max(262, alto - sala), x: borde + col, anchoCasa: r.anchoSala - borde - col, desde: 34, dos: true, sol: 84 }
}
/** Con la ventana partida no sobra alto: los mandos se apartan al bajar y vuelven al subir. */
export function useApartado(bajita: boolean): boolean {
  const [si, poner] = useState(false)
  useEffect(() => {
    if (!bajita) return poner(false)
    let antes = scrollY
    const f = () => { const y = scrollY; if (Math.abs(y - antes) < 6) return; poner(y > antes && y > 24); antes = y }
    addEventListener('scroll', f, { passive: true })
    return () => removeEventListener('scroll', f)
  }, [bajita])
  return si
}

interface Props { d: Detalle; dia: Dia | null; cinta: Cinta; perfil: Perfil | null; cortada: boolean; aviso: string | null; mandar: (e: Entrada) => Promise<void>; preguntar: (si: boolean) => Promise<void>; lugares: Lugares; m: Manifiesto | null; alIr: (planta: string, combinacion?: string) => void; /** Se pidió la de verdad y no la hay. */ sinReal: boolean }

export function Planta({ d, dia, cinta, perfil, cortada, aviso, mandar, preguntar, lugares, m, alIr, sinReal }: Props) {
  const medidas = useMedidas(), sitio = useSitioCable(), { jornada, minuto, explorando, fase } = useReloj(), quieto = useReducedMotion()
  const [pieza, abrirPieza] = useState<Pieza | null>(null), [panel, abrirPanel] = useState<Panel | null>(null), [bus, abrirBus] = useState(false), [eligiendo, elegir] = useState(sinReal), [cerca, acercar] = useState(false)
  const cerrarTodo = () => { abrirPieza(null); abrirPanel(null); acercar(false) }
  const abrir = { pieza: (p: Pieza) => { const era = pieza === p; cerrarTodo(); if (!era) abrirPieza(p) }, panel: (p: Panel | null) => { cerrarTodo(); abrirPanel(p) }, bus: (si: boolean) => { cerrarTodo(); abrirBus(si) } }
  // El panel del cable, al lado o debajo, le quita sitio a la planta: se reparte lo que queda.
  const esAncho = medidas.ancho >= 900 && medidas.escala <= 1.4 && medidas.alto >= 520, lado = esAncho && bus && sitio.donde === 'lado' ? sitio.ancho : 0, abajo = esAncho && bus && sitio.donde === 'bajo' ? sitio.alto : 0
  const r = useMemo(() => repartir({ ...medidas, ancho: medidas.ancho - lado, alto: esAncho ? Math.max(520, medidas.alto - abajo) : medidas.alto }), [medidas, esAncho, lado, abajo]), ancha = r.forma === 'ancho', k = medidas.escala, alto = Math.max(ancha ? 520 : 0, medidas.alto - abajo)
  const plano = useMemo(() => planoSala({ ancho: r.anchoSala, alto: r.libreSala, strings: d.strings.length, bateria: d.bateria !== null, aparatos: d.casa.aparatos.length, tactil: medidas.tactil, escala: k }), [r, d.strings.length, d.bateria !== null, d.casa.aparatos.length, medidas.tactil, k]) // eslint-disable-line react/exhaustive-deps
  const etapa = useMemo(() => etapaDe(r, alto, plano.alto, k), [r, alto, plano.alto, k]), bajita = r.forma === 'movil' && medidas.alto < 520, apartado = useApartado(bajita)
  const cielo = useCielo({ escena: d.escena, kwp: d.strings.reduce((s, x) => s + x.potenciaPico, 0) / 1000, puntos: dia?.puntos }, etapa)

  const [sabe, ponerSabe] = useState(() => !!localStorage.getItem('consola.arrastro'))
  useEffect(() => { if (explorando && !sabe) { ponerSabe(true); localStorage.setItem('consola.arrastro', '1') } }, [explorando, sabe])
  // En el teléfono la ficha sube desde abajo: la casa se queda a la vista para ver cómo responde.
  useEffect(() => { if ((pieza || panel) && r.forma === 'movil' && scrollY > 0) scrollTo({ top: 0, behavior: quieto ? 'auto' : 'smooth' }) }, [pieza, panel]) // eslint-disable-line react/exhaustive-deps

  const pv = d.strings.reduce((s, x) => s + x.potencia, 0)
  const guarda = d.bateria ? paraLaFrase(d.bateria.soc, d.bateria.capacidad, d.bateria.minimo) : { soc: null, bateriaKwh: 0 }
  const sit = situar({ pv, carga: d.casa.recibe, red: d.red.potencia, bateria: d.bateria?.potencia ?? null, soc: guarda.soc }, { tipo: d.bateria ? 'hibrido' : 'inyeccion', sinLuz: !d.red.presente, bateriaKwh: guarda.bateriaKwh, nube: null, minuto, escena: d.escena, falla: d.inversor.estado === 'falla' })
  const foco: Tramo | null = pieza?.startsWith('string') ? 'paneles' : pieza === 'calle' ? 'calle' : pieza === 'bateria' || pieza === 'inversor' || pieza === 'link' || cerca ? 'bateria' : null
  const radio = !!d.radio?.activa, hora = horaDe(minuto), ed = EDIFICIOS[d.escena], noche = esOscura(fase), manda = useCallback((e: Entrada) => void mandar(e), [mandar])

  // La barra: aparece cuando el cielo se ha ido.
  const heroe = useRef<HTMLDivElement>(null), [ido, irse] = useState(false)
  useEffect(() => { const o = new IntersectionObserver((avisos) => irse(!avisos.at(-1)!.isIntersecting), { rootMargin: '-64px 0px 0px' }); if (heroe.current) o.observe(heroe.current); return () => o.disconnect() }, [])

  const ficha = (
    <button type="button" className="sitio" onClick={() => { cerrarTodo(); elegir(true) }} aria-label={`${ed.nombre} simulada, ${d.equipos.inversor.marca} ${d.modelo}. Cambiar de planta o de equipos`}>
      <img src={String(noche ? ed.noche : ed.dia)} alt="" /><span><b>{ed.nombre}</b><small>{d.equipos.inversor.marca}</small></span><Simulada /><Signo n="abajo" t={16} />
    </button>
  )
  const nadie = d.link || d.lector ? undefined : <div className="nadie"><Signo n="oir" t={34} /><Boton n="cable" alTocar={() => void preguntar(true)}>Leer este inversor</Boton></div>
  const instrumento = (formas: 'pila' | 'columnas') => <Instrumento cinta={cinta} perfil={perfil} formas={formas} nadie={nadie} />
  const sala = <Sala d={d} m={m} cinta={cinta} plano={plano} astros={cielo.astros} abierta={pieza} alAbrir={abrir.pieza} mandar={manda} />
  const escena = (
    <Heroe d={d} e={etapa} cielo={cielo} foco={foco} pista={!sabe} alTocarCasa={() => { abrirPieza(null); acercar((c) => !c) }}>
      {ancha ? (
        <>
          <div className="palabras">
            {ficha}
            <h1 aria-live="polite">{sit.fraseCampo}</h1>
            <div className="momento"><b className="hora">{hora}</b><small>{fechaLarga(jornada.dia)}</small></div>
            <div className="fila"><Pausa d={d} mandar={manda} /><Velocidad d={d} mandar={manda} />{!d.horaReal && !explorando ? <Boton n="ahora" etiqueta="Ahora" clase="chico claro" alTocar={() => manda({ hora: null, velocidad: 1 })}>{r.anchoSala < 1100 ? undefined : 'Ahora'}</Boton> : null}</div>
          </div>
          <div className="mandos">
            <Nubes d={d} mandar={manda} />
            <Boton n="travesura" alTocar={() => abrir.panel(panel === 'provocar' ? null : 'provocar')} aria-expanded={panel === 'provocar'} data-tono={averias(d) || d.mandos.redCortada ? 'mal' : undefined}>Provocar</Boton>
            <button type="button" className="bt boton-cable" aria-expanded={bus} aria-label={radio ? 'El Bluetooth' : 'El cable'} onClick={() => abrir.bus(!bus)}><Signo n={radio ? 'bluetooth' : 'cable'} t={20} /><Latidos cinta={cinta} cuantos={14} /></button>
          </div>
        </>
      ) : (
        <>
          <div className="arriba">{ficha}<span className="reloj"><b>{hora}</b><small>{fechaCorta(jornada.dia).replace(/ \d+$/, '')}</small></span></div>
          <p className="frase" data-tono={sit.tono} aria-live="polite">{sit.fraseCampo}</p>
        </>
      )}
    </Heroe>
  )
  return (
    <main className="consola" data-forma={r.forma} data-bajita={bajita || undefined} data-apartado={apartado || undefined} data-cortada={cortada || undefined} style={{ '--lado': `${lado}px`, '--abajo': `${abajo}px`, '--heroe': `${r.heroe}px` } as CSSProperties}>
      <div ref={heroe} className="escenario">{escena}</div>
      {ancha ? sala : (
        <div className="debajo">{sala}<Aparatos d={d} mandar={manda} /></div>
      )}
      {ancha ? null : (
        <>
          <button type="button" className="barra-chica" data-si={(ido && r.forma === 'movil') || undefined} tabIndex={ido ? 0 : -1} aria-hidden={!ido} aria-label="Volver arriba" onClick={() => scrollTo({ top: 0, behavior: quieto ? 'auto' : 'smooth' })}>
            <img src={String(noche ? ed.noche : ed.dia)} alt="" /><span className="donde"><b className="hora">{hora}</b><Simulada /></span><span data-de="sol"><Signo n="sol" t={16} /><Cifra c={vatios(pv)} /></span><span data-de="casa"><Signo n="casa" t={16} /><Cifra c={vatios(d.casa.recibe)} /></span>{d.bateria ? <span data-de="bateria"><Signo n="bateria" t={16} /><Cifra c={porciento(d.bateria.soc)} /></span> : null}
          </button>
          <Muelle d={d} perfil={perfil} dia={dia} panel={panel} alAbrir={abrir.panel} mandar={manda} alCable={() => abrir.bus(true)} />
        </>
      )}
      {ancha && panel === 'provocar' ? <Hoja titulo="Provocar" clase="esquina" alCerrar={() => abrirPanel(null)}><div className="cuerpo"><Provocar d={d} perfil={perfil} mandar={manda} /></div></Hoja> : null}
      {pieza ? <FichaDe key={pieza} pieza={pieza} d={d} m={m} cinta={cinta} mandar={manda} preguntar={(si) => void preguntar(si)} alCable={() => abrir.bus(true)} alCerrar={() => abrirPieza(null)} /> : null}
      {bus ? ancha ? <PanelCable {...(radio && { titulo: 'Bluetooth' })} sitio={sitio} alCerrar={() => abrirBus(false)} extra={d.lector ? <Boton clase="chico tono" alTocar={() => void preguntar(false)}>Dejar de leer</Boton> : null}>{instrumento(sitio.donde === 'lado' ? 'pila' : 'columnas')}</PanelCable>
        : <Hoja titulo={<>{radio ? 'Bluetooth' : 'Cable'}<small>{d.equipos.inversor.nombre}</small></>} clase="cable" entera alCerrar={() => abrirBus(false)} cabecera={<><Simulada />{d.lector ? <Boton n="pausa" etiqueta="Dejar de leer" clase="claro" alTocar={() => void preguntar(false)} /> : null}</>}>{instrumento(r.forma === 'acostado' ? 'columnas' : 'pila')}</Hoja> : null}
      {eligiendo ? <Elegir lugares={lugares} planta={d.nombre} combinacion={d.combinacion} cambiandoA={d.cambiandoA} noche={noche} m={m} alElegir={alIr} alCerrar={() => elegir(false)} /> : null}
      {cortada || aviso ? <div className="aviso" role="status"><Signo n="aviso" t={18} />{cortada ? 'Sin conexión con el emulador' : aviso}{cortada || !tocada(d) ? null : <Boton clase="chico claro" alTocar={() => manda(normalidad(d))}>Todo normal</Boton>}</div> : null}
    </main>
  )
}
