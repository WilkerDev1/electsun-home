/** Lo que el inversor contesta por el técnico durante una visita. Traída de `apps/app/test/tecnico.test.ts`. */
import { describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { campos, PLANTILLA } from '@electsun/contratos/visita'
import { deNuevaLectura } from '../src/fuentes/real/lectura.ts'

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const cadena = (n: number, mppt: number, nombre: string): Api.StringPV => ({ id: uuid(n), mppt, nombre, panelId: uuid(1), enSerie: 9, azimut: 180, inclinacion: 12 })

describe('volver a leer el inversor durante la visita', () => {
  const s = { tipo: 'hibrido' as const, strings: [cadena(21, 1, 'String 1'), cadena(22, 2, 'String 2')] }, uno = s.strings[0]!.id
  const huecos = campos(PLANTILLA, { tipo: s.tipo, string: s.strings.map((q) => ({ id: q.id, nombre: q.nombre })), bateria: [{ id: uuid(9), nombre: 'Batería' }] })
  const lectura = (valores: Api.Lectura['valores']): Api.Lectura => ({ ts: new Date().toISOString(), origen: 'emulado', valores, fallidas: [], antigua: false })
  const deNoche = lectura({ 'pv.potencia': 0, 'pv.1.corriente': 0, 'bateria.soc': 40 })
  const deDia = lectura({ 'pv.potencia': 3000, 'pv.1.corriente': 8, 'bateria.soc': 90 })
  const cambia = (r: Record<string, Api.Respuesta>, nueva = deDia, baterias = 1) => deNuevaLectura(huecos, r, [deNoche], nueva, { strings: s.strings, baterias })
  const corriente = `string_corriente#${uno}`, carga = `soc#${uuid(9)}`

  it('escribe lo que faltaba y lo que se dijo que no se pudo medir', () => {
    expect(cambia({})).toMatchObject({ [corriente]: 8, [carga]: 90 })
    expect(cambia({ [corriente]: { noMedido: 'Era de noche' } })).toMatchObject({ [corriente]: 8 })
  })
  it('actualiza lo que puso la lectura anterior y no pisa lo medido a mano', () => {
    expect(cambia({ [carga]: 40 })).toMatchObject({ [carga]: 90 })
    const a = cambia({ [carga]: 55, [corriente]: 7.4 })
    expect(a).not.toHaveProperty([carga]); expect(a).not.toHaveProperty([corriente])
  })
  it('de noche no escribe ceros en los strings, ni con varias baterías dice cuál es cuál', () => {
    expect(cambia({}, deNoche)).not.toHaveProperty([corriente])
    expect(cambia({}, deDia, 2)).not.toHaveProperty([carga])
  })
})
