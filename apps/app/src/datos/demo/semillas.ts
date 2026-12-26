import type { Api } from '@electsun/contratos'
import type { Planta } from './planta'

/** Clientes y equipos ficticios. */
export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const LUGAR = { zonaHoraria: 'America/Santo_Domingo', latitud: 18.48, longitud: -69.93 }

const garantia = (concepto: string, vence: string, estado: Api.EquipoInstalado['garantias'][number]['estado'] = 'vigente', condiciones: string | null = null) => ({ concepto, vence, condiciones, estado })
const equipo = (n: number, tipo: Api.EquipoInstalado['tipo'], marca: string, modelo: string, cantidad: number, ficha: [string, string][], garantias: ReturnType<typeof garantia>[]): Api.EquipoInstalado => ({
  id: uuid(n), catalogoId: null, tipo, marca, modelo, cantidad, serie: 'DEMO••••12', instalado: '2025-03-14', garantias, ficha: ficha.map(([etiqueta, valor]) => ({ etiqueta, valor })), notas: null,
})

export interface Semilla { planta: Planta; sistema: Omit<Api.Sistema, 'salud' | 'alertasActivas' | 'frase' | 'monitoreo'> }
const base = { ...LUGAR, tarifaKwh: 11.5, instalado: '2025-03-14', strings: [], cliente: null }

export const SEMILLAS: Semilla[] = [
  {
    planta: { tipo: 'hibrido', kwp: 7.1, inversorKw: 8, bateriaKwh: 14.3, base: 420, aires: 1500, semilla: 11 },
    sistema: {
      ...base, id: uuid(101), nombre: 'Casa Arroyo Hondo', tipo: 'hibrido', escena: 'casa', sector: 'Arroyo Hondo', potenciaKwp: 7.1, almacenamientoKwh: 14.3, potenciaInversorKw: 8,
      contrato: { nombre: 'Plan Cuidado', vence: '2027-03-14', cubreMantenimiento: true },
      equipos: [
        equipo(1011, 'panel', 'Canadian Solar', 'CS6W-590', 12, [['Potencia', '590 W cada uno'], ['En total', '7.1 kWp']], [garantia('Producto', '2037-03-14'), garantia('Rendimiento', '2055-03-14')]),
        equipo(1012, 'inversor', 'Luxpower', 'LXP-LB-US 8K', 1, [['Potencia', '8 kW'], ['Tipo', 'Híbrido']], [garantia('Fabricante', '2035-03-14')]),
        equipo(1013, 'bateria', 'Hinaess', '14.3 kWh', 1, [['Capacidad', '14.3 kWh'], ['Química', 'Litio LFP']], [garantia('Fabricante', '2027-02-10', 'por_vencer', 'Mantener conectada a internet')]),
        equipo(1014, 'monitoreo', 'Electsun', 'Link', 1, [['Conexión', 'Wi-Fi']], []),
      ],
    },
  },
  {
    planta: { tipo: 'inyeccion', kwp: 6, inversorKw: 5, bateriaKwh: 0, base: 380, aires: 1100, semilla: 29 },
    sistema: {
      ...base, id: uuid(102), nombre: 'Villa Juan Dolio', tipo: 'inyeccion', escena: 'villa', sector: 'Juan Dolio', potenciaKwp: 6, almacenamientoKwh: null, potenciaInversorKw: 5, contrato: null,
      equipos: [
        equipo(1021, 'panel', 'JA Solar', 'JAM72S30-545', 11, [['Potencia', '545 W cada uno'], ['En total', '6 kWp']], [garantia('Producto', '2037-05-02')]),
        equipo(1022, 'inversor', 'Huawei', 'SUN2000-5KTL-L1', 1, [['Potencia', '5 kW'], ['Tipo', 'Inyección']], [garantia('Fabricante', '2035-05-02')]),
      ],
    },
  },
  {
    planta: { tipo: 'aislado', kwp: 9.4, inversorKw: 8, bateriaKwh: 28.6, base: 460, aires: 900, semilla: 47 },
    sistema: {
      ...base, id: uuid(103), nombre: 'Finca Jarabacoa', tipo: 'aislado', escena: 'finca', sector: 'Jarabacoa', potenciaKwp: 9.4, almacenamientoKwh: 28.6, potenciaInversorKw: 8, latitud: 19.12, longitud: -70.64,
      contrato: { nombre: 'Plan Cuidado', vence: '2027-08-01', cubreMantenimiento: true },
      equipos: [
        equipo(1031, 'panel', 'Canadian Solar', 'CS6W-590', 16, [['Potencia', '590 W cada uno'], ['En total', '9.4 kWp']], [garantia('Producto', '2038-08-01')]),
        equipo(1032, 'inversor', 'Deye', 'SUN-8K-SG05LP1', 1, [['Potencia', '8 kW'], ['Tipo', 'Aislado']], [garantia('Fabricante', '2036-08-01')]),
        equipo(1033, 'bateria', 'Hinaess', '14.3 kWh', 2, [['Capacidad', '28.6 kWh'], ['Química', 'Litio LFP']], [garantia('Fabricante', '2036-08-01')]),
      ],
    },
  },
]
