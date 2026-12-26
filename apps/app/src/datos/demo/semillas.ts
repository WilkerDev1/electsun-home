import type { Api } from '@electsun/contratos'
import type { Planta } from './planta'

/** Clientes y equipos ficticios. */
export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const LUGAR = { zonaHoraria: 'America/Santo_Domingo', latitud: 18.48, longitud: -69.93 }

const garantia = (concepto: string, vence: string, estado: Api.EquipoInstalado['garantias'][number]['estado'] = 'vigente', condiciones: string | null = null) => ({ concepto, vence, condiciones, estado })
const equipo = (n: number, tipo: Api.EquipoInstalado['tipo'], marca: string, modelo: string, cantidad: number, ficha: [string, string][], garantias: ReturnType<typeof garantia>[], catalogoId: string | null = null): Api.EquipoInstalado => ({
  id: uuid(n), catalogoId, tipo, marca, modelo, cantidad, serie: 'DEMO••••12', instalado: '2025-03-14', garantias, ficha: ficha.map(([etiqueta, valor]) => ({ etiqueta, valor })), notas: null,
})
const cadena = (n: number, panel: number, mppt: number, nombre: string, enSerie: number, azimut = 180): Api.StringPV => ({ id: uuid(n), mppt, nombre, panelId: uuid(panel), enSerie, azimut, inclinacion: 12 })

export interface Semilla {
  planta: Planta
  sistema: Omit<Api.Sistema, 'salud' | 'alertasActivas' | 'situacion' | 'averiado' | 'monitoreo' | 'contacto'>
  /** Quién es, para el lado del técnico. El cliente de la demostración solo ve los suyos. */
  cliente: string
  suyo: boolean
  salud: number
  /** La que se escribió al darlo de alta; los de ejemplo llevan una de su sector. */
  direccion?: string | null
}
/** A quién llamar y adónde ir: teléfono y calle inventados. */
export const contactoDe = (s: Semilla): NonNullable<Api.Sistema['contacto']> => ({ nombre: s.cliente, telefono: '809-555-0100', direccion: s.direccion === undefined ? `Calle de ejemplo, ${s.sistema.sector}` : s.direccion, latitud: s.sistema.latitud, longitud: s.sistema.longitud })
const base = { ...LUGAR, tarifaKwh: 11.5, instalado: '2025-03-14', cliente: null }
const panelDe = (n: number, cuantos: number) => equipo(n, 'panel', 'Canadian Solar', 'CS6.1-72TB-590', cuantos, [['Potencia', '590 W cada uno'], ['En total', `${((cuantos * 590) / 1000).toFixed(1)} kWp`]], [garantia('Producto', '2037-03-14'), garantia('Rendimiento', '2055-03-14')], 'eq-mod-cs-590')
const bateriaDe = (n: number, cuantas: number, vence = '2036-08-01', estado?: 'por_vencer') => equipo(n, 'bateria', 'HinaESS', 'PowerGem Max', cuantas, [['Capacidad', `${(cuantas * 16.08).toFixed(1)} kWh`], ['Química', 'Litio LFP']], [garantia('Fabricante', vence, estado, estado ? 'Mantener conectada a internet' : null)], 'eq-bat-hinaess-16k')

/** Los paneles repartidos parejos, un string por MPPT: la suma de los strings es la de los paneles. */
const repartidos = (k: number, paneles: number, n: number) => Array.from({ length: n }, (_, i) => cadena(1000 + k * 10 + 4 + i, 1000 + k * 10 + 1, i + 1, `String ${i + 1}`, Math.floor(paneles / n) + (i < paneles % n ? 1 : 0)))
const otra = (k: number, cliente: string, nombre: string, sector: string, tipo: Api.TipoSistema, escena: Api.Escena, kwp: number, baterias: number, salud: number, extra: { strings?: number; generador?: boolean } = {}): Semilla => ({
  planta: { tipo, kwp, inversorKw: Math.max(5, Math.round(kwp)), bateriaKwh: baterias * 16.08, base: 300 + kwp * 30, aires: kwp * 160, semilla: 60 + k * 7, generador: extra.generador }, cliente, suyo: false, salud,
  sistema: {
    ...base, id: uuid(100 + k), nombre, tipo, escena, sector, potenciaKwp: kwp, almacenamientoKwh: baterias ? baterias * 16.08 : null, potenciaInversorKw: Math.max(5, Math.round(kwp)), contrato: null,
    equipos: [panelDe(1000 + k * 10 + 1, Math.round(kwp / 0.59)), equipo(1000 + k * 10 + 2, 'inversor', 'Deye', 'SUN-8K-SG05LP1', 1, [['Potencia', '8 kW']], [garantia('Fabricante', '2035-08-01')]), ...(baterias ? [bateriaDe(1000 + k * 10 + 3, baterias)] : [])],
    strings: repartidos(k, Math.round(kwp / 0.59), extra.strings ?? Math.max(2, Math.ceil(kwp / 0.59 / 25))),
  },
})

export const SEMILLAS: Semilla[] = [
  {
    planta: { tipo: 'hibrido', kwp: 7.1, inversorKw: 8, bateriaKwh: 16.08, base: 420, aires: 1500, semilla: 11 }, cliente: 'Marta Ejemplo', suyo: true, salud: 96,
    sistema: {
      ...base, id: uuid(101), nombre: 'Casa Arroyo Hondo', tipo: 'hibrido', escena: 'casa', sector: 'Arroyo Hondo', potenciaKwp: 7.1, almacenamientoKwh: 16.08, potenciaInversorKw: 8,
      contrato: { nombre: 'Plan Cuidado', vence: '2027-03-14', cubreMantenimiento: true },
      equipos: [
        panelDe(1011, 12), equipo(1012, 'inversor', 'LuxpowerTek', 'LXP-LB-US 8K', 1, [['Potencia', '8 kW'], ['Tipo', 'Híbrido']], [garantia('Fabricante', '2035-03-14')]),
        bateriaDe(1013, 1, '2027-02-10', 'por_vencer'), equipo(1014, 'monitoreo', 'Electsun', 'Link', 1, [['Conexión', 'Wi-Fi']], []),
      ],
      strings: [cadena(1016, 1011, 1, 'String 1', 6, 170), cadena(1017, 1011, 2, 'String 2', 6, 170)],
    },
  },
  {
    planta: { tipo: 'inyeccion', kwp: 6, inversorKw: 5, bateriaKwh: 0, base: 380, aires: 1100, semilla: 29 }, cliente: 'Marta Ejemplo', suyo: true, salud: 96,
    sistema: {
      ...base, id: uuid(102), nombre: 'Villa Juan Dolio', tipo: 'inyeccion', escena: 'villa', sector: 'Juan Dolio', potenciaKwp: 6, almacenamientoKwh: null, potenciaInversorKw: 5, contrato: null,
      equipos: [
        equipo(1021, 'panel', 'JA Solar', 'JAM72S30-545', 11, [['Potencia', '545 W cada uno'], ['En total', '6 kWp']], [garantia('Producto', '2037-05-02')]),
        equipo(1022, 'inversor', 'Huawei', 'SUN2000-5KTL-L1', 1, [['Potencia', '5 kW'], ['Tipo', 'Inyección']], [garantia('Fabricante', '2035-05-02')]),
      ],
      strings: [cadena(1026, 1021, 1, 'String 1', 11)],
    },
  },
  {
    planta: { tipo: 'aislado', kwp: 9.4, inversorKw: 8, bateriaKwh: 32.16, base: 460, aires: 900, semilla: 47 }, cliente: 'Marta Ejemplo', suyo: true, salud: 88,
    sistema: {
      ...base, id: uuid(103), nombre: 'Finca Jarabacoa', tipo: 'aislado', escena: 'finca', sector: 'Jarabacoa', potenciaKwp: 9.4, almacenamientoKwh: 32.16, potenciaInversorKw: 8, latitud: 19.12, longitud: -70.64,
      contrato: { nombre: 'Plan Cuidado', vence: '2027-08-01', cubreMantenimiento: true },
      equipos: [panelDe(1031, 16), equipo(1032, 'inversor', 'Deye', 'SUN-8K-SG05LP1', 1, [['Potencia', '8 kW'], ['Tipo', 'Aislado']], [garantia('Fabricante', '2036-08-01')]), bateriaDe(1033, 2)],
      strings: [cadena(1036, 1031, 1, 'String 1', 8), cadena(1037, 1031, 2, 'String 2', 8)],
    },
  },
  // El colmado tiene tres strings, batería y planta eléctrica: la ficha con más cosas a la vez.
  otra(4, 'Colmado Ejemplo', 'Colmado Gazcue', 'Gazcue', 'hibrido', 'comercio', 11.8, 1, 71, { strings: 3, generador: true }),
  otra(5, 'Residencial Ejemplo', 'Torre Naco', 'Naco', 'inyeccion', 'edificio', 35.4, 0, 97),
  otra(6, 'Taller Ejemplo', 'Nave Haina', 'Haina', 'inyeccion', 'fabrica', 59, 0, 83),
  otra(7, 'Pedro Ejemplo', 'Casa Los Prados', 'Los Prados', 'hibrido', 'casa', 8.3, 1, 92),
]
