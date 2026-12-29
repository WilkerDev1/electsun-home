/** Qué pantalla pinta cada dirección en cada papel. El menú solo ofrece lo que está aquí (`pruebas/menus.test.ts`). */
import type { ReactNode } from 'react'
import type { Papel } from '../contexto'
import { paginaApagada } from '../datos/funciones.ts'
import { RUTAS } from '../ui/Navegacion'
import { AlertaSuelta } from './alerta/Hoja'
import { Momento } from './alerta/Momento'
import { Agenda } from './admin/Agenda'
import { Cliente } from './admin/Cliente'
import { Clientes } from './admin/Clientes'
import { Ajustes as AjustesOficina } from './admin/Cuentas'
import { Cobros, Contratos, Cotizaciones, Rendimiento, Solicitudes, Tecnicos } from './admin/Pantallas'
import { SistemasMovil } from './AdminMovil'
import { Alta } from './alta/Alta'
import { Taller } from './alta/Taller'
import { Ajustes } from './campo/Ajustes'
import { Alertas } from './campo/Alertas'
import { AyudaCliente, AyudaTecnico } from './campo/Ayuda'
import { Catalogo } from './campo/Catalogo'
import { Links } from './campo/Links'
import { PorVencer } from './campo/PorVencer'
import { MisVisitas } from './campo/MisVisitas'
import { MisAvisos } from './avisos/Avisos'
import { Problemas } from './problemas/Problemas'
import { Calle } from './cliente/Calle'
import { Clima } from './cliente/Clima'
import { Dinero } from './cliente/Dinero'
import { Energia } from './cliente/Energia'
import { Equipos } from './cliente/Paginas'
import { CotizacionesC, DocumentosC, FacturasC, GarantiasC, Visitas } from './cliente/Papeles'
import { SistemasEscritorio } from './TecnicoEscritorio'
import { Dias } from './visita/Dias'
import { Visita } from './visita/Visita'

type Pantalla = () => ReactNode
const Sistemas: { ancha: Pantalla; movil: Pantalla } = { ancha: SistemasEscritorio, movil: SistemasMovil }
/** Lo mismo para la oficina y para el técnico, cada uno con lo que ve. */
const TODOS: Record<string, Pantalla> = { momento: Momento, alerta: AlertaSuelta, misavisos: MisAvisos }, CAMPO: Record<string, Pantalla> = { ...TODOS, taller: Taller, alertas: Alertas, garantias: PorVencer, equipos: Catalogo }
const DE: Record<Papel, Record<string, Pantalla>> = {
  cliente: { ...TODOS, energia: Energia, calle: Calle, clima: Clima, equipos: Equipos, dinero: Dinero, visitas: Visitas, cotizaciones: CotizacionesC, facturas: FacturasC, garantias: GarantiasC, documentos: DocumentosC, ayuda: AyudaCliente, ajustes: Ajustes },
  tecnico: { ...CAMPO, agenda: Dias, visita: Visita, links: Links, visitas: MisVisitas, ayuda: AyudaTecnico, ajustes: Ajustes },
  admin: { ...CAMPO, agenda: Agenda, clientes: Clientes, cliente: Cliente, alta: Alta, tecnicos: Tecnicos, solicitudes: Solicitudes, cotizaciones: Cotizaciones, cobros: Cobros, contratos: Contratos, rendimiento: Rendimiento, ajustes: AjustesOficina, problemas: Problemas },
}
/** Sin definir: el inicio de ese papel. */
export const pantallaDe = (papel: Papel, id: string, ancha: boolean): Pantalla | undefined => (!RUTAS[papel].includes(id) || paginaApagada(id) ? undefined : id === 'sistemas' ? (ancha ? Sistemas.ancha : Sistemas.movil) : DE[papel][id])
