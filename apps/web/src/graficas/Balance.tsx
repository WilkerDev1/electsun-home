import { useState } from 'react'
import { muelles } from '../../tokens'
import { useResumen, usar } from '../contexto'
import { num } from '../datos/modelo.ts'
import { Icono, type NombreIcono } from '../iconos'
import { useAncho, useMuelle, useVisto } from '../movimiento'
import { Trama, useIds } from './comun'

type Nodo = { id: string; n: NombreIcono; nombre: string; v: number | null; color: string; y?: number; h?: number }
/** Balance del día: de dónde salió y adónde fue. El ancho de cada cinta es su energía; tocar un extremo aísla su camino. */
export function Balance({ alto = 230 }: { alto?: number }) {
  const { b } = useResumen(), { sistema: s } = usar(), [ref, { w }] = useAncho<HTMLDivElement>(330), [vis, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.efecto.lento), id = useIds(), [solo, ponerSolo] = useState<string | null>(null)
  const izq: Nodo[] = [{ id: 'sol', n: 'sol', nombre: 'Sol', v: b.sol, color: 'var(--sol)' }, { id: 'bat', n: 'bateria', nombre: 'Batería', v: b.bateriaSale, color: 'var(--bateria)' }, { id: 'red', n: 'poste', nombre: 'La calle', v: b.comprada ?? b.calleCasa, color: 'var(--calle)' }].filter((x) => (x.id !== 'red' || s.tipo !== 'aislado') && (x.id !== 'bat' || s.tipo !== 'inyeccion')) as Nodo[]
  const der: Nodo[] = [{ id: 'casa', n: 'casa', nombre: 'Casa', v: b.casa, color: 'var(--casa)' }, { id: 'cbat', n: 'bateria', nombre: 'Batería', v: b.solBateria, color: 'var(--bateria)' }, { id: 'cred', n: 'poste', nombre: 'La calle', v: b.solCalle, color: 'var(--calle)' }, { id: 'calor', n: 'inversor', nombre: 'Inversor', v: b.perdida, color: 'var(--tinta2)' }].filter((x) => (x.id !== 'cred' || s.tipo !== 'aislado') && (x.id !== 'cbat' || s.tipo !== 'inyeccion') && (x.id !== 'calor' || x.v !== null)) as Nodo[]
  const o = (v: number | null) => v ?? 0, total = Math.max(0.1, izq.reduce((a, q) => a + o(q.v), 0)), min = 34, sitio = (L: Nodo[]) => { const libre = alto - (L.length - 1) * 8, altos = L.map((q) => Math.max(min, (o(q.v) / total) * libre)), sobra = altos.reduce((a, x) => a + x, 0) - libre, g = altos.indexOf(Math.max(...altos)); altos[g]! -= Math.max(0, sobra); let y = Math.max(0, -sobra) / 2; L.forEach((q, i) => { q.y = y; q.h = altos[i]!; y += altos[i]! + 8 }) }
  sitio(izq); sitio(der)
  const lazos: [string, string, number][] = [['sol', 'casa', o(b.solCasa)], ['sol', 'cbat', o(b.solABateria)], ['sol', 'cred', o(b.solCalle)], ['bat', 'casa', o(b.bateriaCasa)], ['sol', 'calor', o(b.solCasa) + o(b.solCalle) > 0 ? o(b.perdida) - o(b.bateriaSale) + o(b.bateriaCasa) : 0], ['bat', 'calor', o(b.bateriaSale) - o(b.bateriaCasa)], ['red', 'casa', o(b.calleCasa)], ['red', 'cbat', o(b.calleABateria)]]
  const usoI: Record<string, number> = {}, usoD: Record<string, number> = {}, ax = w < 420 ? 92 : 112, x0 = ax + 6, x1 = w - ax - 6, mx = (x0 + x1) / 2
  const caja = (q: Nodo, lado: 'i' | 'd') => { const on = !solo || solo === q.id || lazos.some(([a, z]) => (a === q.id && z === solo) || (z === q.id && a === solo)); return (
    <button type="button" key={q.id} className={`nodo ${lado}`} style={{ top: q.y, height: q.h, width: ax, opacity: on ? 1 : 0.35, ['--c' as string]: q.color }} aria-pressed={solo === q.id} aria-label={`${q.nombre}: ${num(q.v)} kilovatios hora`} onClick={() => ponerSolo(solo === q.id ? null : q.id)} onPointerEnter={(e) => e.pointerType === 'mouse' && ponerSolo(q.id)} onPointerLeave={(e) => e.pointerType === 'mouse' && ponerSolo(null)}>
      <Icono n={q.n} t={20} /><span><b>{num(q.v, o(q.v) >= 100 ? 0 : 1)}</b>{(q.h ?? 0) > 44 && <small>{q.nombre}</small>}</span></button>) }
  return (
    <div ref={vis}><div ref={ref} className="balance" style={{ height: alto }}>
      <svg width={w} height={alto} aria-hidden style={{ display: 'block' }}><defs><Trama id={id('t')} color="var(--calle)" paso={7} grueso={3} /></defs>
        {lazos.map(([a, z, v], i) => { const A = izq.find((q) => q.id === a), Z = der.find((q) => q.id === z); if (!A || !Z || v < 0.05) return null
          const hA = (v / Math.max(0.01, o(A.v))) * A.h!, hZ = (v / Math.max(0.01, o(Z.v))) * Z.h!, yA = A.y! + (usoI[a] ?? 0), yZ = Z.y! + (usoD[z] ?? 0); usoI[a] = (usoI[a] ?? 0) + hA; usoD[z] = (usoD[z] ?? 0) + hZ
          const on = !solo || solo === a || solo === z, medio = `M${x0} ${yA + hA / 2}C${mx} ${yA + hA / 2} ${mx} ${yZ + hZ / 2} ${x1} ${yZ + hZ / 2}`
          return <g key={i} opacity={(on ? 1 : 0.16) * k} style={{ transition: 'opacity .25s' }}><linearGradient id={id('g' + i)}><stop offset="0" stopColor={A.color} /><stop offset="1" stopColor={Z.id === 'casa' ? A.color : Z.color} /></linearGradient>
            <path d={`M${x0} ${yA}C${mx} ${yA} ${mx} ${yZ} ${x1} ${yZ}V${yZ + hZ - 1.5}C${mx} ${yZ + hZ - 1.5} ${mx} ${yA + hA - 1.5} ${x0} ${yA + hA - 1.5}Z`} fill={a === 'red' ? `url(#${id('t')})` : `url(#${id('g' + i)})`} opacity=".5" />
            <path d={medio} fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth={Math.min(5, 2 + hA / 20)} strokeDasharray=".1 26" strokeLinecap="round" className="corre" style={{ ['--paso' as string]: -26, ['--dur' as string]: `${2.6 - Math.min(1.4, v / 12)}s` }} /></g> })}
      </svg>{izq.map((q) => caja(q, 'i'))}{der.map((q) => caja(q, 'd'))}
    </div></div>
  )
}
