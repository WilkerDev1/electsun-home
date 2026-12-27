/** La oficina recién estrenada: lo que hay que hacer primero, en cada pantalla que aún no tiene nada que enseñar. */
import { usar } from '../contexto'
import { HAY_CUENTAS } from '../datos/cuentas.ts'
import { TECNICOS } from '../datos/negocio.ts'
import { Icono, type NombreIcono } from '../iconos'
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
/** En la agenda, sin nadie a quien ponerle visitas. */
export function SinTecnicos() {
  const { ir } = usar()
  return <Vacia n="personas" t="Todavía no hay técnicos" corta>{HAY_CUENTAS && <button type="button" className="bt en-sol" onClick={() => { ir({ id: 'tecnicos' }); abreCuenta(null, 'tecnico') }}><Icono n="mas" t={18} />Nuevo técnico</button>}</Vacia>
}
