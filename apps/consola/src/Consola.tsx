import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion, type SharedValue } from 'react-native-reanimated'
import { ArcoCurva, useAstros, usePuntosAstro } from '@/cielo/Arco'
import { Cielo } from '@/cielo/Cielo'
import { curvasDe } from '@/cielo/serie'
import type { Astros } from '@/cielo/tipos'
import { situar } from '@/datos/demo/situacion'
import { EDIFICIOS } from '@/escena/catalogo'
import { Escena } from '@/escena/Escena'
import { flujosDe, type Tramo } from '@/escena/flujos'
import { encuadre } from '@/escena/paquete'
import { fechaCorta, fechaLarga, horaDe } from '@/formato'
import { planoDe } from '@/pantallas/plano'
import { useReloj } from '@/reloj/Reloj'
import { useOscuro } from '@/tema/Tema'
import { Boton, Icono, Texto, Titulo } from '@/ui/base'
import { Segmentos } from '@/ui/campos'
import type { Api } from '@electsun/contratos'
import { Cable } from './bus/Cable'
import { Mando } from './cielo/Mando'
import { Nubes } from './cielo/Nubes'
import { listar, useDia, usePlanta, verDetalle, type Detalle, type Dia, type Entrada, type PlantaListada } from './datos'
import { di, tocada, vatios } from './palabras'
import { RelojEmulado } from './reloj'
import { FichaDe, normalidad } from './sala/Fichas'
import { planoSala } from './sala/plano'
import { Sala, type Pieza } from './sala/Sala'
import { Signo } from './ui/Signo'
import logoBlanco from '../../app/assets/marca/logo-blanco.svg'
import logoColor from '../../app/assets/marca/logo-color.svg'

const VELOCIDADES = [{ valor: '1', etiqueta: 'Real' }, { valor: '60', etiqueta: '1 min/s' }, { valor: '600', etiqueta: '10 min/s' }, { valor: '3600', etiqueta: '1 h/s' }] as const
const ELEGIDA = 'consola.planta', SABE = 'consola.arrastro'

export function Consola() {
  const [plantas, ponerPlantas] = useState<(PlantaListada & { escena: Api.Escena })[]>([]), [elegida, elegir] = useState<string | null>(null), [error, ponerError] = useState(false)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const traer = async () => {
      try {
        const l = await Promise.all((await listar()).map(async (p) => ({ ...p, escena: (await verDetalle(p.nombre)).escena })))
        ponerPlantas(l); ponerError(false)
        const pedida = new URLSearchParams(location.search).get('planta') ?? localStorage.getItem(ELEGIDA)
        elegir((l.find((p) => p.nombre === pedida) ?? l[0])?.nombre ?? null)
      } catch { ponerError(true); t = setTimeout(() => void traer(), 2000) }
    }
    void traer()
    return () => clearTimeout(t)
  }, [])
  const cambiar = useCallback((n: string) => { localStorage.setItem(ELEGIDA, n); elegir(n) }, [])
  const planta = usePlanta(elegida), { detalle: d, mandar } = planta
  const dia = useDia(elegida, d?.hora), mover = useCallback((hora: string) => mandar({ hora }), [mandar])
  useEffect(() => { document.title = d ? `Emulador: ${EDIFICIOS[d.escena].nombre}` : 'Emulador' }, [d?.escena, d === null])
  if (!d) return <main className="espera"><Texto color="tinta2">{error ? 'El emulador no responde. Arráncalo con «pnpm emulador».' : 'Abriendo la planta'}</Texto></main>
  return <RelojEmulado key={d.nombre} detalle={d} alMover={mover}><Planta {...planta} d={d} dia={dia} plantas={plantas} alCambiar={cambiar} /></RelojEmulado>
}

function useMedidas() {
  const leer = () => ({ ancho: document.documentElement.clientWidth, alto: innerHeight, escala: (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16, tactil: matchMedia('(pointer: coarse)').matches })
  const [m, poner] = useState(leer)
  useEffect(() => { const f = () => poner((a) => { const b = leer(); return JSON.stringify(a) === JSON.stringify(b) ? a : b }); f(); addEventListener('resize', f); const o = new ResizeObserver(f), vara = document.createElement('i'); vara.style.cssText = 'position:absolute;width:1rem;height:0;visibility:hidden'; document.body.append(vara); o.observe(document.documentElement); o.observe(vara); return () => { removeEventListener('resize', f); o.disconnect(); vara.remove() } }, [])
  return m
}

/** Lo que queda libre para el cielo, según la forma de la pantalla. */
function useReparto(d: Detalle) {
  const { ancho, alto, escala: k, tactil } = useMedidas(), n = d.strings.length, m = d.casa.aparatos.length
  return useMemo(() => {
    const cable = 84 * Math.min(k, 1.3), ancha = ancho >= 900 && k <= 1.4, acostada = !ancha && ancho >= 640 && alto < 520 && ancho > alto * 1.4 && k <= 1.2
    const sala = planoSala({ ancho, alto: Math.min(470 * k, Math.max(292, (alto - cable) * 0.41)), strings: n, bateria: d.bateria !== null, aparatos: m, tactil, escala: k })
    const cielo = Math.round(acostada ? alto - 78 : ancha ? Math.max(alto - cable - sala.alto, Math.min(430, alto * 0.62)) : Math.min(alto * 0.66, Math.max(430, ancho * 1.02)))
    const borde = ancho >= 1100 ? 40 : 20, columna = ancha || acostada ? (ancho >= 1600 ? 440 : ancho >= 1100 ? 372 : 330) * Math.min(k, 1.2) : ancho - borde * 2
    return { ancho, alto, cable, ancha, /** El cielo se reparte en dos columnas: palabras y casa. */ dos: ancha || acostada, acostada, sala, pegado: ancha || acostada ? cielo : Math.min(250, alto * 0.32), cielo, borde, columna, k, etapa: ancha || acostada ? { x: borde + columna + 12, ancho: ancho - borde - columna - 12 } : { x: 0, ancho } }
  }, [ancho, alto, k, tactil, n, m, d.bateria !== null])
}
type Reparto = ReturnType<typeof useReparto>

function Planta({ d, dia, cinta, cortada, aviso, mandar, preguntar, plantas, alCambiar }: Omit<ReturnType<typeof usePlanta>, 'detalle'> & { d: Detalle; dia: Dia | null; plantas: readonly (PlantaListada & { escena: Api.Escena })[]; alCambiar: (n: string) => void }) {
  const [altoTexto, ponerAlto] = useState(236), libre = useReparto(d)
  // De pie, las palabras pueden ocupar dos líneas: el cielo crece con ellas y la casa no se encoge.
  const cielo = libre.ancha ? libre.cielo : Math.max(libre.cielo, altoTexto + (libre.acostada ? 10 : 196)), r = useMemo(() => ({ ...libre, cielo }), [libre, cielo])
  const { jornada, minuto, explorando } = useReloj(), oscuro = useOscuro()
  const [pieza, abrir] = useState<Pieza | null>(null), [bus, abrirBus] = useState(false), [cerca, acercar] = useState(false)
  const devolver = useRef<HTMLElement | null>(null)
  const tocar = useCallback((p: Pieza) => { devolver.current = document.activeElement as HTMLElement; abrir((a) => (a === p ? null : p)); abrirBus(false); acercar(false) }, [])
  const cerrar = useCallback(() => { abrir(null); devolver.current?.focus({ preventScroll: true }) }, [])
  const [sabe, ponerSabe] = useState(() => !!localStorage.getItem(SABE))
  useEffect(() => { if (explorando && !sabe) { ponerSabe(true); localStorage.setItem(SABE, '1') } }, [explorando, sabe])

  // En el teléfono la ficha ocupa media pantalla: la casa se arrima arriba para que se la vea responder.
  const quieto = useReducedMotion()
  useEffect(() => { if ((pieza || bus) && !r.dos && scrollY < r.cielo - r.pegado) scrollTo({ top: r.cielo - r.pegado, behavior: quieto ? 'auto' : 'smooth' }) }, [pieza, bus])

  const ed = EDIFICIOS[d.escena], tipo: Api.TipoSistema = d.bateria ? 'hibrido' : 'inyeccion', kwp = d.strings.reduce((s, x) => s + x.potenciaPico, 0) / 1000
  const texto = useCallback((x: HTMLDivElement | null) => { if (!x) return; const o = new ResizeObserver(() => ponerAlto(x.offsetTop + x.offsetHeight)); o.observe(x); return () => o.disconnect() }, [])
  const p = useMemo(() => planoDe({ forma: r.dos ? 'columna' : 'pila', ed, x: r.etapa.x, ancho: r.etapa.ancho, margen: r.dos ? 24 : 10, entera: r.dos, texto: r.ancha ? 30 : r.dos ? 44 : altoTexto + 6, hasta: r.cielo + (r.ancha ? 26 : 4) }), [ed, r, altoTexto])
  const curvas = useMemo(() => curvasDe((dia?.puntos ?? []).map((q) => ({ ts: new Date(q.t * 1000).toISOString(), pv: q.pv, carga: q.carga, soc: q.soc }) as Api.Punto), jornada, kwp), [dia, jornada, kwp])
  const alturas = usePuntosAstro(p.marco, curvas), astros = useAstros(p.marco, alturas)

  const pv = d.strings.reduce((s, x) => s + x.potencia, 0), medidas = { pv, carga: d.casa.recibe, red: d.red.potencia, bateria: d.bateria?.potencia ?? null }
  const sit = situar({ ...medidas, soc: d.bateria?.soc ?? null }, { tipo, sinLuz: !d.red.presente, bateriaKwh: d.bateria?.capacidad ?? 0, nube: null, minuto, escena: d.escena, falla: d.inversor.estado === 'falla' })
  const aOscuras = d.casa.recibe < 1 && d.casa.pide > 5
  // En pausa los pulsos se paran: la planta también.
  const flujos = d.pausado || aOscuras ? null : flujosDe(medidas, tipo)
  const foco: Tramo | null = pieza?.startsWith('string') ? 'paneles' : pieza === 'calle' ? 'calle' : pieza === 'bateria' || pieza === 'inversor' || cerca ? 'bateria' : null
  const camara = useMemo(() => encuadre(ed, foco, { ancho: Math.min(1, r.etapa.ancho / p.casa.ancho), alto: 1 }), [ed, foco, r.etapa.ancho, p.casa.ancho])
  const nubes = Math.round(d.clima.nubes * 25) / 25, hora = horaDe(minuto)
  const movida = !d.horaReal

  const cabecera = (
    <header className="cabecera">
      <img src={oscuro ? logoBlanco : logoColor} alt="Electsun" className="logo" />
      <span className="emulado"><Icono n="info" tamano={15} color="tinta2" /><Texto tipo="minima">Emulado</Texto></span>
    </header>
  )
  const tiempo = (
    <div className="tiempo">
      <button type="button" className="redondo" aria-label={d.pausado ? 'Seguir' : 'Pausar'} onClick={() => void mandar({ pausado: !d.pausado })}><Signo n={d.pausado ? 'seguir' : 'pausa'} tamano={20} /></button>
      <Segmentos compacto etiqueta="Velocidad" opciones={VELOCIDADES} valor={VELOCIDADES.find((v) => Number(v.valor) === d.velocidad)?.valor ?? null} alCambiar={(v) => void mandar({ velocidad: Number(v), pausado: false })} />
    </div>
  )
  const nubosidad = <Nubes valor={d.clima.nubes} mano={d.mandos.nubes !== null} alCambiar={(nubes) => void mandar({ nubes })} />
  const normal = tocada(d) && !pieza ? <div className="volver"><Boton tono="texto" icono="repetir" onPress={() => void mandar(normalidad(d))} style={{ minHeight: 44 }}>Dejar todo normal</Boton></div> : null
  return (
    <main className="consola" data-forma={r.ancha ? 'ancha' : 'alta'} data-acostada={r.acostada || undefined} data-cortada={cortada || undefined} data-bus={bus || undefined}>
      <section className="cielo" aria-label="La planta" style={{ height: r.cielo, ...(r.dos ? {} : { top: -Math.max(0, r.cielo - r.pegado) }) }}>
        <Cielo ancho={r.ancho} alto={r.cielo} horizonte={p.marco.base} astros={astros} nubes={nubes} />
        <ArcoCurva marco={p.marco} curvas={curvas} astros={astros} />
        <div className="casa" style={{ left: p.casa.x, top: p.casa.y }}>
          <Escena escena={d.escena} tipo={tipo} ancho={p.casa.ancho} flujos={flujos} luces={!aOscuras} nubes={nubes} camara={camara} resaltado={foco} etiqueta={`${ed.nombre} con ${d.strings.length} grupos de paneles${d.bateria ? ' y batería' : ''}`} />
        </div>
        <Mando marco={p.marco} astros={astros} alto={r.cielo} pista={!sabe} voz={`${hora}. Paneles ${di(vatios(pv))}, casa ${di(vatios(d.casa.recibe))}`} alTocarCasa={() => { abrir(null); acercar((c) => !c) }} />
        <div className="palabras" ref={texto} style={{ left: r.borde, width: r.columna }}>
          {cabecera}
          <div className="fila">{plantas.length > 1 ? <div className="plantas"><Segmentos compacto etiqueta="Planta" opciones={plantas.map((x) => ({ valor: x.nombre, etiqueta: EDIFICIOS[x.escena].nombre }))} valor={d.nombre} alCambiar={alCambiar} /></div> : null}{r.dos ? null : nubosidad}</div>
          <Titulo nivel={1} tamano={r.ancha ? (r.ancho >= 1600 ? 42 : r.cielo < 440 ? 30 : 36) : r.acostada ? 24 : 27} aria-live="polite">{sit.fraseCampo}</Titulo>
          <div className="momento"><Texto tipo="subtitulo" tabular>{hora}</Texto><Texto tipo="nota" color="tinta2">{r.columna >= 360 && r.ancha ? fechaLarga(jornada.dia) : fechaCorta(jornada.dia)}</Texto>{movida && !explorando ? <Boton tono="texto" icono="reloj" onPress={() => void mandar({ hora: null })} style={{ minHeight: 44 }}>Ahora</Boton> : null}</div>
          {tiempo}
          {r.ancha ? normal : null}
        </div>
        <div className="mandos" style={{ right: r.borde }}>
          {r.dos ? nubosidad : null}
          <button type="button" className="redondo ancho" aria-expanded={pieza === 'fallas'} onClick={() => tocar('fallas')}><Signo n="travesura" tamano={20} /><Texto tipo="nota">Provocar</Texto></button>
        </div>
      </section>
      <Sala d={d} plano={r.sala} astros={astros as SharedValue<Astros>} abierta={pieza} alAbrir={tocar} mandar={(e: Entrada) => void mandar(e)} />
      {r.ancha ? null : normal}
      {pieza ? <FichaDe key={pieza} pieza={pieza} d={d} mandar={(e) => void mandar(e)} alCerrar={cerrar} /> : null}
      <Cable d={d} cinta={cinta} abierto={bus} alAbrir={(si) => { abrirBus(si); if (si) abrir(null) }} preguntar={(si) => void preguntar(si)} />
      {cortada || aviso ? <div className="aviso" role="status"><Icono n="aviso" tamano={18} color="atencion" /><Texto tipo="nota">{cortada ? 'El emulador no responde. Arráncalo con «pnpm emulador».' : aviso!}</Texto></div> : null}
    </main>
  )
}
export type { Reparto }
