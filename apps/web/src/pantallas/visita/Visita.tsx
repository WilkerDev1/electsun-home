import { BotonIcono, Carga, Insignia } from '../../ui/base'
import { Icono } from '../../iconos'
import { comoLlegar, type Item } from '../../datos/flota.ts'
import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { cuentaDe, fechaVisita, porBajar, proximaEn, sinVisitaDe, segunFalla } from '../../datos/app.ts'
import { informeDe } from '../../datos/informe.ts'
import { Capa } from '../../ui/Navegacion'
import { llama } from '../tecnico'
import type { Hoja } from './Campos'
import { Enviada } from './Cierre'
import { usarVisita } from './datos.ts'
import { useSenal } from './almacen.ts'
import { Problema } from './Hojas'
import { Modo } from './Modo'
import { Salida } from './Salida'

/** La visita, de «Salgo» a «Enviada». Esta es la única pieza que sabe de dónde salen los datos: todo lo de dentro recibe `d` y `hacer`. */
export function Visita() {
  const c = usar(), { ver, ir, avisar, verSistema } = c, id = ver.de ?? '', V = usarVisita(id), [hoja, abre] = useState<Hoja | null>(null)
  const informe = useMemo(() => { if (!V) return null; const { d } = V; return informeDe({ t: d.t, P: d.P, c: d.c, item: d.item, equipos: d.equipos, tipo: d.tipo, fecha: fechaVisita(id), tecnico: { nombre: d.tecnico, ini: cuentaDe('tecnico').ini }, resumen: d.t.resumen ?? d.borrador, piezas: d.piezas, proxima: proximaEn, aplazado: d.aplazado }) }, [V?.d.t, V?.d.borrador]) // eslint-disable-line
  const falta = porBajar(id); if (falta) return <SinBajar {...falta} volver={() => ir({ id: 'inicio' })} llamar={() => llama(falta.x, avisar)} />
  if (!V || !informe) return <Espera t={sinVisitaDe(id)} volver={() => ir({ id: 'inicio' })} />
  const { d, hacer } = V, casa = () => ir({ id: 'inicio' }), llamar = () => llama(d.item, avisar), ficha = () => verSistema(d.item.id)
  if (d.t.fase === 'sitio') return <Modo key={id} d={d} hacer={hacer} informe={informe} pausa={casa} llamar={llamar} ficha={ficha} avisa={avisar} />
  if (d.t.fase === 'enviada') return <Enviada d={d} informe={informe} sale={casa} siguiente={(s) => ir({ id: 'visita', de: s })} />
  return <><Salida d={d} hacer={hacer} abre={abre} volver={casa} ficha={ficha} llamar={llamar} avisa={() => avisar('Mensaje listo en WhatsApp')} /><Capa abierta={hoja?.q === 'problema'} cerrar={() => abre(null)} lado="abajo" nombre="Tengo un problema"><Problema d={d} hacer={hacer} abre={abre} cerrar={() => abre(null)} llamar={llamar} sale={casa} /></Capa></>
}

/** Esta visita nunca se bajó con señal. Lo que se sabe por la agenda alcanza para llegar; con señal se baja sola. */
function SinBajar({ x, cuando, nueva, volver, llamar }: { x: Item; cuando: string; nueva?: boolean; volver: () => void; llamar: () => void }) {
  const { senal } = useSenal()
  return <div className="vi-salida vi-sin"><header className="vi-s-b"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><BotonIcono n="telefono" nombre={`Llamar a ${x.cliente}`} onClick={llamar} /></header>
    <main className="vi-sin-c"><Insignia n={nueva ? (senal ? 'arriba' : 'sindatos') : senal ? 'descargar' : 'sindatos'} de="galleta9" a="flor" t={104} fondo="var(--celda)" icono={46} /><h1 className="titular">{nueva ? 'Visita nueva' : senal ? 'Bajando la visita' : 'Falta bajar esta visita'}</h1><p className="tinta2">{nueva ? (senal ? 'Subiendo' : `Se crea ${segunFalla('en cuanto haya señal', 'en cuanto Electsun responda')}. Lo que midas antes, apúntalo.`) : senal ? 'Un momento' : `Se baja sola ${segunFalla('en cuanto haya señal', 'en cuanto Electsun responda')}. Lo que midas antes, apúntalo.`}</p>{senal && <Carga t={48} />}</main>
    <section className="bloque"><div className="celda"><b className="titular">{x.nombre}</b><p className="tinta2">{[x.cliente, x.sector].filter(Boolean).join(', ')}</p><p className="tinta2">{cuando}</p></div><div className="celda ad-acc"><a className="bt en-sol" href={comoLlegar(x)} target="_blank" rel="noreferrer"><Icono n="ruta" t={22} />Cómo llegar</a></div></section></div>
}
/** Mientras llega, o por qué no llega. */
const Espera = ({ t, volver }: { t: string | null; volver: () => void }) => <div className="vi-salida"><header className="vi-s-b"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /></header><main className="vi-s-c" style={{ paddingTop: 110 }} aria-busy={!t}>{t && <div className="celda"><b className="subtitulo">{t}</b></div>}</main></div>
