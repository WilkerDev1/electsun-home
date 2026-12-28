/** «Dar acceso»: el correo del cliente y su enlace para poner la clave, con copiar y WhatsApp. */
import { useState } from 'react'
import { usarQuieto } from '../../contexto'
import { accesoDe, daAcceso, mensajeDe, type Acceso } from '../../datos/acceso.ts'
import { telefonoDe } from '../../datos/app.ts'
import type { Item } from '../../datos/flota.ts'
import { Icono } from '../../iconos'
import { porWhatsApp } from '../../telefono.ts'
import { Capa } from '../../ui/Navegacion'
import { HojaEnlace } from '../HojaEnlace'

export function DarAcceso({ x }: { x: Item }) {
  const { ancha } = usarQuieto(), a = accesoDe(x), [abre, abrir] = useState(false), cerrar = () => abrir(false); if (!a) return null
  return <><button type="button" className="ac-f" disabled={!a.puede} onClick={() => abrir(true)}><Icono n={a.entra ? 'hecho' : 'personas'} t={20} /><span className="crece"><b>{a.entra ? 'Entra a la app' : 'Dar acceso a la app'}</b><small className="tinta2">{a.correo ?? 'Sin correo anotado'}</small></span>{a.puede && <Icono n="derecha" t={18} />}</button>
    <Capa abierta={abre} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre="Dar acceso a la app" clase="cl-capa">{abre && <Hoja x={x} a={a} cerrar={cerrar} />}</Capa></>
}
const Hoja = ({ x, a, cerrar }: { x: Item; a: Acceso; cerrar: () => void }) => <HojaEnlace titulo={a.entra ? 'Clave nueva' : 'Dar acceso a la app'} luego=". Se usa una vez" nombre={x.cliente} correo={a.correo} pideCorreo={`Correo de ${x.cliente || 'quien vive ahí'}`}
  nota={a.entra ? 'Ya puso su clave. Con un enlace nuevo la cambia; hasta entonces vale la de ahora.' : 'Con el enlace pone su clave. Se usa una sola vez, y al crear otro el anterior deja de valer.'}
  crear={(correo) => daAcceso(x, correo)} whatsapp={(q) => porWhatsApp(telefonoDe(x), mensajeDe(q))} cerrar={cerrar} />
