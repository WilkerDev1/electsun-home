import type { Con, Porque, Supuesto, Valor } from './tipos.ts'

export const SUPUESTOS: Record<Supuesto, string> = {
  factor_potencia: 'Que no hay motores que pidan más corriente de la que aprovechan. Con ellos pasa algo más',
  reparto_fases: 'Que la carga está repartida por igual entre las fases. Si no, una va más cargada',
  vatios_de_amperios: 'Que esos amperios van parejos en las fases y se aprovechan todos. Si no, son menos vatios',
  baterias_iguales: 'Que las baterías trabajan por igual',
  servicio_120_240: 'Que el servicio es 120/240 V',
  fases_iguales: 'Que las demás fases tienen el mismo voltaje que la que se lee',
  salida_como_calle: 'Que a la casa le llega el mismo voltaje que viene de la calle',
  transferencia_en_calle: 'Que la transferencia está puesta en la calle y no en el generador',
  bypass_sin_poner: 'Que el bypass no está puesto, ni se puso en ese tiempo',
  como_se_anoto: 'Que el bypass o la transferencia sigue como se anotó: nadie lee su posición',
  nada_antes: 'Que entre el medidor y el inversor no cuelga nada más',
  pinza_en_entrada: 'Que la pinza del inversor está en la entrada de la casa',
  pinza_en_inversor: 'Que la pinza está dentro del inversor o a su lado, como es normal',
  tabla_cable: 'Cable en tubo, a 30 °C, con tres conductores cargados como mucho y bornes de 75 °C',
  entrada_sola: 'Que a esa entrada no llega otro string sin inversor anotado',
  misma_bateria: 'Que los inversores que dicen lo mismo leen la misma batería: se cuenta una vez',
  solo_sus_paneles: 'Que ese inversor cuenta solo sus paneles, y no los de todos',
  sin_perdidas: 'Que en los inversores no se pierde nada. Se pierde algo, así que la casa gasta un poco menos',
  potencia_aparente: 'Que la potencia aparente que da el inversor es buena. No se ha comprobado con una pinza',
  aparente_de_antes: 'Que siguen encendidos los mismos motores que hace un momento, cuando se leyó',
  cable_caliente: 'Que el cable está a 75 °C. Más frío, cae menos',
  cuentan_igual: 'Que el inversor y el medidor cuentan lo mismo',
  historia_incompleta: 'Que en los ratos sin datos no pasó nada: falta contarlos',
  a_prorrata: 'Que lo de ese periodo se repartió por igual en el tiempo',
  sigue_igual: 'Que lo que el inversor no ve sigue al ritmo de las dos últimas lecturas',
  registro_consumo: 'Que la cifra anotada es la de lo consumido',
  entregado_no_cuenta: 'Que lo entregado a la calle no mueve el medidor',
  no_se_tapan: 'Que lo que el inversor no ve no gastaba mientras él entregaba. Si gastaba, es más',
  segun_el_sol: 'Lo que darían con el sol y el clima de ahora',
}

export const PORQUES: Record<Porque, { motivo: Extract<Valor, { valor: null }>['motivo']; texto: string }> = {
  sin_monitoreo: { motivo: 'sin_datos', texto: 'Sin monitoreo' },
  sin_lectura: { motivo: 'sin_datos', texto: 'No ha llegado esa lectura' },
  no_lo_ve: { motivo: 'sin_medida', texto: 'El inversor no lo ve' },
  falta_pinza: { motivo: 'sin_medida', texto: 'Falta decir dónde va la pinza' },
  bypass_puesto: { motivo: 'sin_medida', texto: 'Con el bypass puesto, el inversor no ve lo que gasta la casa' },
  quizas_bypass: { motivo: 'sin_medida', texto: '¿Está puesto el bypass?' },
  cuelga_antes: { motivo: 'sin_medida', texto: 'Cuelga algo entre el medidor y el inversor, y él no lo ve' },
  comparten_entrada: { motivo: 'sin_medida', texto: 'Comparte entrada con otro string: solo se mide la suma' },
  luz_o_breaker: { motivo: 'sin_medida', texto: 'O no hay luz, o hay un breaker abierto antes' },
  falta_polos: { motivo: 'sin_medida', texto: 'Falta decir de cuántos polos es' },
  falta_amperios: { motivo: 'sin_capacidad', texto: 'Falta anotar de cuántos amperios es' },
  falta_cable: { motivo: 'sin_capacidad', texto: 'Falta anotar el calibre y el material' },
  no_aplica: { motivo: 'sin_capacidad', texto: 'No tiene un límite que comparar' },
  falta_largo: { motivo: 'sin_capacidad', texto: 'Falta anotar el largo, el calibre y el material' },
  sin_calle: { motivo: 'sin_calle', texto: 'No está conectado a la calle' },
  falta_lectura: { motivo: 'sin_historia', texto: 'Falta anotar lo que marca el medidor' },
  falta_historia: { motivo: 'incompleto', texto: 'Aún no hay bastantes datos desde la última lectura' },
  falta_pinza_de: { motivo: 'sin_medida', texto: 'Falta decir qué inversor lee la pinza de la entrada' },
  falta_inversor: { motivo: 'sin_medida', texto: 'Falta decir de qué inversor es' },
  faltan_inversores: { motivo: 'incompleto', texto: 'Falta la lectura de algún inversor' },
  bateria_compartida: { motivo: 'sin_medida', texto: 'Varios inversores dicen lo mismo de la batería: no se sabe cuánto es de cada uno' },
  del_grupo: { motivo: 'sin_medida', texto: 'Ese inversor cuenta lo de todos, no solo lo suyo' },
  salida_sin_signo: { motivo: 'sin_medida', texto: 'No dice cuánto toma de la calle' },
  no_cuadra: { motivo: 'incompleto', texto: 'Marca menos que la vez anterior: o es otro medidor, o dio la vuelta' },
}

export const falta = (porque: Porque): Valor => ({ valor: null, motivo: PORQUES[porque].motivo, porque })
export const medido = (valor: number): Con => ({ valor, tipo: 'medido' })
/** Una cuenta: hereda lo peor y todo lo supuesto de lo que usa. Con un supuesto, es estimada. */
export function cuenta(valor: number, usa: readonly Con[], supone: readonly Supuesto[] = []): Con {
  const S = [...new Set([...usa.flatMap((x) => x.supone ?? []), ...supone])]
  return S.length ? { valor, tipo: 'estimado', supone: S } : { valor, tipo: 'calculado' }
}
/** Lo mismo visto desde otro sitio, quizá con el signo cambiado: no es una cuenta, sigue siendo lo que era. */
export const igual = (x: Con, signo = 1): Con => ({ ...x, valor: x.valor * signo || 0 })
const certeza = (x: Con) => ({ medido: 30, calculado: 20, estimado: 10 })[x.tipo] - (x.supone?.length ?? 0)
/** De varias formas de saber lo mismo, la más segura. */
export const mejor = (...X: (Con | null | undefined)[]): Con | undefined => X.filter((x) => !!x).sort((a, b) => certeza(b) - certeza(a))[0]

const redondea = (x: number, decimales: number) => Math.round(x * 10 ** decimales) / 10 ** decimales || 0
export const redondo = (v: Valor, decimales = 2): Valor => (v.valor !== null ? { ...v, valor: redondea(v.valor, decimales) } : v.van ? { ...v, van: { ...v.van, valor: redondea(v.van.valor, decimales) } } : v)
/** El `Dato` de los contratos: sin lo que se supuso ni el detalle de por qué falta. */
export const dato = (v: Valor) => (v.valor === null ? { valor: null, motivo: v.motivo } : { valor: v.valor, tipo: v.tipo })

/** Un número leído. Lo que no lo es no se leyó. */
export const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null)
