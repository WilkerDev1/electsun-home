import { useMemo, useState } from 'react'
import { usar } from '../contexto'
import { nombreDe } from '../datos/periodos.ts'
import { Carga } from '../ui/base'
import { Fichas, SERIES, type Serie } from './Dia'
import { leidaEn, Seguida, useJuntas, useSeguidas, type CurvaS } from './Seguida'
import { useTramo, type Tramo } from './useZoom'
import { conPuntos, valorSuelto } from './ventana.ts'

const TODAS = SERIES.map((s) => s.id)
/** Los días de un periodo, seguidos: las mismas cuatro curvas del día. `k0`: hace cuántos días fue el primero. */
export function useDiasSeguidos(sistema: string, k0: number, n: number, tramo: Tramo, vistas: Serie[], activo: boolean, solo: Serie[] = TODAS) {
  const { fin: hoy } = usar(), [mirada, mirar] = useState<number | null>(null), q = useSeguidas(sistema, solo, k0, n, tramo, hoy, activo), J = useJuntas(q), fin = k0 - n + 1 <= 0 ? (n - 1) * 24 + hoy : n * 24
  const L = useMemo(() => SERIES.filter((s) => vistas.includes(s.id) && J[s.id]?.v.some((v) => v !== null)).map((s): CurvaS => ({ id: s.id, nombre: s.nombre, color: s.trazo, relleno: s.id === 'pv', punteada: s.id === 'calle', f: J[s.id]!, mueve: conPuntos(q.cerca[s.id]) })), [J, vistas, q.cerca])
  return { ...q, J, L, n, k0, fin, tramo, mirada, mirar }
}
export type Dias = ReturnType<typeof useDiasSeguidos>
/** Las curvas que se ven y cuánto marcaba cada una en la raya. */
export function FichasSeguidas({ S, vistas, poner }: { S: Dias; vistas: Serie[]; poner: (v: Serie[]) => void }) {
  const [v] = useTramo(S.tramo), h = leidaEn(S.mirada, v, S.fin)
  return <Fichas vistas={vistas} poner={poner} hay={(k) => !!S.J[k]?.v.some((x) => x !== null)} lee={(k) => (S.J[k] ? valorSuelto(S.J[k], h) : null)} />
}
export function DiasSeguidos({ S, alto }: { S: Dias; vistas?: Serie[]; alto: number }) {
  return S.base ? <Seguida L={S.L} n={S.n} k0={S.k0} dia={(i) => nombreDe('dia', S.k0 - i).medio} tramo={S.tramo} mirada={S.mirada} mirar={S.mirar} fin={S.fin} u="kW" dec={1} alto={alto} nombre="Potencia de esos días" /> : <SinDias S={S} alto={alto} />
}
/** Mientras llegan, o si no llegaron. */
export const SinDias = ({ S, alto }: { S: { falta: boolean; otra: () => void }; alto: number }) => <div className="dias-0" style={{ height: alto }}>{S.falta ? <><span className="etiqueta tinta2">No se pudo cargar</span><button type="button" className="bt chico tono" onClick={S.otra}>Reintentar</button></> : <Carga />}</div>
