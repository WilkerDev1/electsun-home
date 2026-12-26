import type { Perfil } from '@electsun/contratos'
import { esOscura } from '@electsun/tokens'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Cielo } from '@/cielo/Cielo'
import { curvasDe } from '@/cielo/serie'
import { fechaCorta, fechaLarga, horaDe, porciento } from '@/formato'
import type { Marco } from '@/pantallas/plano'
import { SANTO_DOMINGO } from '@/reloj/sol'
import { useReloj } from '../base/reloj'
import { dormido, type Cinta } from '../bus/cinta'
import { Instrumento } from '../bus/Instrumento'
import { useAstros } from '../cielo/Arco'
import { Astro, CifraDelante } from '../cielo/Mando'
import { copiar, REAL, useReal, type Lugares, type Vista } from '../datos'
import type { Manifiesto } from '../equipos/Equipo'
import { FASES, luzLink, TONO_LUZ, type LuzLink } from '../equipos/estado'
import { haceTanto, vatios } from '../palabras'
import { Elegir } from '../planta/Elegir'
import { PanelCable, useSitioCable } from '../planta/PanelCable'
import { repartir, useMedidas } from '../planta/Planta'
import { RelojEmulado } from '../reloj'
import { planoSala, type PlanoSala } from '../sala/plano'
import { Latidos, type Pieza } from '../sala/Sala'
import { Hoja } from '../ui/piezas'
import { Signo } from '../ui/Signo'
import { Banco, Dial, medirBanco, type Paso } from './Banco'
import { FichaReal } from './FichasReal'
import { dicho, entradas, leer, probadas, usada } from './leido'
import { SalaReal } from './SalaReal'

const TITULO: Record<Paso, string> = {
  sin_link: 'El Link está apagado', arrancando: 'Arrancando', sin_adaptador: 'Falta el adaptador', oyendo: 'Oyendo el cable', cable_ocupado: 'Cable ocupado', buscando: 'Buscando el inversor',
  leyendo: 'Leyendo', no_contesta: 'Nadie contesta', dormido: 'Dormido hasta que salga el sol', desconocido: 'No sé qué equipo es',
}
const ORDEN = 'pnpm run link --origen real'

/** La hora de verdad: al volver de segundo plano se pone otra vez, que el teléfono para sus relojes. */
function useAhora() {
  const [d, poner] = useState(() => ({ nombre: REAL, lugar: SANTO_DOMINGO as never, hora: new Date().toISOString(), velocidad: 1, pausado: false }))
  useEffect(() => { const f = () => { if (!document.hidden) poner((a) => ({ ...a, hora: new Date().toISOString() })) }, t = setInterval(f, 60_000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [])
  return d
}
const NADA = () => {}
interface Fuera { lugares: Lugares; m: Manifiesto | null; alIr: (planta: string, combinacion?: string) => void }

export function Real(x: Fuera) {
  const real = useReal(true), hora = useAhora()
  return <RelojEmulado detalle={hora} alMover={NADA}><Dentro {...x} {...real} /></RelojEmulado>
}

function Dentro({ lugares, m, alIr, vista, cinta, perfil, cortada }: Fuera & { vista: Vista | null | undefined; cinta: Cinta; perfil: Perfil | null; cortada: boolean }) {
  const medidas = useMedidas(), sitio = useSitioCable(), { jornada, minuto, fase: luzDia } = useReloj()
  const [pieza, abrirPieza] = useState<Pieza | null>(null), [bus, abrirBus] = useState(false), [eligiendo, elegir] = useState(false), [copiada, avisar] = useState(false)
  const v = vista ?? null, paso: Paso = v?.fase ?? 'sin_link', noche = esOscura(luzDia)

  // La edad de las cosas se cuenta con la hora del Link: la del teléfono puede ir a otra.
  const desfase = useRef(0), [, tic] = useState(0)
  useMemo(() => { if (v) desfase.current = Date.now() - Date.parse(v.ts) }, [v])
  useEffect(() => { const t = setInterval(() => tic((n) => n + 1), 1000); return () => clearInterval(t) }, [])
  const ahora = Date.now() - desfase.current, l = useMemo(() => leer(v, perfil, ahora), [v, perfil, Math.floor(ahora / 1000)])

  // Mientras vuelve a conectar, el Link no dice de quién son los valores que guarda: se recuerda aquí.
  const ultimo = useRef<Vista['equipo']>(null)
  if (v?.equipo) ultimo.current = v.equipo
  else if (v && !Object.keys(v.valores).length) ultimo.current = null
  const equipo = v?.equipo ?? ultimo.current, conPerfil = equipo?.perfil ?? null
  const hayBateria = perfil ? perfil.registros.some((r) => r.clave === 'bateria.soc') : conPerfil ? l.de('bateria.soc') !== null : true
  const foto = !conPerfil || !m ? null : m.piezas[conPerfil] ? conPerfil : Object.entries(m.piezas).find(([, p]) => p.variante && equipo?.marca && p.variante.marca.toLowerCase().startsWith(equipo.marca.toLowerCase()))?.[0] ?? (hayBateria ? 'inversor-hibrido' : 'inversor-red')
  const estado = l.de('inversor.estado'), grave = v?.avisos.some((a) => a.gravedad === 'critica' && a.codigo !== 'red.sin_red'), luz = estado?.valor === 'falla' || grave ? 'luz-falla' : v?.avisos.length ? 'luz-aviso' : 'luz-bien', lucecita: LuzLink = luzLink(v)

  const usadas = useRef<{ de: string | null; k: Set<number> }>({ de: null, k: new Set() })
  if (usadas.current.de !== conPerfil) usadas.current = { de: conPerfil, k: new Set() }
  for (let k = 1; k <= 8; k++) if (usada(l, k)) usadas.current.k.add(k)
  const e = entradas(l, usadas.current.k), cuantas = Math.min(4, Math.max(1, e.length))

  const esAncho = medidas.ancho >= 900 && medidas.escala <= 1.4 && medidas.alto >= 520, lado = esAncho && bus && sitio.donde === 'lado' ? sitio.ancho : 0, abajo = esAncho && bus && sitio.donde === 'bajo' ? sitio.alto : 0
  const r = useMemo(() => repartir({ ...medidas, ancho: medidas.ancho - lado, alto: esAncho ? Math.max(520, medidas.alto - abajo) : medidas.alto }), [medidas, esAncho, lado, abajo]), ancha = r.forma === 'ancho', k = medidas.escala, alto = Math.max(ancha ? 520 : 0, medidas.alto - abajo)
  const plano = useMemo<PlanoSala>(() => {
    const p = planoSala({ ancho: r.anchoSala, alto: r.libreSala, strings: cuantas, bateria: hayBateria, aparatos: ancha ? 1 : 0, tactil: medidas.tactil, escala: k })
    if (!ancha) return p
    const x = p.tablero.x + 44, h = Math.min(p.inversor.alto, 122 * k)
    return { ...p, cuchilla: null, aparatos: [{ x, y: p.tablero.y - h / 2, ancho: Math.max(180, r.anchoSala - x - (r.anchoSala >= 1100 ? 40 : 20)), alto: h }] }
  }, [r, cuantas, hayBateria, ancha, medidas.tactil, k])
  const H = ancha ? Math.max(262, alto - plano.alto) : r.forma === 'acostado' ? medidas.alto : r.heroe, W = r.forma === 'acostado' ? r.heroe : r.anchoSala
  const borde = r.anchoSala >= 1100 ? 40 : 20, col = ancha ? borde + (r.anchoSala >= 1600 ? 460 : r.anchoSala >= 1100 ? 390 : 340) : 0
  const pisa = H - (ancha ? 54 : r.forma === 'acostado' ? 176 : 112), marco = useMemo<Marco>(() => ({ x: col, ancho: W - col, base: pisa - 20, alto: Math.max(48, pisa - 20 - (ancha ? 56 : 92)), baseLuna: pisa - 60 }), [col, W, pisa, ancha])
  const curvas = useMemo(() => curvasDe([], jornada, 5), [jornada]), astros = useAstros(marco, curvas)
  const sitioBanco = { x: col, ancho: W - col, alto: pisa - (ancha ? 40 : 62), suelo: pisa }, cajas = medirBanco({ m, pieza: foto, ...sitioBanco })
  const tapa = useCallback((a: number, b: number) => Math.min(Infinity, ...(cajas ? [cajas.L, cajas.I] : []).filter((c) => a < c.x + c.ancho && b > c.x).map((c) => c.y)), [cajas?.L.x, cajas?.L.y, cajas?.I.x, cajas?.I.y])
  const pv = l.de('pv.potencia'), soc = l.de('bateria.soc'), t = ancha ? 84 : 60, vieja = l.todos.length > 0 && l.todos.every((d) => d.viejo)
  const dial = useMemo(() => (v && (paso === 'buscando' || paso === 'no_contesta') ? probadas(cinta.lista, paso === 'buscando' ? Date.parse(v.desde) : Date.parse(v.desde) - 40_000) : []), [v, paso, cinta])
  const titulo = paso === 'leyendo' && estado ? dicho(estado) : TITULO[paso], cuando = !v ? null : paso === 'leyendo' ? (v.ultima ? haceTanto(v.ultima.ts, ahora) : null) : haceTanto(v.desde, ahora)

  const abrir = useCallback((p: Pieza) => abrirPieza((a) => (a === p ? null : p)), []), cable = () => { abrirPieza(null); abrirBus((b) => !b) }
  const ficha = <button type="button" className="sitio" onClick={() => { abrirPieza(null); elegir(true) }} aria-label={`Inversor real${equipo?.marca ? `, ${equipo.marca}` : ''}. Cambiar de planta`}><i className="punto" style={{ background: lucecita ? TONO_LUZ[lucecita] : 'var(--calle)' }} data-late={paso === 'leyendo' || lucecita === 'luz-vinculando' || undefined} /><span><b>{v?.origen === 'emulado' ? 'Emulado' : 'Real'}</b><small>{equipo?.marca ?? 'Inversor'}</small></span><Signo n="abajo" t={16} /></button>
  const mira = <span className="solo-lectura"><Signo n="mirar" t={16} />Solo lectura</span>, dudas = l.todos.some((d) => !d.verificado) ? <span className="solo-lectura"><span className="dudoso">Sin verificar</span></span> : null
  const orden = paso === 'sin_link' && vista === null ? <button type="button" className="orden" onClick={() => void copiar(ORDEN).then((si) => { avisar(si); setTimeout(() => avisar(false), 1600) })}><code>{ORDEN}</code><Signo n={copiada ? 'listo' : 'copiar'} t={18} /></button> : null
  const nadie = <div className="nadie"><Signo n={cinta.lista[0] && dormido(cinta.lista[0]) ? 'dormido' : 'oir'} t={34} /><b>{TITULO[paso]}</b></div>
  const instrumento = (formas: 'pila' | 'columnas') => <Instrumento cinta={cinta} perfil={perfil} real formas={formas} nadie={nadie} />
  const p = { v, l, e, m, cinta, luz, luzLink: lucecita }
  return (
    <main className="consola" data-forma={r.forma} data-real data-cortada={cortada || undefined} style={{ '--lado': `${lado}px`, '--abajo': `${abajo}px`, '--heroe': `${r.heroe}px` } as CSSProperties}>
      <div className="escenario">
        <section className="heroe" aria-label="El inversor" style={{ height: H }}>
          <Cielo ancho={W} alto={H} horizonte={pisa - 20} astros={astros as never} nubes={0} />
          <Astro astros={astros} tamano={t} sol={pv && !pv.viejo ? vatios(Number(pv.valor)) : null} luna={soc && !soc.viejo ? porciento(Number(soc.valor)) : null} tapa={tapa} />
          {vista === undefined ? null : <Banco fase={paso} m={m} pieza={foto} luz={luz} luzLink={lucecita} cinta={cinta} {...sitioBanco} vieja={vieja} />}
          {pv && !pv.viejo ? <CifraDelante astros={astros} tamano={t} sol={vatios(Number(pv.valor))} /> : null}
          {ancha ? (
            <>
              <div className="palabras">{ficha}<h1 aria-live="polite">{titulo}</h1><div className="momento"><b className="hora">{horaDe(minuto)}</b><small>{fechaLarga(jornada.dia)}</small></div><div className="fila">{mira}{dudas}{cuando ? <span className="solo-lectura"><Signo n="reloj" t={16} />{cuando}</span> : null}</div>{dial.length ? <Dial p={dial} /> : null}{orden}</div>
              <div className="mandos"><button type="button" className="bt boton-cable" aria-expanded={bus} aria-label="El cable" onClick={cable}><Signo n="cable" t={20} /><Latidos cinta={cinta} cuantos={24} /></button></div>
            </>
          ) : (
            <>
              <div className="arriba"><span className="izquierda">{ficha}{mira}{dudas}</span><span className="reloj"><b>{horaDe(minuto)}</b><small>{fechaCorta(jornada.dia).replace(/ \d+$/, '')}</small></span></div>
              <div className="pasa">{dial.length ? <Dial p={dial} /> : null}{orden}<p className="fase" aria-live="polite"><b>{titulo}</b>{cuando ? <small aria-live="off">{cuando}</small> : null}</p></div>
            </>
          )}
        </section>
      </div>
      <div className={ancha ? undefined : 'debajo'}><SalaReal {...p} plano={plano} astros={astros} pieza={foto} hayBateria={hayBateria} abierta={pieza} alAbrir={abrir} /></div>
      {ancha ? null : <nav className="muelle" aria-label="El cable"><button type="button" className="al-cable" onClick={cable}><Signo n="cable" t={24} /><Latidos cinta={cinta} cuantos={28} /><b>{v ? FASES[v.fase] : 'Apagado'}</b></button></nav>}
      {pieza ? <FichaReal key={pieza} {...p} pieza={pieza} foto={foto} alCable={() => { abrirPieza(null); abrirBus(true) }} alCerrar={() => abrirPieza(null)} /> : null}
      {bus ? ancha ? <PanelCable sitio={sitio} alCerrar={() => abrirBus(false)}>{instrumento(sitio.donde === 'lado' ? 'pila' : 'columnas')}</PanelCable>
        : <Hoja titulo={<>Cable<small>{equipo?.modelo ?? equipo?.marca ?? TITULO[paso]}</small></>} clase="cable" entera alCerrar={() => abrirBus(false)}>{instrumento(r.forma === 'acostado' ? 'columnas' : 'pila')}</Hoja> : null}
      {eligiendo ? <Elegir lugares={lugares} planta={REAL} combinacion={null} cambiandoA={null} noche={noche} m={m} alElegir={alIr} alCerrar={() => elegir(false)} /> : null}
      {cortada ? <div className="aviso" role="status"><Signo n="aviso" t={18} />Sin conexión con el emulador</div> : null}
    </main>
  )
}
