import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { cuentaDe, fechaVisita, proximaEn, sinVisitaDe } from '../../datos/app.ts'
import { informeDe } from '../../datos/informe.ts'
import { BotonIcono } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { llama } from '../tecnico'
import type { Hoja } from './Campos'
import { Enviada } from './Cierre'
import { usarVisita } from './datos.ts'
import { Problema } from './Hojas'
import { Modo } from './Modo'
import { Salida } from './Salida'

/** La visita, de «Salgo» a «Enviada». Esta es la única pieza que sabe de dónde salen los datos: todo lo de dentro recibe `d` y `hacer`. */
export function Visita() {
  const c = usar(), { ver, ir, avisar, verSistema } = c, id = ver.de ?? '', V = usarVisita(id), [hoja, abre] = useState<Hoja | null>(null)
  const informe = useMemo(() => { if (!V) return null; const { d } = V; return informeDe({ t: d.t, P: d.P, c: d.c, item: d.item, equipos: d.equipos, tipo: d.tipo, fecha: fechaVisita(id), tecnico: { nombre: d.tecnico, ini: cuentaDe('tecnico').ini }, resumen: d.t.resumen ?? d.borrador, piezas: d.piezas, proxima: proximaEn }) }, [V?.d.t, V?.d.borrador]) // eslint-disable-line
  if (!V || !informe) return <Espera t={sinVisitaDe(id)} volver={() => ir({ id: 'inicio' })} />
  const { d, hacer } = V, casa = () => ir({ id: 'inicio' }), llamar = () => llama(d.item, avisar), ficha = () => verSistema(d.item.id)
  if (d.t.fase === 'sitio') return <Modo key={id} d={d} hacer={hacer} informe={informe} pausa={casa} llamar={llamar} ficha={ficha} avisa={avisar} />
  if (d.t.fase === 'enviada') return <Enviada d={d} informe={informe} sale={casa} siguiente={(s) => ir({ id: 'visita', de: s })} />
  return <><Salida d={d} hacer={hacer} abre={abre} volver={casa} ficha={ficha} llamar={llamar} avisa={() => avisar('Mensaje listo en WhatsApp')} /><Capa abierta={hoja?.q === 'problema'} cerrar={() => abre(null)} lado="abajo" nombre="Tengo un problema"><Problema d={d} hacer={hacer} abre={abre} cerrar={() => abre(null)} llamar={llamar} sale={casa} /></Capa></>
}
/** Mientras llega, o por qué no llega. */
const Espera = ({ t, volver }: { t: string | null; volver: () => void }) => <div className="vi-salida"><header className="vi-s-b"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /></header><main className="vi-s-c" style={{ paddingTop: 110 }} aria-busy={!t}>{t && <div className="celda"><b className="subtitulo">{t}</b></div>}</main></div>
