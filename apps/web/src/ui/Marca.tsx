import emblema from '../../marca/emblema-color.svg'
import emblemaB from '../../marca/emblema-blanco.svg'
import logo from '../../marca/logo-color.svg'
import logoB from '../../marca/logo-blanco.svg'
import { usar } from '../contexto'
export const Logo = ({ alto = 34 }: { alto?: number }) => <img src={usar().tema === 'noche' ? logoB : logo} alt="Electsun" height={alto} style={{ display: 'block' }} />
export const Emblema = ({ alto = 34 }: { alto?: number }) => <img src={usar().tema === 'noche' ? emblemaB : emblema} alt="Electsun" height={alto} style={{ display: 'block' }} />
