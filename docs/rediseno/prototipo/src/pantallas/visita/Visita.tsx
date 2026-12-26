import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { fecha, lee as negocio } from '../../datos/negocio.ts'
import { informeDe } from '../../datos/informe.ts'
import { Capa } from '../../ui/Navegacion'
import type { Hoja } from './Campos'
import { Enviada } from './Cierre'
import { usarVisita } from './datos.ts'
import { diaVisita } from './almacen.ts'
import { Problema } from './Hojas'
import { Modo } from './Modo'
import { Salida } from './Salida'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
/** La visita, de «Salgo» a «Enviada». Esta es la única pieza que sabe de dónde salen los datos: todo lo de dentro recibe `d` y `hacer`. */
export function Visita() {
  const c = usar(), { ver, ir, avisar, verSistema } = c, id = ver.de ?? '', V = usarVisita(id), [hoja, abre] = useState<Hoja | null>(null)
  const informe = useMemo(() => { if (!V) return null; const { d } = V, v = negocio().visitas.find((q) => q.id === id)!; return informeDe({ t: d.t, P: d.P, c: d.c, item: d.item, equipos: d.equipos, tipo: d.tipo, fecha: fecha(diaVisita(v)), tecnico: { nombre: d.tecnico, ini: 'RP' }, resumen: d.t.resumen ?? d.borrador, piezas: d.piezas, proxima: (q) => { const m = parseInt(q); return `${MESES[(0 + m) % 12]} ${m >= 12 ? 2028 : 2027}` } }) }, [V?.d.t, V?.d.borrador]) // eslint-disable-line
  if (!V || !informe) return null
  const { d, hacer } = V, casa = () => ir({ id: 'inicio' }), llamar = () => avisar(`Llamando a ${d.item.cliente}`), ficha = () => verSistema(d.item.id)
  if (d.t.fase === 'sitio') return <Modo key={id} d={d} hacer={hacer} informe={informe} pausa={casa} llamar={llamar} ficha={ficha} avisa={avisar} />
  if (d.t.fase === 'enviada') return <Enviada d={d} informe={informe} sale={casa} siguiente={(s) => ir({ id: 'visita', de: s })} />
  return <><Salida d={d} hacer={hacer} abre={abre} volver={casa} ficha={ficha} llamar={llamar} avisa={() => avisar('Mensaje listo en WhatsApp')} /><Capa abierta={hoja?.q === 'problema'} cerrar={() => abre(null)} lado="abajo" nombre="Tengo un problema"><Problema d={d} hacer={hacer} abre={abre} cerrar={() => abre(null)} llamar={llamar} sale={casa} /></Capa></>
}
