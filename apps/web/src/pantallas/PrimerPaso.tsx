/** La oficina recién estrenada: lo que hay que hacer primero, en cada pantalla que aún no tiene nada que enseñar. */
import { usar } from '../contexto'
import { HAY_CUENTAS } from '../datos/cuentas.ts'
import { TECNICOS } from '../datos/negocio.ts'
import { Icono, type NombreIcono } from '../iconos'
import { BotonIcono } from '../ui/base'
import { Escritorio } from '../ui/Escritorio'
import { Emblema } from '../ui/Marca'
import { enBuscador } from '../ui/Navegacion'
import { abreCliente } from './admin/ClienteHojas'
import { abreCuenta } from './admin/Cuentas'

function Vacia({ n, t, corta, children }: { n: NombreIcono; t: string; corta?: boolean; children?: React.ReactNode }) {
  return <div className="bloque em"><div className={`celda cu-vacio ${corta ? 'corta' : ''}`}><Icono n={n} t={32} /><b className="subtitulo">{t}</b>{children && <div className="em-b">{children}</div>}</div></div>
}
/** Sin ningún sistema. La oficina ve por dónde empezar; un técnico, solo que no tiene. */
export function PrimerPaso({ corta }: { corta?: boolean }) {
  const { papel, ir } = usar()
  if (papel !== 'admin') return <Vacia n="casa" t="Todavía no tienes sistemas" corta={corta} />
  return <Vacia n="casa" t="Todavía no hay sistemas" corta={corta}>
    {HAY_CUENTAS && TECNICOS.length === 0 && <button type="button" className="bt tono" onClick={() => { ir({ id: 'tecnicos' }); abreCuenta(null, 'tecnico') }}><Icono n="mas" t={18} />Técnico</button>}
    <button type="button" className="bt en-sol" onClick={() => { ir({ id: 'clientes' }); abreCliente(null) }}><Icono n="mas" t={18} />Cliente</button>
    <button type="button" className="bt tono" onClick={() => ir({ id: 'alta' })}><Icono n="mas" t={18} />Sistema</button>
  </Vacia>
}
/** El cliente que entra antes de que le anoten la casa: sin esto veía una casa que no es la suya, llena de rayas. */
export function SinCasa() {
  const { ancha, ponerMenu, ver } = usar(), titulo = enBuscador('cliente').find((d) => d.id === ver.id)?.nombre ?? 'Inicio', cuerpo = <Vacia n="casa" t="Tu sistema aún no está en la app" corta />
  return ancha ? <Escritorio titulo={titulo}>{cuerpo}</Escritorio> : <div className="adm-m"><header className="adm-mb"><Emblema alto={38} /><h1 className="titular">{titulo}</h1><BotonIcono n="menu" nombre="Abrir el menú" onClick={() => ponerMenu(true)} /></header><main className="adm-mc">{cuerpo}</main></div>
}
/** En la agenda, sin nadie a quien ponerle visitas. */
export function SinTecnicos() {
  const { ir } = usar()
  return <Vacia n="personas" t="Todavía no hay técnicos" corta>{HAY_CUENTAS && <button type="button" className="bt en-sol" onClick={() => { ir({ id: 'tecnicos' }); abreCuenta(null, 'tecnico') }}><Icono n="mas" t={18} />Nuevo técnico</button>}</Vacia>
}
