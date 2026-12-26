import { BotonIcono, Carga, Insignia } from '../../ui/base'
import { Icono } from '../../iconos'
import { comoLlegar, type Item } from '../../datos/flota.ts'
import { CASO } from '../../datos/casos.ts'
import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { fecha, lee as negocio } from '../../datos/negocio.ts'
import { informeDe } from '../../datos/informe.ts'
import { Capa } from '../../ui/Navegacion'
import type { Hoja } from './Campos'
import { Enviada } from './Cierre'
import { usarVisita } from './datos.ts'
import { diaVisita, useSenal } from './almacen.ts'
import { Problema } from './Hojas'
import { Modo } from './Modo'
import { Salida } from './Salida'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
/** La visita, de «Salgo» a «Enviada». Esta es la única pieza que sabe de dónde salen los datos: todo lo de dentro recibe `d` y `hacer`. */
export function Visita() {
  const c = usar(), { ver, ir, avisar, verSistema } = c, id = ver.de ?? '', V = usarVisita(id), [hoja, abre] = useState<Hoja | null>(null)
  const informe = useMemo(() => { if (!V) return null; const { d } = V, v = negocio().visitas.find((q) => q.id === id)!; return informeDe({ t: d.t, P: d.P, c: d.c, item: d.item, equipos: d.equipos, tipo: d.tipo, fecha: fecha(diaVisita(v)), tecnico: { nombre: d.tecnico, ini: 'RP' }, resumen: d.t.resumen ?? d.borrador, piezas: d.piezas, proxima: (q) => { const m = parseInt(q); return `${MESES[(0 + m) % 12]} ${m >= 12 ? 2028 : 2027}` } }) }, [V?.d.t, V?.d.borrador]) // eslint-disable-line
  if (V && CASO === 'sinabrir') return <SinBajar x={V.d.item} cuando={V.d.otroDia ?? 'Hoy'} volver={() => ir({ id: 'inicio' })} llamar={() => avisar(`Llamando a ${V.d.item.cliente}`)} />
  if (!V || !informe) return null
  const { d, hacer } = V, casa = () => ir({ id: 'inicio' }), llamar = () => avisar(`Llamando a ${d.item.cliente}`), ficha = () => verSistema(d.item.id)
  if (d.t.fase === 'sitio') return <Modo key={id} d={d} hacer={hacer} informe={informe} pausa={casa} llamar={llamar} ficha={ficha} avisa={avisar} />
  if (d.t.fase === 'enviada') return <Enviada d={d} informe={informe} sale={casa} siguiente={(s) => ir({ id: 'visita', de: s })} />
  return <><Salida d={d} hacer={hacer} abre={abre} volver={casa} ficha={ficha} llamar={llamar} avisa={() => avisar('Mensaje listo en WhatsApp')} /><Capa abierta={hoja?.q === 'problema'} cerrar={() => abre(null)} lado="abajo" nombre="Tengo un problema"><Problema d={d} hacer={hacer} abre={abre} cerrar={() => abre(null)} llamar={llamar} sale={casa} /></Capa></>
}

/** Esta visita nunca se bajó con señal. Lo que se sabe por la agenda alcanza para llegar; con señal se baja sola. */
function SinBajar({ x, cuando, volver, llamar }: { x: Item; cuando: string; volver: () => void; llamar: () => void }) {
  const { senal } = useSenal()
  return <div className="vi-salida vi-sin"><header className="vi-s-b"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><BotonIcono n="telefono" nombre={`Llamar a ${x.cliente}`} onClick={llamar} /></header>
    <main className="vi-sin-c"><Insignia n={senal ? 'descargar' : 'sindatos'} de="galleta9" a="flor" t={104} fondo="var(--celda)" icono={46} /><h1 className="titular">{senal ? 'Bajando la visita' : 'Falta bajar esta visita'}</h1><p className="tinta2">{senal ? 'Un momento' : 'Se baja sola en cuanto haya señal. Lo que midas antes, apúntalo.'}</p>{senal && <Carga t={48} />}</main>
    <section className="bloque"><div className="celda"><b className="titular">{x.nombre}</b><p className="tinta2">{x.cliente}, {x.sector}</p><p className="tinta2">{cuando}</p></div><div className="celda ad-acc"><a className="bt en-sol" href={comoLlegar(x)} target="_blank" rel="noreferrer"><Icono n="ruta" t={22} />Cómo llegar</a></div></section></div>
}
