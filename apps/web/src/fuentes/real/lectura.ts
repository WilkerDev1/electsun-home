/** Lo que el inversor dice de cada pregunta de una visita. Puro: las mismas reglas que el servidor al empezarla. */
import type { Api } from '@electsun/contratos'
import type { Hueco, Respuestas } from '@electsun/contratos/visita'
/** Por debajo de esto, la potencia es ruido del aparato. */
const RUIDO_W = 50

/** La cifra de una métrica en la unidad del campo. */
export function delInversor(c: Api.Campo, l: Api.Lectura | null | undefined): number | null {
  const v = c.metrica ? l?.valores[c.metrica] : null
  return typeof v !== 'number' ? null : c.unidad === 'kW' ? Math.round(v / 10) / 100 : Math.round(v * 100) / 100
}

/**
 * Una medida por string: solo con los paneles produciendo (de noche un cero no dice nada) y, con dos strings en un MPPT, la
 * tensión sí y la corriente no, porque es la de los dos.
 */
export function delString(h: Hueco, strings: readonly Api.StringPV[], lectura: Api.Lectura | null | undefined): number | null {
  const clave = h.campo.metrica, s = strings.find((x) => x.id === h.clave.split('#')[1])
  if (!clave?.includes('*') || !s || !lectura || !(Number(lectura.valores['pv.potencia']) > RUIDO_W) || (clave.endsWith('.corriente') && strings.filter((x) => x.mppt === s.mppt).length > 1)) return null
  const v = lectura.valores[clave.replace('*', String(s.mppt))]
  return typeof v === 'number' ? Math.round(v * 100) / 100 : null
}

/** El sistema, en lo que importa para saber a qué pregunta responde cada cifra. */
export interface DelSistema { strings: readonly Api.StringPV[]; baterias: number }

/** Lo que una lectura contesta a este hueco; nulo si no lo contesta. */
export function deLaLectura(h: Hueco, s: DelSistema, l: Api.Lectura | null | undefined): number | null {
  // Con varias baterías una sola lectura no dice cuál es cuál.
  return delString(h, s.strings, l) ?? (h.campo.tipo === 'medicion_inversor' && !(h.campo.repetirPor === 'bateria' && s.baterias > 1) ? delInversor(h.campo, l) : null)
}

/**
 * Al volver a leer el inversor: se escribe lo que estaba sin medir y lo que seguía como lo dejó una lectura anterior.
 * Lo que alguien midió o corrigió a mano no se pisa.
 */
export function deNuevaLectura(huecos: readonly Hueco[], r: Respuestas, anteriores: readonly (Api.Lectura | null | undefined)[], nueva: Api.Lectura, s: DelSistema): Record<string, number> {
  const cambia: Record<string, number> = {}
  for (const h of huecos) {
    const x = deLaLectura(h, s, nueva), v = r[h.clave]
    if (x === null || v === x) continue
    if (v === undefined || v === null || typeof v === 'object' || anteriores.some((l) => v === deLaLectura(h, s, l))) cambia[h.clave] = x
  }
  return cambia
}
