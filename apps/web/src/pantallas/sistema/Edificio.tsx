/** El edificio que representa a un sistema ya creado se cambia aquí. */
import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { usarQuieto } from '../../contexto'
import { cambiarEdificio, deLaCasa } from '../../datos/ficha-acciones.ts'
import type { Item } from '../../datos/flota.ts'
import { Icono } from '../../iconos'
import { Capa } from '../../ui/Navegacion'
import { Parecidos } from '../alta/comun'

const NOMBRE: Record<Item['escena'], string> = { casa: 'Casa', villa: 'Villa', edificio: 'Edificio', comercio: 'Comercio', fabrica: 'Fábrica', finca: 'Finca' }

export function EdificioDelSistema({ x }: { x: Item }) {
  const { ancha } = usarQuieto(), [abre, abrir] = useState(false), cerrar = () => abrir(false); if (!deLaCasa()) return null
  return <><button type="button" className="ac-f" onClick={() => abrir(true)}><Icono n="casa" t={20} /><span className="crece"><b>{NOMBRE[x.escena]}</b><small className="tinta2">Edificio en el dibujo</small></span><Icono n="derecha" t={18} /></button>
    {createPortal(<Capa abierta={abre} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre="Cambiar el edificio" clase="cl-capa" entera>{abre && <Hoja x={x} cerrar={cerrar} />}</Capa>, document.body)}</>
}

function Hoja({ x, cerrar }: { x: Item; cerrar: () => void }) {
  const { avisar } = usarQuieto(), [v, poner] = useState(x.escena), [va, ir] = useState(false), [mal, fallar] = useState<string | null>(null)
  const manda = async (e: FormEvent) => { e.preventDefault(); if (va) return; if (v === x.escena) return cerrar(); ir(true); fallar(null); const r = await cambiarEdificio(x.id, v); ir(false); if (r) return fallar(r); cerrar(); avisar('Edificio cambiado') }
  return <form className="cl-h vi-hoja" onSubmit={(e) => void manda(e)}><h2 className="titular">Edificio</h2><Parecidos v={v} poner={poner} tipo={x.tipo} />
    {mal && <p className="etiqueta mal-t" role="alert">{mal}</p>}
    <div className="vi-hb"><button type="button" className="bt tono" onClick={cerrar}>Cancelar</button><button type="submit" className="bt en-sol crece" disabled={va || v === x.escena}>{va ? 'Guardando' : 'Guardar'}</button></div></form>
}
