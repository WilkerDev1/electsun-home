import { Icono } from '../iconos'
import { mirando } from './mirar.ts'

/** Un técnico mirando como cliente: donde el cliente ve dinero, o papeles que él no, no llega nada y se dice. */
export const tapado = () => !!mirando?.sinDinero
export const DeElCliente = () => <p className="ver-suyo"><Icono n="ojono" t={18} />Aquí el cliente ve lo suyo</p>
