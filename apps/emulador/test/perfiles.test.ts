import { cargarPerfiles, equiposPosibles } from '@electsun/perfiles'
import type { Perfil } from '@electsun/contratos'
import { describe, expect, it } from 'vitest'
import { codificar, Imagen, repartir } from '../src/imagen.ts'
import type { Falla, Planta } from '../src/planta.ts'
import { valores } from '../src/valores.ts'
import { config, leerRegistro, plantaEn } from './util.ts'

const PERFILES = cargarPerfiles()
/** Una planta que pueda llevar ese perfil. */
const base = (p: Perfil) => p.tipoSistema === 'inyeccion' ? 'casa-inyeccion' : p.id === 'luxpower-lxp' ? 'casa-hibrida' : 'casa-deye'
const planta = (p: Perfil, hora = 12, fallas: Falla[] = []) =>
  plantaEn(base(p), '2026-03-15', hora, { fallas, registros: config(base(p)).perfil.includes(p.id) && p.id !== 'solis-s6-gr1p' ? config(base(p)).registros : p.id === 'luxpower-sna' ? { 'identidad.firmware.letras': 'CCAA' } : {}, serie: 'DEMO000042' })

function leerTodo(p: Perfil, img: Imagen): Map<string, number | string | null> {
  const m = new Map<string, number | string | null>()
  for (const r of p.registros) { const w = img.leer(r.funcion, r.direccion, r.palabras); if (!w) throw new Error(`${r.clave} no existe`); m.set(r.clave, leerRegistro(r, w)) }
  for (const d of p.derivados) {
    const partes = d.terminos.map((t) => m.get(t.clave))
    m.set(d.clave, partes.some((x) => typeof x !== 'number') ? null : d.terminos.reduce((s, t, i) => s + Number(partes[i]) * t.factor, 0))
  }
  return m
}
const COMPARAR = ['pv.potencia', 'bateria.potencia', 'bateria.soc', 'bateria.soh', 'bateria.tension', 'bateria.corriente', 'bateria.temperatura', 'bateria.celda.max', 'bateria.celda.min', 'red.potencia', 'red.frecuencia',
  'red.1.tension', 'red.2.tension', 'carga.potencia', 'inversor.temperatura', 'inversor.disipador.temperatura', 'generador.potencia',
  ...['pv', 'carga', 'importada', 'exportada', 'cargaBateria', 'descargaBateria'].flatMap((x) => [`energia.hoy.${x}`, `energia.total.${x}`]), ...[1, 2, 3].flatMap((k) => [`pv.${k}.tension`, `pv.${k}.corriente`, `pv.${k}.potencia`])]

describe.each(PERFILES.map((p) => [p.id, p] as const))('perfil %s', (_, p) => {
  it.each([12, 20.5])('a las %d lo leído es lo que mide la planta', (hora) => {
    const pl = planta(p, hora)
    const v = valores(pl)
    const leido = leerTodo(p, new Imagen(p, pl))
    let n = 0
    for (const clave of COMPARAR) {
      const real = v.get(clave)
      if (!leido.has(clave) || typeof real !== 'number') continue
      const partes = p.derivados.find((d) => d.clave === clave)?.terminos.map((t) => p.registros.find((r) => r.clave === t.clave)!) ?? [p.registros.find((r) => r.clave === clave)!]
      const resolucion = partes.reduce((s, r) => s + Math.abs(r.escala), 0)
      const x = leido.get(clave)
      if (x === null) { expect(partes.some((r) => r.ausente.length), clave).toBe(true); continue }
      expect(Math.abs(Number(x) - real), `${clave}: ${x} frente a ${real}`).toBeLessThanOrEqual(resolucion * 0.5001 + 1e-6)
      n++
    }
    expect(n).toBeGreaterThan(12)
    expect(leido.get('red.tension')).toBeGreaterThan(110)
  })

  it('se reconoce a sí mismo mejor que a los demás perfiles', () => {
    const img = new Imagen(p, planta(p))
    const puntos = (q: Perfil) => q.identificacion.pruebas.reduce((s, t) => {
      const w = p.comunicacion.funciones.includes(t.funcion) && t.cantidad <= p.comunicacion.maxRegistros ? img.leer(t.funcion, t.direccion, t.cantidad) : null
      const { regla } = t
      const texto = () => { const b = Buffer.from(w!.flatMap((x) => regla.tipo === 'ascii' && regla.intercambiado ? [x & 255, x >> 8] : [x >> 8, x & 255])); return b.toString('latin1').replace(/\0+$/, '') }
      const ok = regla.tipo === 'excepcion' ? !w : !w ? false : regla.tipo === 'responde' ? true : regla.tipo === 'igual' ? regla.valores.includes(w[0]!) : regla.tipo === 'rango' ? w[0]! >= regla.min && w[0]! <= regla.max : new RegExp(regla.patron).test(texto())
      return ok ? s + t.puntos : s
    }, 0)
    const propio = puntos(p)
    expect(propio).toBeGreaterThanOrEqual(p.identificacion.umbral)
    // Los de una familia comparten las pruebas: cuál de ellos es lo dice luego su nombre, y esta planta lleva otro.
    for (const q of PERFILES) if ((q.hereda ?? q.id) !== (p.hereda ?? p.id)) expect(puntos(q), q.id).toBeLessThan(Math.max(propio, q.identificacion.umbral))
  })

  it('el estado leído es el de la planta o su equivalente en ese equipo', () => {
    const r = p.registros.find((x) => x.clave === 'inversor.estado')
    if (!r) return
    const estado = (pl: Planta) => r.enums![String(leerRegistro(r, new Imagen(p, pl).leer(r.funcion, r.direccion, r.palabras)!))]
    expect(['en_red', 'autoconsumo', 'cargando']).toContain(estado(planta(p, 12)))
    expect(estado(planta(p, 12, ['aislamiento']))).toBe('falla')
  })

  it('cada falla enciende el aviso que el perfil tenga, y sin fallas no hay ninguno', () => {
    const avisos = p.registros.filter((r) => /^(alarma|falla)\./.test(r.clave))
    const textos = (pl: Planta) => { const img = new Imagen(p, pl); return avisos.flatMap((r) => {
      const n = Number(leerRegistro(r, img.leer(r.funcion, r.direccion, r.palabras)!))
      return r.bits ? Object.entries(r.bits).filter(([b]) => n & (1 << Number(b))).map(([, d]) => d.texto) : n && r.enums?.[n] && !/sin falla/i.test(r.enums[n]) ? [r.enums[n]] : [] }) }
    expect(textos(planta(p))).toEqual([])
    const espera: Partial<Record<Falla, RegExp>> = { aislamiento: /aislamiento/i, sobretemperatura: /temperatura|caliente/i, bms_sin_comunicacion: /comunicación con/i, string_caido: /string/i }
    for (const [falla, patron] of Object.entries(espera)) {
      const pl = planta(p, 12, [falla as Falla])
      const mudas = new Imagen(p, pl).mudas()
      if (p.tipoSistema === 'inyeccion' && falla === 'bms_sin_comunicacion') continue
      if (mudas.includes(falla as Falla)) expect(textos(pl)).toEqual([])
      else expect(textos(pl).join(' | '), falla).toMatch(patron)
    }
    const pl = planta(p)
    pl.control.redCortada = true
    pl.paso(1)
    if (!new Imagen(p, pl).mudas().includes('red_ausente')) expect(textos(pl).join()).toMatch(/red/i)
  })

  it('dentro de sus bloques contesta y fuera del mapa no existe nada', () => {
    const img = new Imagen(p, planta(p))
    for (const b of p.bloques) expect(img.leer(b.funcion, b.direccion, b.cantidad), JSON.stringify(b)).toHaveLength(b.cantidad)
    expect(img.leer(p.comunicacion.funciones[0]!, 60000, 1)).toBeNull()
  })
})

describe('codificación', () => {
  const r = { clave: 'x', funcion: 3 as const, direccion: 0, palabras: 2, byte: null, escala: 0.1, desplazamiento: 0, unidad: null, descripcion: '', ritmo: 'rapida' as const, ausente: [], fuentes: ['x'], confianza: 'una' as const }
  it('ordena las palabras de 32 bits y respeta el signo', () => {
    expect(codificar({ ...r, tipo: 'u32le' }, 7000)).toEqual([0x1170, 0x0001])
    expect(codificar({ ...r, tipo: 'u32be' }, 7000)).toEqual([0x0001, 0x1170])
    expect(codificar({ ...r, tipo: 's32be' }, -0.1)).toEqual([0xffff, 0xffff])
    expect(codificar({ ...r, tipo: 's16', palabras: 1, escala: 1 }, -2)).toEqual([0xfffe])
    expect(codificar({ ...r, tipo: 'u16', palabras: 1, escala: 1 }, 99999)).toEqual([0xffff])
    expect(codificar({ ...r, tipo: 'ascii', byte: 'intercambiado' }, 'ABCD')).toEqual([0x4241, 0x4443])
  })
  it('reparte por signo, por líneas y por palabra alta y baja', () => {
    const t = (clave: string, factor: number, paso = 1) => ({ clave, factor, paso })
    expect([...repartir([t('sale', 1), t('entra', -1)], -300)]).toEqual([['sale', 0], ['entra', 300]])
    expect([...repartir([t('l1', -1), t('l2', -1)], 100)]).toEqual([['l1', -50], ['l2', -50]])
    const m = repartir([t('baja', 1, 0.1), t('alta', 1, 6553.6)], 7000)
    expect(m.get('alta')).toBeCloseTo(6553.6)
    expect(m.get('baja')).toBeCloseTo(446.4)
  })
})

/** Lo que dice el equipo, con el sentido que le da su perfil. */
function dicho(p: Perfil, pl: Planta) {
  const img = new Imagen(p, pl)
  const crudo = (r: Perfil['registros'][number]) => Number(leerRegistro(r, img.leer(r.funcion, r.direccion, r.palabras)!))
  const texto = (clave: string) => { const r = p.registros.find((x) => x.clave === clave); return r && r.enums![String(crudo(r))] }
  const avisos = p.registros.filter((r) => /^(alarma|falla)\./.test(r.clave)).flatMap((r) => {
    const n = crudo(r)
    return r.bits ? Object.entries(r.bits).filter(([b]) => n & (1 << Number(b))).map(([, d]) => d) : r.porCodigo?.[n] ? [{ texto: r.enums![n]!, ...r.porCodigo[n] }] : []
  })
  return { estado: texto('inversor.estado'), detalle: texto('crudo.inversor.estadoDetalle'), avisos }
}

describe.each(PERFILES.map((p) => [p.id, p] as const))('apagón en %s', (id, p) => {
  const cortar = (hora: number) => { const pl = planta(p, hora); pl.control.redCortada = true; pl.paso(1); pl.paso(1); return pl }

  it('avisa de la calle, no de una avería, y el estado no es falla', () => {
    for (const hora of [12, 20.5]) {
      const pl = cortar(hora)
      if (!pl.foto.encendido) continue
      const x = dicho(p, pl)
      // El WeCo XT no tiene aviso de «sin red»: se queja de la tensión baja. El «normal» del Deye no distingue el respaldo (lo resuelve el lector).
      expect(x.avisos.map((a) => [a.clase, a.asunto])).toEqual([['red', id === 'weco-xt' ? 'voltaje_calle' : 'apagon']])
      expect(x.estado).toMatch(p.tipoSistema === 'inyeccion' ? /^(espera|comprobando)$/ : id === 'deye' ? /^en_red$/ : /^(respaldo|aislado)$/)
    }
  })
  it('sin apagón no hay aviso de la calle', () => expect(dicho(p, planta(p, 12)).avisos).toEqual([]))
  it('de noche no dice que los paneles están entregando', () => {
    if (id === 'weco-xt' || id.startsWith('luxpower')) expect(dicho(p, cortar(20.5)).detalle).toMatch(/batería/i)
  })
})

// I13: con lo que el equipo dice de sí mismo, el perfil señala el inversor instalado en el catálogo.
describe.each(['casa-hibrida', 'casa-inyeccion', 'casa-deye'])('catálogo en %s', (nombre) => {
  it('el instalado está entre los posibles', () => {
    const c = config(nombre)
    const p = PERFILES.find((x) => x.id === c.perfil[0])!
    const img = new Imagen(p, plantaEn(nombre, '2026-03-15', 12, { registros: c.registros }))
    const leido = Object.fromEntries(p.registros.filter((r) => r.clave === 'identidad.tipoEquipo' || r.clave === 'identidad.potenciaNominal').map((r) => {
      const x = leerRegistro(r, img.leer(r.funcion, r.direccion, r.palabras)!)!
      return [r.clave, r.enums?.[String(x)] ?? x]
    }))
    const posibles = equiposPosibles(p, leido)
    expect(posibles).toContain(c.inversor.catalogoId)
    // Huawei y Deye dicen lo bastante para saber cuál es sin preguntar.
    if (nombre !== 'casa-hibrida') expect(posibles).toEqual([c.inversor.catalogoId])
  })
})
