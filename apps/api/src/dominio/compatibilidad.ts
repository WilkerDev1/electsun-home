/** Avisos al armar un sistema. Orientan; nunca bloquean. */
import type { EquipoCatalogo } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'

/** El catálogo no trae el coeficiente de Voc: se supone el típico de módulos de silicio. */
const COEF_VOC = -0.27
const T_FRIA = 10

export function revisar(e: {
  inversores: { equipo: EquipoCatalogo; cantidad: number }[]
  paneles: { equipo: EquipoCatalogo; cantidad: number }[]
  /** `inversor`: el suyo, si se dijo. */
  strings: { nombre: string; mppt: number; panel: EquipoCatalogo; enSerie: number; inversorId?: string | null; inversor?: EquipoCatalogo }[]
}): Api.AvisoCompatibilidad[] {
  const avisos: Api.AvisoCompatibilidad[] = []
  const aviso = (codigo: string, texto: string, gravedad: Api.AvisoCompatibilidad['gravedad'] = 'aviso') => avisos.push({ codigo, texto, gravedad })
  const principal = e.inversores[0]?.equipo
  const kwp = e.paneles.reduce((s, p) => s + (p.equipo.powerW ?? 0) * p.cantidad, 0) / 1000
  const kwAc = e.inversores.reduce((s, i) => s + (i.equipo.powerKW ?? 0) * i.cantidad, 0)
  if (kwp && kwAc) {
    const r = kwp / kwAc
    if (r > 1.5) aviso('dc_ac_alta', `Hay mucho panel para el inversor (relación DC/AC ${r.toFixed(2)}).`)
    if (r < 0.9) aviso('dc_ac_baja', `Hay poco panel para el inversor (relación DC/AC ${r.toFixed(2)}).`, 'info')
  }
  if (!principal) return avisos
  const rango = (i: EquipoCatalogo) => (i.voltageMPPT?.match(/\d+(\.\d+)?/g) ?? []).map(Number)
  const deTodos = e.inversores.reduce((s, i) => s + (i.equipo.mpptCount ?? 0) * i.cantidad, 0)
  for (const s of e.strings) {
    const { voc, vmp } = s.panel, [min, max] = rango(s.inversor ?? principal), mpptTotal = s.inversor ? s.inversor.mpptCount ?? 0 : deTodos
    if (voc && max) {
      const frio = voc * s.enSerie * (1 + (COEF_VOC / 100) * (T_FRIA - 25))
      if (frio > max) aviso('voc_frio', `${s.nombre}: ${Math.round(frio)} V en frío supera los ${max} V del inversor. Confirma la tensión máxima en la ficha.`, 'critica')
    }
    if (vmp && min && max && (vmp * s.enSerie < min || vmp * s.enSerie > max)) {
      aviso('mppt_rango', `${s.nombre}: ${Math.round(vmp * s.enSerie)} V queda fuera del rango de trabajo ${min}–${max} V.`)
    }
    if (mpptTotal && s.mppt > mpptTotal) aviso('mppt_inexistente', `${s.nombre}: el inversor no tiene MPPT ${s.mppt}.`, 'critica')
  }
  // Con varios inversores, la entrada 1 de cada uno es otra: sin saber de cuál es el string, no se cuentan juntos.
  const varios = e.inversores.reduce((s, i) => s + i.cantidad, 0) > 1, cuentan = e.strings.filter((s) => !varios || s.inversorId)
  for (const [, suyos] of Map.groupBy(cuentan, (s) => `${s.inversorId ?? ''}|${s.mppt}`)) {
    const { mppt } = suyos[0]!, n = suyos.length
    if (n > 2) aviso('mppt_strings', `MPPT ${mppt}: ${n} strings en paralelo; lo usual es un máximo de 2.`)
  }
  return avisos
}
