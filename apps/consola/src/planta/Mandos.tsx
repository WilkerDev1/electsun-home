import type { Perfil } from '@electsun/contratos'
import { useMemo, useState } from 'react'
import { horaDe } from '@/formato'
import { alturaEn } from '@/reloj/sol'
import { useReloj } from '../base/reloj'
import type { Detalle, Dia, Entrada } from '../datos'
import { ACHAQUES, averias, FALLAS, normalidad, ORDEN_ACHAQUES, ORDEN_FALLAS, tocada } from '../palabras'
import { Hoja } from '../ui/Hoja'
import { Barra, Boton, Grupo, Losa } from '../ui/piezas'
import { Signo } from '../ui/Signo'

export type Panel = 'hora' | 'nubes' | 'provocar'
type Manda = (e: Entrada) => void
const VELOCIDADES = [{ valor: 1, texto: 'Normal' }, { valor: 60, texto: '1 min/s' }, { valor: 600, texto: '10 min/s' }, { valor: 3600, texto: '1 h/s' }] as const

export const Velocidad = ({ d, mandar }: { d: Detalle; mandar: Manda }) => <Grupo nombre="Velocidad" opciones={VELOCIDADES} valor={d.velocidad as 1} alElegir={(velocidad) => mandar({ velocidad, pausado: false })} />
export const Pausa = ({ d, mandar }: { d: Detalle; mandar: Manda }) => <Boton n={d.pausado ? 'seguir' : 'pausa'} etiqueta={d.pausado ? 'Seguir' : 'Pausar'} clase={d.pausado ? 'en-sol' : ''} alTocar={() => mandar({ pausado: !d.pausado })} />
const cieloDicho = (n: number) => (n < 0.15 ? 'Despejado' : n < 0.45 ? 'Algunas nubes' : n < 0.8 ? 'Nublado' : 'Cubierto')
export const Nubes = ({ d, mandar }: { d: Detalle; mandar: Manda }) => <Barra clase="nubes" nombre="Nubes" valor={Math.round(d.clima.nubes * 100)} paso={5} voz={cieloDicho(d.clima.nubes)} antes={<Signo n="sol" />} despues={<Signo n="nubes" />} alCambiar={(n) => mandar({ nubes: n / 100 })} />

/** El día entero en una tira: lo que dieron los paneles y lo que gastó la casa. Se recorre con el dedo. */
export function DiaEnTira({ dia, alto = 84 }: { dia: Dia | null; alto?: number }) {
  const { jornada, lugar, minuto, explorar, soltar } = useReloj(), W = 288
  const g = useMemo(() => {
    const p = (dia?.puntos ?? []).map((q) => ({ i: (q.t * 1000 - jornada.inicio) / 300_000, pv: q.pv, carga: q.carga })).filter((q) => q.i >= 0 && q.i <= W), tope = Math.max(1500, ...p.map((q) => Math.max(q.pv, q.carga))) * 1.12
    const linea = (k: 'pv' | 'carga') => p.map((q, i) => `${i ? 'L' : 'M'}${q.i.toFixed(1)} ${(alto - (q[k] / tope) * alto).toFixed(1)}`).join('')
    return { pv: linea('pv'), carga: linea('carga'), area: p.length ? `${linea('pv')}L${p.at(-1)!.i.toFixed(1)} ${alto}L${p[0]!.i.toFixed(1)} ${alto}Z` : '' }
  }, [dia, jornada, alto])
  const claro = useMemo(() => { const e = Array.from({ length: 97 }, (_, i) => alturaEn(jornada, i * 15, lugar)); const a = e.findIndex((h) => h > 0), b = e.findLastIndex((h) => h > 0); return [a * 3, b * 3] as const }, [jornada, lugar])
  const [mio, poner] = useState(false)
  return (
    <div className="tira-dia">
      <svg viewBox={`0 0 ${W} ${alto}`} preserveAspectRatio="none" height={alto} aria-hidden>
        <rect x={0} y={0} width={claro[0]} height={alto} className="noche" /><rect x={claro[1]} y={0} width={W - claro[1]} height={alto} className="noche" />
        <path d={g.area} className="area" /><path d={g.pv} className="pv" /><path d={g.carga} className="carga" />
      </svg>
      <input type="range" min={1} max={1438} step={5} value={minuto} aria-label="Hora de la planta" aria-valuetext={horaDe(minuto)} style={{ '--v': minuto / 1440 } as never}
        onChange={(e) => { poner(true); explorar(Number(e.target.value)) }} onPointerUp={() => { if (mio) { poner(false); soltar() } }} onKeyUp={() => { if (mio) { poner(false); soltar() } }} onBlur={() => { if (mio) { poner(false); soltar() } }} />
      <span className="aguja" aria-hidden style={{ left: `${(minuto / 1440) * 100}%` }}><b>{horaDe(minuto)}</b></span>
    </div>
  )
}

type Bits = NonNullable<Perfil['registros'][number]['bits']>[string]
/** Cada registro de avisos, por lo que cuenta. */
const APARTADOS = [{ valor: 'falla.1', texto: 'Inversor' }, { valor: 'alarma.1', texto: 'Calle' }, { valor: 'alarma.2', texto: 'Enlace' }, { valor: 'falla.2', texto: 'Batería' }] as const
/** Todos los avisos que sabe dar este inversor, uno a uno, con el bit de su registro. */
function PorCodigo({ d, perfil, mandar }: { d: Detalle; perfil: Perfil; mandar: Manda }) {
  const hay = APARTADOS.filter((a) => perfil.registros.some((r) => r.clave === a.valor && r.bits)), lit = new Set([...d.codigos.map((c) => c.codigo), ...(d.provocados ?? [])])
  const [cual, ver] = useState<(typeof APARTADOS)[number]['valor']>(hay[0]?.valor ?? 'falla.1'), registro = perfil.registros.find((r) => r.clave === cual), bits = Object.entries(registro?.bits ?? {}) as [string, Bits][]
  return (
    <section className="por-codigo" aria-label="Avisos del inversor, por su código">
      <Grupo nombre="De qué" opciones={hay} valor={cual} alElegir={ver} clase="bajo" />
      <div className="codigos">{bits.map(([bit, b]) => (
        <button key={b.codigo} type="button" role="switch" aria-checked={lit.has(b.codigo)} aria-label={`${b.texto}, ${b.gravedad === 'critica' ? 'falla' : 'aviso'} ${b.codigo}`} onClick={() => mandar({ codigos: { [b.codigo]: !lit.has(b.codigo) } })}>
          <Signo n={b.gravedad === 'critica' ? 'falla' : b.gravedad === 'info' ? 'aviso' : 'alerta'} t={18} /><span>{b.texto}</span><small>{/^[A-Z]/.test(b.codigo) ? b.codigo : `bit ${bit}`}</small>
        </button>
      ))}</div>
    </section>
  )
}

/** Todo lo que se puede estropear, en losas. */
export function Provocar({ d, perfil, mandar }: { d: Detalle; perfil: Perfil | null; mandar: Manda }) {
  const [codigos, abrir] = useState(false), porRadio = !!d.radio?.activa
  return (
    <>
      <div className="losas">
        <Losa n="sinLuz" nombre="Sin luz" si={!d.red.presente} tono="mal" alCambiar={(si) => mandar({ redPresente: !si })} />
        {ORDEN_FALLAS.filter((f) => f !== 'bms_sin_comunicacion' || d.bateria).map((f) => <Losa key={f} n={FALLAS[f].signo} nombre={FALLAS[f].nombre} si={d.fallas.includes(f)} tono="mal" alCambiar={(si) => mandar({ fallas: si ? [...d.fallas, f] : d.fallas.filter((x) => x !== f) })} />)}
        {d.bateria ? ORDEN_ACHAQUES.map((a) => <LosaBateria key={a} a={a} d={d} mandar={mandar} />) : null}
        {d.puerto && !porRadio ? <Losa n="sueltoCable" nombre="Cable suelto" si={d.puerto.suelto} tono="mal" alCambiar={(suelto) => mandar({ cable: { suelto } })} /> : null}
        {d.internet && !porRadio ? <Losa n="sinInternet" nombre="Sin internet" si={d.internet.cortado} tono="mal" alCambiar={(si) => mandar({ internet: !si })} /> : null}
        <button type="button" className="losa" disabled={!tocada(d)} onClick={() => mandar(normalidad(d))}><Signo n="normal" t={24} /><span>Todo normal</span></button>
      </div>
      {d.provocados && perfil ? <button type="button" className="bt tono" aria-expanded={codigos} onClick={() => abrir(!codigos)}><Signo n="codigos" t={20} />Por código<Signo n={codigos ? 'arriba' : 'abajo'} t={16} /></button> : null}
      {codigos && d.provocados && perfil ? <PorCodigo d={d} perfil={perfil} mandar={mandar} /> : null}
    </>
  )
}

/** Un mal de la batería, para darlo o quitarlo. */
export const LosaBateria = ({ a, d, mandar }: { a: keyof typeof ACHAQUES; d: Detalle; mandar: Manda }) => { const l = d.bateria?.achaques ?? []; return <Losa n={ACHAQUES[a].signo} nombre={ACHAQUES[a].nombre} si={l.includes(a)} tono="mal" alCambiar={(si) => mandar({ bateria: si ? [...l, a] : l.filter((x) => x !== a) })} /> }

/** Los mandos de siempre, al alcance del pulgar. Lo que tiene grados abre su panel justo encima. */
export function Muelle({ d, perfil, dia, panel, alAbrir, mandar, alCable }: { d: Detalle; perfil: Perfil | null; dia: Dia | null; panel: Panel | null; alAbrir: (p: Panel | null) => void; mandar: Manda; alCable: () => void }) {
  const { minuto } = useReloj(), corta = !d.red.presente, malas = averias(d), radio = !!d.radio?.activa
  const abre = (p: Panel) => ({ 'aria-expanded': panel === p, onClick: () => alAbrir(panel === p ? null : p) })
  return (
    <>
      {panel === 'hora' ? (
        <Hoja titulo="Hora" clase="baja" alCerrar={() => alAbrir(null)} cabecera={<Boton n="ahora" clase="chico" alTocar={() => mandar({ hora: null, velocidad: 1, pausado: false })} disabled={d.horaReal}>Ahora</Boton>}>
          <div className="cuerpo"><DiaEnTira dia={dia} /><Velocidad d={d} mandar={mandar} /></div>
        </Hoja>
      ) : panel === 'nubes' ? (
        <Hoja titulo="Nubes" clase="baja" alCerrar={() => alAbrir(null)} cabecera={<Boton n="normal" clase="chico" alTocar={() => mandar({ nubes: null })} disabled={d.mandos.nubes === null}>Las del día</Boton>}>
          <div className="cuerpo"><Nubes d={d} mandar={mandar} /></div>
        </Hoja>
      ) : panel === 'provocar' ? <Hoja titulo="Provocar" clase="baja" alCerrar={() => alAbrir(null)}><div className="cuerpo"><Provocar d={d} perfil={perfil} mandar={mandar} /></div></Hoja> : null}
      <nav className="muelle" aria-label="Mandos">
        <button type="button" aria-label={d.pausado ? 'Seguir' : 'Pausar'} data-si={d.pausado || undefined} onClick={() => mandar({ pausado: !d.pausado })}><Signo n={d.pausado ? 'seguir' : 'pausa'} t={24} /><small>{d.velocidad === 1 ? 'Normal' : d.velocidad === 60 ? '1 min' : d.velocidad === 600 ? '10 min' : '1 h'}</small></button>
        <button type="button" className="hora" aria-label={`Hora: ${horaDe(minuto)}`} {...abre('hora')}><b>{horaDe(minuto).split(' ')[0]}</b><small>{horaDe(minuto).split(' ')[1]}</small></button>
        <button type="button" aria-label={`Nubes: ${cieloDicho(d.clima.nubes)}`} {...abre('nubes')}><Signo n={d.clima.nubes < 0.15 ? 'sol' : 'nubes'} t={24} /><small>{Math.round(d.clima.nubes * 100)}%</small></button>
        <button type="button" role="switch" aria-checked={!corta} aria-label="Luz de la calle" data-mal={corta || undefined} onClick={() => mandar({ redPresente: corta })}><Signo n={corta ? 'sinLuz' : 'luz'} t={24} /><small>Calle</small></button>
        <button type="button" className="provoca" aria-label="Provocar una avería" data-mal={malas > 0 || undefined} {...abre('provocar')}><Signo n="travesura" t={24} /><small>{malas ? `${malas}` : 'Provocar'}</small></button>
        <button type="button" aria-label={radio ? 'El Bluetooth' : 'El cable'} onClick={alCable}><Signo n={radio ? 'bluetooth' : 'cable'} t={24} /><small>{radio ? 'Enlace' : 'Cable'}</small></button>
      </nav>
    </>
  )
}
