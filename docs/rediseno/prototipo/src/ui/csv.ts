import { avisoDe } from '../datos/ficha.ts'
import type { usar } from '../contexto'
import { FLOTA, NOMBRE_ESTADO, vivoDe } from '../datos/flota.ts'
import { horaDe, reloj } from '../datos/modelo.ts'
/** Baja un CSV con punto decimal y celdas vacías donde no hay lectura. */
export function bajarCsv(papel: 'cliente' | 'tecnico', c: ReturnType<typeof usar>, ids?: string[]) {
  const n = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? '' : x.toFixed(d)), tope = Math.round((c.estado === 'sindatos' ? c.ahora - 0.95 : c.ahora) * 6)
  const filas = papel === 'cliente' ? [['hora', 'sol_kw', 'casa_kw', 'bateria_kw', 'calle_kw', 'bateria_pct'], ...Array.from({ length: tope + 1 }, (_, i) => [reloj(horaDe(i)), n(c.dia.pv[i]), n(c.dia.casa[i]), n(c.dia.bateria[i]), n(c.dia.calle[i]), n(c.dia.soc[i], 1)])]
    : [['sistema', 'cliente', 'provincia', 'estado', 'aviso_desde', 'aviso_lleva', 'kwp', 'kw_ahora', 'kwh_hoy', 'bateria_pct', 'rendimiento_pct', 'salud'], ...FLOTA.filter((x) => !ids?.length || ids.includes(x.id)).map((x) => { const v = vivoDe(x, c.ahora); return [x.nombre, x.cliente, x.provincia, NOMBRE_ESTADO[x.estado], avisoDe(x, c.ahora)?.cuando ?? '', avisoDe(x, c.ahora)?.lapso.replace('lleva ', '') ?? '', n(x.kwp, 1), n(v.pv), n(v.hoy, 1), n(v.soc, 0), n(v.rinde === null ? null : v.rinde * 100, 0), String(x.salud ?? '')] })]
  bajarFilas(papel === 'cliente' ? 'lecturas-hoy.csv' : 'sistemas.csv', filas as string[][]); c.avisar(`${filas.length - 1} filas descargadas`)
}
/** Con la marca de UTF-8 para que las hojas de cálculo lean bien los acentos. */
export function bajarFilas(nombre: string, filas: string[][]) {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + filas.map((f) => f.map((x) => (/[",\n]/.test(x) ? `"${x.replaceAll('"', '""')}"` : x)).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a')
  a.href = url; a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
}
