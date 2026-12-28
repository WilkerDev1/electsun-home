/**
 * Qué significa cada alerta. Son datos: frases con huecos que se llenan con lo que se midió (`consultas/alerta.ts`). De cada
 * frase se usa la primera forma que tenga todos sus huecos; sin ninguna, no se dice. Lo que no se sabe no se adivina.
 *
 * Tres voces: el técnico, la oficina (a la que no se le manda a medir ni a abrir nada) y el cliente. `cliente: null` es de lo
 * que no le llega. Un código nuevo sin su explicación hace fallar `test/explica.test.ts`.
 */
import type { Api } from '@electsun/contratos'
import { GRUPO_SIN_VER, GOLPE_CALLE, INVERSOR_CALLADO, INVERSOR_FLOJO, STRING_FLOJO } from './entradas.ts'
import { GOLPE } from './golpe.ts'
import { SIN_CALLE_V } from './situacion.ts'

/** Una frase, o las formas de decirla de más a menos datos. */
type Frase = string | readonly string[]
export interface Hacer { texto: string; quien: Api.FichaAlerta['hacer']['quien'] }
/** `luego`: cuando ya pasó. Sin él, no hay nada que hacer. */
interface Consejo { ahora: Hacer; luego?: Hacer }
/** Qué lecturas lo prueban, de arriba abajo. `strings.*`: esa medida de cada entrada con strings, delante las que fallan. */
export type Clave = 'red.tension' | 'red.2.tension' | 'red.3.tension' | 'red.potencia' | 'carga.potencia' | 'pv.potencia' | 'bateria.soc' | 'bateria.potencia' | 'bateria.temperatura' | 'inversor.temperatura' | 'strings.corriente' | 'strings.potencia'
export interface Explicacion {
  carril: Api.Carril
  claves: readonly Clave[]
  /** Lo que ve la gente de Electsun. */
  dice: readonly Frase[]
  cliente: readonly Frase[] | null
  tecnico: Consejo
  oficina: Consejo
  /** Sin él, al cliente no le llega. */
  duenio: Consejo | null
  regla: string
}

const nada = (texto = 'No hay nada que hacer.'): Hacer => ({ texto, quien: 'nadie' })
const yaPaso = (texto = 'Ya pasó. No hay nada que hacer.'): Hacer => nada(texto)
const tecnico = (texto: string): Hacer => ({ texto, quien: 'tecnico' })
const oficina = (texto: string): Hacer => ({ texto, quien: 'oficina' })
const duenio = (texto: string): Hacer => ({ texto, quien: 'cliente' })
const SIGUE: Consejo = { ahora: duenio('Si sigue así, escríbenos.') }
const TRANQUILO: Consejo = { ahora: nada('No tienes que hacer nada.'), luego: nada('Ya pasó. No tienes que hacer nada.') }
const AGENDA: Consejo = { ahora: oficina('Si sigue así, agenda una visita.') }
const BATERIA = ['La batería bajó de {socAntes} a {socDespues} %.']

export const POR_CODIGO: Readonly<Record<string, Explicacion>> = {
  [GOLPE_CALLE]: {
    carril: 'red', claves: ['red.tension', 'red.2.tension', 'red.3.tension', 'carga.potencia'],
    dice: [
      ['La tensión de la red {subio} {salto} V de golpe, de {antes} a {despues} V, sin cambios en el consumo: vino de fuera.', 'La tensión de la red saltó hasta {salto} V de golpe, sin cambios en el consumo: vino de fuera.', 'La tensión de la red saltó de golpe, sin cambios en el consumo: vino de fuera.'],
      ['Fueron {saltos} saltos en {dura}.'],
      ['Sigue dentro de lo normal, de {min} a {max} V.', 'Se salió de lo normal, que es de {fueraMin} a {fueraMax} V.'],
      ['A {soltadoHora} {soltado}.'],
    ],
    cliente: null,
    tecnico: { ahora: nada('No hay nada que arreglar en la casa. Si se repite muchos días, repórtalo a la distribuidora con estas horas.') },
    oficina: { ahora: nada('No hay nada que arreglar en la casa. Si se repite muchos días, se le puede reportar a la distribuidora.') },
    duenio: null,
    regla: `Salto de ${GOLPE.saltoV} V o más entre dos lecturas, sin que cambie la potencia. Se avisa con ${GOLPE.saltos} o más y el mayor de ${GOLPE.mayorV} V o más; con uno de los dos basta si después el inversor se desconecta`,
  },
  'red.apagon': {
    carril: 'red', claves: ['red.tension', 'bateria.soc', 'carga.potencia'],
    dice: [['La red se quedó sin tensión: venía dando {antes} V.', 'La red se quedó sin tensión.'], ['Fueron {veces} cortes ese día, {total} en total.'], BATERIA, ['{sitio} siguió con energía.']],
    cliente: [['La red eléctrica se cortó.'], ['Fueron {veces} cortes ese día, {total} en total.'], BATERIA, ['{sitio} siguió con energía.']],
    tecnico: { ahora: nada() }, oficina: { ahora: nada() }, duenio: TRANQUILO,
    regla: `Dos lecturas seguidas con la red por debajo de ${SIN_CALLE_V} V, o el aviso del inversor`,
  },
  'red.voltaje': {
    carril: 'red', claves: ['red.tension', 'red.2.tension', 'red.3.tension'],
    dice: [
      ['La tensión de la red llegó a {extremo} V. Lo normal es de {fueraMin} a {fueraMax} V.', 'El inversor avisó de tensión de red fuera de rango. Lo que se leyó fue de {bajo} a {alto} V, dentro de lo normal ({min} a {max} V).', 'El inversor avisó de tensión de red fuera de rango. Lo que se leyó fue de {bajo} a {alto} V.', 'El inversor avisó de tensión de red fuera de rango.'],
    ],
    cliente: [['La tensión de la red llegó a {extremo} V. Lo normal es de {fueraMin} a {fueraMax} V.', 'El inversor avisó de que la tensión de la red estaba fuera de su rango.']],
    tecnico: { ahora: tecnico('Mira los límites de red del inversor. Si se repite, repórtalo a la distribuidora.') }, oficina: { ahora: oficina('Si se repite, que lo mire un técnico.') }, duenio: TRANQUILO,
    regla: 'El aviso del inversor. El límite lo pone él, según la red que tenga configurada',
  },
  'red.suelto': {
    carril: 'red', claves: ['red.tension', 'red.potencia', 'bateria.soc'],
    dice: [['{hay} red, de {bajo} a {alto} V, pero el inversor no {esta} conectado a ella.', '{hay} red, pero el inversor no {esta} conectado a ella.'], BATERIA],
    cliente: [['{hay} red, pero el inversor no {esta} conectado a ella: {sitioMin} {iba} con lo suyo.', '{hay} red, pero el inversor no {esta} conectado a ella.'], BATERIA],
    tecnico: { ahora: tecnico('Mira la tensión y la frecuencia en la entrada, las alarmas del inversor y los límites de red que tiene puestos.') }, oficina: AGENDA, duenio: SIGUE,
    regla: 'Tensión de red presente y el inversor en respaldo o aislado durante 10 min seguidos',
  },
  'red.aviso': {
    carril: 'red', claves: ['red.tension', 'red.2.tension', 'red.3.tension'],
    dice: ['El inversor dio un aviso de la red sin decir de qué.', ['La tensión que se leyó fue de {bajo} a {alto} V.']],
    cliente: ['El inversor dio un aviso de la red.'],
    tecnico: { ahora: nada('Si se repite, compara las horas con las alarmas del inversor.') }, oficina: { ahora: nada() }, duenio: TRANQUILO,
    regla: 'Un aviso del inversor sobre la red que no es de tensión ni de corte',
  },
  string_sin_corriente: {
    carril: 'strings', claves: ['strings.corriente'],
    dice: [['{strings} no {daba} corriente con sol; los demás daban hasta {otros} A.', '{strings} no {daba} corriente con sol, y los demás sí.', 'Un string no daba corriente con sol, y los demás sí.']],
    cliente: ['Parte de tus paneles no producía mientras los demás sí.'],
    tecnico: { ahora: tecnico('Hay que revisarlo en una visita.') }, oficina: { ahora: oficina('Agenda una visita.') }, duenio: { ahora: duenio('Escríbenos y lo revisamos.') },
    regla: 'Media hora de sol con menos de 0.1 A en la entrada mientras otra da 1 A o más',
  },
  [GRUPO_SIN_VER]: {
    carril: 'strings', claves: ['strings.corriente'],
    dice: [['De {strings} no ha llegado tensión ni corriente desde la primera lectura.', 'Hay paneles anotados de los que no ha llegado nada desde la primera lectura.'], 'O no está conectado, o la ficha dice algo que no es.'],
    cliente: null,
    tecnico: { ahora: tecnico('Comprueba si está conectado o corrige lo anotado.') }, oficina: { ahora: oficina('Corrige lo anotado, o que un técnico compruebe si está conectado.') }, duenio: null,
    regla: 'Una entrada con strings anotados que nunca ha pasado de 30 V ni de 0.5 A con las demás dando',
  },
  [STRING_FLOJO]: {
    carril: 'strings', claves: ['strings.potencia'],
    dice: [['{strings} {daba} {menos} menos que los iguales, con el mismo sol.', '{strings} {daba} menos que los iguales, con el mismo sol.', 'Un string daba menos que los iguales, con el mismo sol.'], 'Puede ser sombra, suciedad o una conexión: las lecturas no dicen cuál.'],
    cliente: null,
    tecnico: { ahora: tecnico('Míralo en la próxima visita.') }, oficina: { ahora: oficina('Que se mire en la próxima visita.') }, duenio: null,
    regla: 'Menos potencia que los strings iguales, en los tramos con sol de los últimos días',
  },
  [INVERSOR_FLOJO]: {
    carril: 'inversor', claves: ['pv.potencia'],
    dice: [['{quienes} {daba} {menos} menos que los demás, con los mismos paneles y a las mismas horas.', 'Un inversor daba menos que los demás, con los mismos paneles y a las mismas horas.'], 'Las lecturas no dicen por qué.'],
    cliente: null,
    tecnico: { ahora: tecnico('Míralo en la próxima visita.') }, oficina: { ahora: oficina('Que se mire en la próxima visita.') }, duenio: null,
    regla: 'Menos potencia por panel que los demás inversores, en los tramos con sol de los últimos días',
  },
  [INVERSOR_CALLADO]: {
    carril: 'conexion', claves: ['pv.potencia'],
    dice: [['De {quienes} no llegaban lecturas; de los demás, sí.', 'De un inversor no llegaban lecturas; de los demás, sí.'], 'Lo que produjera en ese rato no está en el total.'],
    cliente: [['De {quienes} no llegaban lecturas; de los demás, sí.', 'De un inversor no llegaban lecturas; de los demás, sí.'], 'Lo que produjera en ese rato no está en el total.'],
    tecnico: { ahora: tecnico('Si sigue así, mira el cable de datos de ese inversor.') }, oficina: AGENDA, duenio: SIGUE,
    regla: '10 min sin lecturas de un inversor mientras llegan las de otro',
  },
  sin_comunicacion: {
    carril: 'conexion', claves: ['pv.potencia', 'carga.potencia'],
    dice: [['Dejaron de llegar lecturas a {desdeHora}.', 'Dejaron de llegar lecturas.'], ['Las de ese rato llegaron {luego} y están en las gráficas.', '{sinLecturas}'], 'No dice que el sistema se parara.'],
    cliente: [['Dejaron de llegarnos datos a {desdeHora}.', 'Dejaron de llegarnos datos.'], ['Los de ese rato llegaron {luego}.'], 'No quiere decir que tu sistema se parara.'],
    tecnico: { ahora: nada('Lo primero es el internet del sitio y la corriente del Electsun Link.') }, oficina: { ahora: oficina('Pregúntale al cliente si tiene internet.') }, duenio: { ahora: duenio('Revisa el internet del sitio.') },
    regla: '10 min sin lecturas del Electsun Link',
  },
  bateria_baja: {
    carril: 'bateria', claves: ['bateria.soc', 'bateria.potencia'],
    dice: [['La batería bajó al {minimo} % sin red que la cargara. Se avisa desde el {umbral} %.', 'La batería bajó sin red que la cargara. Se avisa desde el {umbral} %.']],
    cliente: [['Tu batería bajó al {minimo} % sin red que la cargara.', 'Tu batería bajó sin red que la cargara.']],
    tecnico: { ahora: nada('Se recupera con el sol o cuando vuelva la red.') }, oficina: { ahora: nada('Se recupera con el sol o cuando vuelva la red.') }, duenio: { ahora: duenio('Apaga lo que no necesites.'), luego: nada('Ya pasó. No tienes que hacer nada.') },
    regla: 'bateria.soc ≤ {umbral} % sin red. Se cierra 10 puntos más arriba o cuando vuelve la red',
  },
  bateria_caliente: {
    carril: 'bateria', claves: ['bateria.temperatura'],
    dice: [['La batería llegó a {maximo} °C. Se avisa desde {umbral} °C y se da por pasada a {cierra} °C.', 'La batería avisó de temperatura alta. Lo más que se leyó fueron {maximoBajo} °C.', 'La batería avisó de temperatura alta.']],
    cliente: [['La batería llegó a {maximo} °C. Lo normal es menos de {umbral} °C.', 'La batería avisó de temperatura alta.']],
    tecnico: { ahora: tecnico('Mira la ventilación y si le da el sol.') }, oficina: { ahora: oficina('Pregúntale al cliente si está ventilada. Si sigue así, agenda una visita.') }, duenio: { ahora: duenio('Que esté ventilada y sin sol directo. Si sigue así, escríbenos.') },
    regla: 'bateria.temperatura ≥ {umbral} °C, hasta que baja a {cierra} °C, o el aviso del equipo',
  },
  inversor_caliente: {
    carril: 'inversor', claves: ['inversor.temperatura', 'pv.potencia'],
    dice: [['El inversor llegó a {maximo} °C. Se avisa desde {umbral} °C y se da por pasada a {cierra} °C.', 'El inversor avisó de temperatura alta. Lo más que se leyó fueron {maximoBajo} °C.', 'El inversor avisó de temperatura alta.']],
    cliente: [['El inversor llegó a {maximo} °C. Lo normal es menos de {umbral} °C.', 'El inversor avisó de temperatura alta.']],
    tecnico: { ahora: tecnico('Mira la ventilación, el polvo y si le da el sol.') }, oficina: { ahora: oficina('Pregúntale al cliente si está ventilado. Si sigue así, agenda una visita.') }, duenio: { ahora: duenio('Que esté ventilado. Si sigue así, escríbenos.') },
    regla: 'inversor.temperatura ≥ {umbral} °C, hasta que baja a {cierra} °C, o el aviso del equipo',
  },
  'equipo.distinto': {
    carril: 'cambios', claves: [],
    dice: ['El inversor que contesta no es el que está anotado en la ficha.'],
    cliente: ['Detectamos un inversor distinto del que tenemos anotado.'],
    tecnico: { ahora: tecnico('Mira cuál está instalado y corrige la ficha.') }, oficina: { ahora: oficina('Averigua cuál está instalado y corrige la ficha.') }, duenio: { ahora: duenio('Escríbenos para actualizarlo.') },
    regla: 'El modelo o la serie que dice el equipo no son los de la ficha',
  },
}

const PANELES = ['Los paneles pasaron de {pvAntes} a {pvDespues} kW.']
const POR_VENCER: Explicacion = {
  carril: 'cambios', claves: [], dice: [['{propio}', 'Está por vencer.']], cliente: [['{propio}', 'Está por vencer.']],
  tecnico: { ahora: oficina('Lo lleva la oficina.') }, oficina: { ahora: oficina('Habla con el cliente antes de que venza.') }, duenio: { ahora: duenio('Escríbenos si quieres renovarlo.') },
  regla: 'La fecha anotada en la ficha',
}
/** Lo que manda el propio equipo lleva su código: se explica por lo que trata. */
export const POR_ASUNTO: Readonly<Record<Api.Asunto, Explicacion>> = {
  apagon: POR_CODIGO['red.apagon']!, voltaje_calle: POR_CODIGO['red.voltaje']!, suelto_de_calle: POR_CODIGO['red.suelto']!,
  bateria_baja: POR_CODIGO.bateria_baja!, bateria_caliente: POR_CODIGO.bateria_caliente!, inversor_caliente: POR_CODIGO.inversor_caliente!,
  sin_conexion: {
    carril: 'conexion', claves: ['pv.potencia', 'carga.potencia'],
    dice: ['El inversor dejó de contestarle al Electsun Link.', ['{sinLecturas}']],
    cliente: ['Dejamos de poder leer el inversor.', 'No quiere decir que se parara.'],
    tecnico: { ahora: tecnico('Suele volver solo. Si sigue, mira el cable de datos.') }, oficina: AGENDA, duenio: SIGUE,
    regla: 'El aviso del Electsun Link: el inversor no responde',
  },
  bateria_sin_lectura: {
    carril: 'bateria', claves: ['bateria.soc', 'bateria.potencia'],
    dice: ['El inversor dejó de leer la batería.', 'De ese rato no se sabe cuánta carga tenía.'],
    cliente: ['El inversor dejó de leer la batería.'],
    tecnico: { ahora: tecnico('Si sigue así, hay que mirar la comunicación entre los dos.') }, oficina: AGENDA, duenio: SIGUE,
    regla: 'El aviso del inversor: no lee la batería',
  },
  falla_equipo: {
    carril: 'inversor', claves: ['pv.potencia', 'carga.potencia', 'bateria.soc'],
    dice: [['{equipo} reportó una falla: «{fabricante}».', '{equipo} reportó una falla.'], PANELES, ['{strings} sin corriente.']],
    cliente: ['{equipo} reportó una falla.', PANELES],
    tecnico: { ahora: tecnico('Busca el código en el manual del equipo y llévalo a la visita.') }, oficina: { ahora: oficina('Agenda una visita.') }, duenio: { ahora: duenio('Escríbenos y lo revisamos. No lo toques.'), luego: nada('Ya pasó. Si se repite, escríbenos.') },
    regla: 'El aviso de falla del propio equipo',
  },
  aviso_equipo: {
    carril: 'inversor', claves: ['pv.potencia', 'carga.potencia', 'bateria.soc'],
    dice: [['{equipo} dio un aviso: «{fabricante}».', '{equipo} dio un aviso.'], PANELES],
    cliente: ['{equipo} dio un aviso.', PANELES],
    tecnico: { ahora: tecnico('Busca el código en el manual del equipo.') }, oficina: AGENDA, duenio: { ahora: duenio('Lo estamos vigilando. Si sigue, escríbenos.') },
    regla: 'El aviso del propio equipo',
  },
  garantia: POR_VENCER, contrato: POR_VENCER,
}

export const explicacionDe = (a: { codigo: string; asunto: Api.Asunto }): Explicacion => POR_CODIGO[a.codigo] ?? POR_ASUNTO[a.asunto]
export const carrilDe = (a: { codigo: string; asunto: Api.Asunto; clase: string }): Api.Carril => {
  const c = explicacionDe(a).carril
  // Lo que manda el equipo puede ser de la batería.
  return c === 'inversor' && a.clase === 'bateria' ? 'bateria' : c
}

export type Huecos = Partial<Record<string, string | null>>
const HUECO = /\{(\w+)\}/g
/** Los huecos de una frase. */
export const huecosDe = (t: string) => [...t.matchAll(HUECO)].map((m) => m[1]!)
/** La primera forma con todos sus huecos; nula si no hay ninguna. */
export function llenar(f: Frase, h: Huecos): string | null {
  const t = (typeof f === 'string' ? [f] : f).find((q) => huecosDe(q).every((k) => h[k] != null))
  return t?.replace(HUECO, (_, k: string) => h[k]!) ?? null
}
export const VOZ = { cliente: 'duenio', tecnico: 'tecnico', administrador: 'oficina' } as const satisfies Record<Api.Rol, keyof Explicacion>

/** Lo que se le dice a cada uno. `sigue`: la alerta está abierta. */
export function explicar(a: { codigo: string; asunto: Api.Asunto }, rol: Api.Rol, h: Huecos, sigue: boolean): { significa: string; hacer: Hacer } | null {
  const x = explicacionDe(a), frases = rol === 'cliente' ? x.cliente : x.dice, consejo = x[VOZ[rol]]
  if (!frases || !consejo) return null
  return {
    significa: frases.flatMap((f) => llenar(f, h) ?? []).join(' '),
    hacer: sigue ? consejo.ahora : consejo.luego ?? (consejo.ahora.quien === 'nadie' && rol !== 'cliente' ? consejo.ahora : yaPaso(rol === 'cliente' ? 'Ya pasó. No tienes que hacer nada.' : undefined)),
  }
}
