/**
 * Prueba las pruebas: quita una regla cada vez y comprueba que alguna lo nota. `pnpm romper`, o `pnpm romper 0 2` y `pnpm romper 1 2` a la
 * vez. Primero unas pocas casas al azar; si no lo ven, las contadas a mano, y si tampoco, muchas más al azar.
 */
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const ROTURAS: [regla: string, archivo: string, de: string, a: string][] = [
  // Lo medido, lo calculado y lo estimado
  ['lo supuesto se hereda', 'valor', '...usa.flatMap((x) => x.supone ?? []), ', ''],
  ['con un supuesto, es estimado', 'valor', "tipo: 'estimado', supone: S }", "tipo: 'calculado', supone: S } as unknown as Con"],
  ['un texto no es un número leído', 'valor', "typeof x === 'number' && Number.isFinite(x) ? x : null", 'x == null ? 0 : Number(x)'],
  ['los amperios de alterna suponen que no hay motores', 'ahora', "polos === 1 ? ['factor_potencia'] : ['factor_potencia', 'reparto_fases', ...supone]), fases: null", "polos === 1 ? [] : ['reparto_fases', ...supone]), fases: null"],
  ['sin medir cada fase, se supone el reparto', 'ahora', "['factor_potencia', 'reparto_fases', ...supone]), fases: null", "['factor_potencia', ...supone]), fases: null"],
  ['una fase no dice lo que hay en las otras', 'ahora', "cuenta(neutro[0]! * (ff0 / fn0), [], ['fases_iguales', ...S])", 'cuenta(neutro[0]! * (ff0 / fn0), [], S)'],
  ['sin el servicio, se supone 120/240', 'ahora', "s?.voltaje ? [] : ['servicio_120_240'], corte", '[], corte'],
  ['en tres fases se divide por raíz de tres', 'ahora', 'polos === 3 ? [V.ff, RAIZ3]', 'polos === 3 ? [V.ff, 1]'],
  ['un circuito sin polos anotados no da amperios', 'ahora', 'circuito && { polos: null }', 'false && { polos: null }'],
  ['una sola pinza no mide las dos fases', 'ahora', '{ a: sola, fases: null }', '{ a: sola, fases: [sola, sola] }'],
  ['manda la fase más cargada', 'ahora', 'b.valor > a.valor ? b : a', 'b.valor < a.valor ? b : a'],
  ['el signo de las fases es el que cuadra', 'ahora', 'medido(x * signo)', 'medido(x)'],
  // Cómo está conectada la casa
  ['sin pinza anotada, se supone junto al inversor', 'ahora', ": !pinza ? ['pinza_en_inversor']", ': !pinza ? []'],
  ['con la pinza en la entrada, su consumo no es lo del respaldo', 'ahora', "=== false) ? null : ['nada_antes']", "=== false) ? [] : ['nada_antes']"],
  ['el cero del respaldo con luz no es una lectura', 'ahora', "leeRespaldo.valor > 0 || !hay('red') ||", 'true ||'],
  ['el cero de voltaje del respaldo con luz tampoco', 'ahora', '!(calle && calle.ff.valor < SIN_LUZ)) suyo = null', '!(calle && calle.ff.valor < SIN_LUZ)) suyo = suyo'],
  ['entre el medidor y el inversor puede colgar algo', 'grafo', "supone: ['nada_antes'] }\n", 'supone: [] }\n'],
  ['si cuelga algo antes, el medidor falta', 'grafo', 'p.directo !== false ?', 'true ?'],
  ['si cuelga algo antes, el breaker principal falta', 'grafo', "this.de('medidor').some((m) => m.directo === false) ? null", 'false ? null'],
  ['un tablero sin completar puede tener más circuitos', 'grafo', "return !!p.completo || C.some((c) => this.#alResto(p.id, c))", 'return true'],
  ['con un breaker en medio, «lo demás de la casa» sigue siendo todo lo demás', 'grafo', 'if (!sigue || C.length !== 2 ||', 'if (true ||'],
  ['de una transferencia sin mirar se dice que se supone', 'grafo', "p.clase === 'bypass' ? null : ['transferencia_en_calle']", "p.clase === 'bypass' ? null : []"],
  ['de un bypass sin mirar no se supone nada', 'grafo', "p.clase === 'bypass' ? null : ['transferencia_en_calle']", "p.clase === 'bypass' ? [] : ['transferencia_en_calle']"],
  ['con el bypass puesto la casa toma de la calle', 'grafo', "=== 'respaldo') !== !!p.puesto)", "=== 'respaldo'))"],
  ['si pasa corriente por una entrada, toma de esa', 'grafo', ' || !lleva.length) return x.supone ? [x] : []', ' || (true as boolean)) return x.supone ? [x] : []'],
  ['que el inversor dé a la casa no asegura que el bypass esté quitado', 'grafo', "[...S, 'bypass_sin_poner'] : S", 'S : S'],
  ['no se enseña un cero que nadie leyó', 'ahora', 'this.#ocultos.has(c.id) ? undefined : ', ''],
  ['las baterías en paralelo se reparten suponiendo', 'grafo', "r.usa, ['baterias_iguales'])", 'r.usa, [])'],
  ['varios strings en una entrada no se separan', 'grafo', 'n + 1), 0) !== 1) continue', 'n + 1), 0) < 1) continue'],
  ['lo que entra es lo que sale', 'grafo', 's + signo(c) * x.valor, 0)', 's + x.valor, 0)'],
  ['un aparato propio manda sobre la cuenta', 'ahora', 'if (W !== null) this.w.set(c.id, medido(W))', 'if (W !== null) this.#luego.push([c.id, medido(W)])'],
  ['lo que cuelga antes también es de la casa', 'ahora', "M.some((x) => !x.directo) ? ['nada_antes'] : []", '[]'],
  ['sin voltaje, detrás de un breaker no se sabe', 'ahora', 'if (cero && (CORTAN.has(clase) || elige))', 'if (false as boolean)'],
  ['el tanto por ciento, solo si se anotó de cuánto es', 'ahora', "p.amperios ? cuenta(p.amperios * (p.cuantos ?? 1), []) : 'falta_amperios'", 'cuenta((p.amperios ?? 100) * (p.cuantos ?? 1), [])'],
  ['dos breakers en paralelo aguantan el doble', 'ahora', 'cuenta(p.amperios * (p.cuantos ?? 1), [])', 'cuenta(p.amperios, [])'],
  ['por la barra pasa lo que entra, no la diferencia', 'ahora', 'Math.max(0, sabe[k]!.valor * (c.a === p.id ? 1 : -1))', 'sabe[k]!.valor * (c.a === p.id ? 1 : -1)'],
  ['la caída cuenta la ida y la vuelta', 'ahora', '? RAIZ3 : 2)', '? RAIZ3 : 1)'],
  ['una carga no da corriente', 'ahora', '!(suyos.valor < 0 && ', '!(false && '],
  ['lo anotado no lo desmiente una suposición', 'grafo', 'w && !(dicho && w.supone)', 'w'],
  ['por un bypass entra lo que sale, tome de donde tome', 'grafo', "'inversor', 'medidor'])", "'inversor', 'medidor', ...ELIGEN])"],
  ['con el bypass puesto no se dice que del inversor no salga nada', 'grafo', 'nada: p.puesto ? [] : llegan', 'nada: llegan'],
  ['los amperios cruzan donde cruzan los vatios', 'grafo', "repartirBaterias(g, f, bornes)\n  todo(true)", 'repartirBaterias(g, f, bornes)\n  if (!soloSerie) todo(true)'],
  ['y por el bypass y la transferencia también', 'grafo', '(vatios || !ELIGEN', '(!ELIGEN'],
  ['lo que cruza se dice con lo que supone', 'grafo', 'x.supone!.length ? cuenta(sabe.valor, [sabe], x.supone!) : igual(sabe)', 'igual(sabe)'],
  ['si los vatios no son los mismos, los amperios no cruzan', 'grafo', 'a && b ? Math.abs(a.valor - b.valor) < 1 :', 'a && b ? true :'],
  ['los vatios de cada fase van con los del cable', 'ahora', 'if (y) this.#luegoFase[k]!.push(', 'if (y && false) this.#luegoFase[k]!.push('],
  ['un 0 A no vale si esa línea lleva vatios, o no se leyeron', 'ahora', '(marca && num(v[`crudo.${x}.${FASES[n]}.potencia`]) === 0)', 'marca'],
  ['y vale si sus vatios también son cero', 'ahora', '(marca && num(v[`crudo.${x}.${FASES[n]}.potencia`]) === 0)', 'false'],
  ['los vatios de la calle son de este borne si la pinza está aquí', 'ahora', "enAmperios('red', cerca)", "enAmperios('red')"],
  ['si una línea se supone, la más cargada también', 'ahora', 'de.length || F.some((x) => x.supone)', 'de.length'],
  ['unas fases supuestas no acompañan a otra cifra', 'ahora', 'suya.supone && Math.abs(a.valor - suya.valor) > 0.05 + 0.02 * a.valor ? null : F', 'F'],
  ['la pinza de la entrada no ve al generador', 'ahora', 'n !== null && deCalle && ', 'n !== null && '],
  // Los motores: vatios, voltamperios y amperios
  ['la corriente de una línea con motores sale de sus VA', 'ahora', 'if (s && y) {', 'if (s && y && (false as boolean)) {'],
  ['se dice que los VA nadie los comprobó con una pinza', 'ahora', ": ['potencia_aparente'])); return }", ': [])); return }'],
  ['y que son de hace un momento', 'ahora', "s.antes ? ['potencia_aparente', 'aparente_de_antes'] : ['potencia_aparente']", "['potencia_aparente']"],
  ['unos amperios que son vatios entre voltios son «al menos»', 'ahora', 'if (!mide) this.#bornesCortos.set(borne(x), medido(1))', ''],
  ['los que el inversor mide de verdad no', 'ahora', 'const mide = !S.length && A.some(', 'const mide = false && A.some('],
  ['sin saber dónde está la pinza no se sabe si los mide', 'ahora', 'const mide = !S.length && A.some(', 'const mide = A.some('],
  ['lo que mide otro aparato no es «al menos»', 'ahora', 'for (const f of midieron) for (const c of f) this.cortas.set(c, medido(0))', 'void midieron'],
  ['los amperios que salen de vatios son «al menos»', 'ahora', 'fases: F, alMenos }', 'fases: F }'],
  ['también sin saber cómo se reparten', 'ahora', '...supone]), fases: null, alMenos }', '...supone]), fases: null }'],
  ['entre dos fases de tres pueden ser menos', 'ahora', ' && !(circuito && polos === 2 && nominal(s)[1] !== 2 * nominal(s)[0])', ''],
  ['unos vatios que salieron de amperios no son lo menos', 'ahora', "const alMenos = !w.supone?.includes('vatios_de_amperios') && ", 'const alMenos = '],
  ['si a una línea le faltan los VA, sigue siendo «al menos»', 'ahora', "F.some((x) => !x.supone?.includes('potencia_aparente'))", "F.every((x) => !x.supone?.includes('potencia_aparente'))"],
  ['unos VA sin fecha no se usan', 'aparente', 'W0 === null || hace === null || !VA', '!VA'],
  ['unos VA viejos caducan', 'aparente', 'haceS < 0 || haceS > VIGENCIA_S || ', ''],
  ['si los vatios cambian, los VA de antes no valen', 'aparente', '(W !== null && !seParecen(W, s.W0, s.VA))', 'false'],
  ['tampoco si alguien los guardó', 'aparente', ' || !seParecen(W, W0, VA)) return null', ') return null'],
  ['tampoco si alguien los guardó hace mucho', 'aparente', ' || hace < 0 || hace > VIGENCIA_S', ''],
  ['la parte de los motores se queda quieta', 'aparente', 'Math.hypot(W, Math.sqrt(Math.max(0, VA ** 2 - W0 ** 2)))', 'VA'],
  ['los VA nunca son menos que los vatios', 'aparente', 'if (VA < Math.abs(W0) * 0.98 - 3) return null', ''],
  ['de unos VA ya puestos se sabe cuándo se leyeron', 'aparente', 'if (W0 !== null && hace !== null) sabe.set(', 'if (false as boolean) sabe.set('],
  ['con «al menos» no se dice que va bien', 'avisos', 'p.alMenos || p.corriente.supone?.some((s) => !VALEN.has(s)) ? null : true', 'true'],
  // Varios inversores
  ['un string sin inversor anotado no se cuelga de ninguno', 'plantilla', 'return L.length === 1 ? L[0]!.id : null', 'return (L[0] ?? inversores[0]!).id'],
  ['de una línea de varios iguales no se sabe de cuál es lo leído', 'ahora', 'I.filter((x) => x.equipo === p.equipo).length === 1 && ', ''],
  ['lo que cada uno dice de la calle no se suma', 'grafo', ' && !this.#entradas.has(u)', ''],
  ['la pinza de la entrada solo la lee uno', 'ahora', 'varios && this.lector !== i ? undefined : this.deEntrada', 'this.deEntrada'],
  ['si calla uno, lo de los demás no es el total', 'ahora', 'if (hay.length === P.length) return', 'if (hay.length) return'],
  ['ni en el breaker donde se juntan', 'ahora', 'resolver(g, f, bornes, this.pares, { luego })', 'resolver(g, this.w, bornes, this.pares, { luego })'],
  ['la pinza de la entrada dice lo mismo que `pinzaDe`', 'plantilla', 'map(({ inversor: _, ...p }) =>', 'map((p) =>'],
  ['uno que no dice la entrada de un string suelto no lo ha dicho todo', 'varios', '?.[1] ?? []), ...sueltos], {', '?.[1] ?? [])], {'],
  ['uno sin strings que produce, cuenta', 'ahora', " || da('paneles')(p)), da('paneles')", "), da('paneles')"],
  ['leído es que se saben sus paneles', 'ahora', ' && (!x.conPaneles || x.paneles) }', ' }'],
  ['a cada uno sin strings se le piden', 'faltas', "if (varios) for (const x of g.de('inversor')) if (", "if (varios) for (const x of g.de('inversor')) if (false && "],
  ['la misma batería no se suma dos veces', 'varios', ": k ? cuenta(0, [], ['misma_bateria'])", ": k ? cuenta(W.valor, [W], ['misma_bateria'])"],
  ['y se dice que se supone la misma', 'varios', ": cuenta(W.valor, [W], ['misma_bateria'])", ': W'],
  ['con otra corriente no es la misma', 'varios', "igual(a, b, 'bateria.soc'), igual(a, b, 'bateria.corriente')]", "igual(a, b, 'bateria.soc'), true as boolean | null]"],
  ['si uno del grupo da otra corriente, cada uno mide la suya', 'varios', 'T.some((t) => t.length === 1) ? [] : T.map(', 'T.filter((t) => t.length > 1).map('],
  ['sin el tanto por ciento no se sabe si es la misma', 'varios', "x.bateria = !seguros ? 'bateria_compartida' :", "x.bateria = !seguros && (false as boolean) ? 'bateria_compartida' :"],
  ['sin corriente da igual cuántas baterías sean', 'varios', 'if (G.every(([, v]) => !bateriaDe(v)!.valor)) return []', ''],
  ['en el cable de cada uno no se enseña la batería de todos', 'ahora', '{ this.w.delete(y.id); this.a.delete(y.id) }', '{ this.a.delete(y.id) }'],
  ['el que declara los paneles de todos solo suma los suyos', 'varios', '{ w: cuenta(suman, []), grupo: true }', '{ w: medido(declara), grupo: false }'],
  ['lo declarado puede pasar un poco de sus entradas', 'varios', 'const MARGEN = 1.2, MARGEN_W = 150', 'const MARGEN = 1, MARGEN_W = 0'],
  ['si falta una entrada, no se sabe si declara lo de todos', 'varios', "{ w: cuenta(declara, [], ['solo_sus_paneles']), grupo: false }", '{ w: medido(declara), grupo: false }'],
  ['y entonces tampoco si lo que saca es suyo', 'varios', "(paneles?.supone?.includes('solo_sus_paneles') ? cuenta(x.valor, [x], ['solo_sus_paneles']) : x)", '(paneles ? x : x)'],
  ['de noche lo delata que saque lo que no le entra', 'varios', 'const deMas = !conPlanta &&', 'const deMas = false && !conPlanta &&'],
  ['con planta eléctrica puede sacar más de lo suyo', 'varios', 'const deMas = !conPlanta &&', 'const deMas ='],
  ['la salida sin signo de un LuxPower no suma la casa', 'varios', ' && !(TOMA in v) && !conPlanta, grupo', ' && !conPlanta, grupo'],
  ['ni es cero cuando toma de la calle', 'varios', "TOMA in v && toma !== 0 && W <= 0 ? 'salida_sin_signo' : ", ''],
  ['con planta eléctrica en su puerto, la salida no suma la casa', 'varios', ' && !(TOMA in v) && !conPlanta, grupo', ' && !(TOMA in v), grupo'],
  ['el que cuenta lo de todos no da la salida de uno', 'ahora', "if (suyo?.grupo) { this.#dudan.set(borne('respaldo'), 'del_grupo'); return }", ''],
  ['ni la de su breaker', 'ahora', "if (suyo && typeof suyo.sale === 'string') this", "if (suyo && typeof suyo.sale === 'string' && (false as boolean)) this"],
  ['la casa por lo que entra supone que no se pierde nada', 'ahora', "hay, fiable ? supone : [...supone, 'sin_perdidas'])", 'hay, supone)'],
  ['la planta eléctrica también da a la casa', 'ahora', '...de(P.bateria), ...genera]', '...de(P.bateria)]'],
  ['y cuando ocupa el sitio de la calle', 'ahora', '...calle, ...suelta.map((x) => leida(por(m.suyo(x)))), ', '...calle, '],
  ['sin leer a todos no hay casa', 'ahora', "if (P.inversores.leidos < P.inversores.de) return 'faltan_inversores'\n", '\n'],
  ['los que se leyeron se cuentan', 'ahora', '{ n.leidos++; continue }', 'continue'],
  ['un string suelto puede compartir la entrada de otro', 'ahora', "this.sueltos.has(x) ? ['entrada_sola'] : []", '[]'],
  ['sin leer a todos no se pregunta por el bypass', 'vista', 'L.some((x) => !x.nada) || L.length === X.length ?', 'L.length ?'],
  // El medidor
  ['los ratos sin datos se dicen', 'medidor', "if (huecos.length) supone.add('historia_incompleta')", ''],
  ['un rato vacío no es un cero', 'medidor', 'if (b <= a || t.importada === null) continue', 'if (b <= a) continue'],
  ['un día a medias cuenta a medias', 'medidor', 'comprado = (comprado ?? 0) + t.importada * parte', 'comprado = (comprado ?? 0) + t.importada'],
  ['el neto resta lo entregado', 'medidor', '(neto ? vendido!.valor : 0), [comprado!', '0, [comprado!'],
  ['sin saber qué cifra es, se supone la de consumo', 'medidor', "(dos || pieza?.registros || !vende ? [] :", '(true as boolean ? [] :'],
  ['de los días que pasaron no se sabe si se puso el bypass', 'medidor', 'puesto: p.puesto || null', 'puesto: p.puesto ?? null'],
  ['lo que gasta mientras él entrega no se ve', 'medidor', ", 'no_se_tapan']", ']'],
  ['con poca historia no hay cifra', 'medidor', 'const COBERTURA = 0.9', 'const COBERTURA = 0'],
  ['con transformadores, el medidor marca una parte', 'medidor', 'u.kwh + x / por', 'u.kwh + x'],
  // Qué queda vivo
  ['el otro string sigue unido al borne', 'corte', '? g.en(u).filter((y) => (y.a === p) === (c.a === p))', '? []'],
  ['el inversor encendido alimenta la casa', 'corte', "|| (y.puerto === 'respaldo')", ''],
  ['por los demás bornes del inversor podría salir algo', 'corte', '|| !seguro || (y.puerto', '|| (y.puerto'],
  ['el bypass puede juntar la calle con la salida', 'corte', "const juntos = p.clase === 'bypass' && !seguro", 'const juntos = false as boolean'],
  ['sin mirar la posición ahora, puede llegar de los dos lados', 'corte', 'if (posicion === undefined) return seguro ? []', 'if (posicion === undefined) return true ? []'],
  ['el inversor guarda carga hasta que pasa la espera', 'corte', 'if (!llaves.esperado)', 'if (false as boolean)'],
  ['hay sol mientras no se diga que no', 'corte', "!(f.clase === 'panel' && this.#ll.noche)", "f.clase !== 'panel'"],
  ['el generador puede arrancar solo', 'corte', "['calle', 'generador', 'bateria', 'panel'].includes(f.clase)", "['calle', 'bateria', 'panel'].includes(f.clase)"],
  ['un string suelto puede llegar a cualquier inversor', 'corte', 'if (!abierto && mios.has(x.p)) cola.push(...this.#bornes)', ''],
  ['o antes de su seccionador, unido a los otros', 'corte', "['breaker', 'seccionador'].includes", '[].includes'],
  ['y desde el inversor puede llegar a él', 'corte', 'if (lado && !corta(p)) cola.push(lado)', ''],
  // Avisos
  ['de unos amperios no sale lo menos que pasa', 'avisos', "x.supone?.includes('vatios_de_amperios')", 'false'],
  ['un arranque de motor no es un aviso', 'avisos', 'const PASADO_MIN = 10', 'const PASADO_MIN = 0'],
  ['el 80 % solo cuenta si dura tres horas', 'avisos', 'const CONTINUA_MIN = 180', 'const CONTINUA_MIN = 20'],
  ['entre dos lecturas separadas no se sabe', 'avisos', 'const HUECO_MIN = 15', 'const HUECO_MIN = 1500'],
  ['el breaker de un compresor puede ser mayor', 'avisos', 'if (carga && carga.motor !== false) return null', ''],
  ['la entrada de una vivienda va al 83 %', 'avisos', 'const VIVIENDA = 0.83', 'const VIVIENDA = 1'],
  ['el siguiente tamaño de breaker vale', 'norma', 'ESTANDAR.find((x) => x >= a.valor)!', 'a.valor'],
  ['sin saber por dónde va, el cable aguanta lo más', 'avisos', "aguantaCable(c, c.va ?? 'aire'), pasa", 'aguantaCable(c), pasa'],
  // La instalación
  ['al partir un cable, el largo ya no se sabe', 'plantilla', "{ ...c, a: pieza.id, largoM: null }", '{ ...c, a: pieza.id }'],
  ['la posición de la transferencia sigue a la pieza de al lado', 'plantilla', '{ ...p, posicion: ahora }', 'p'],
  ['lo que el manual no sitúa no se le achaca a nadie', 'plantilla', ': null, fuente: manual!.fuente', ": suyas[0]?.id ?? 'principal', fuente: manual!.fuente"],
]
const paquete = join(import.meta.dirname, '..'), [parte = 0, partes = 1] = process.argv.slice(2).map(Number), solo = process.env['REGLA'], cache = join(homedir(), '.cache', 'instalacion-rota')
let vivas = 0, azar = 0, mano = 0
/** Las contadas a mano sobre esa copia: la primera que falla, o nulo. */
function aMano(donde: string): string | null {
  const r = spawnSync(process.execPath, [join(paquete, '..', '..', 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', donde, '--exclude', '**/azar.test.ts', '--exclude', '**/leeme.test.ts'], { encoding: 'utf8' })
  return r.status ? `a mano: ${/× (.*?) \d+ms/.exec(r.stdout)?.[1] ?? (r.stdout + r.stderr).trim().split('\n').at(-1)}` : null
}
function copiar(): string {
  mkdirSync(cache, { recursive: true })
  const copia = mkdtempSync(join(cache, 'x-'))
  for (const x of ['package.json', 'src', 'test']) cpSync(join(paquete, x), join(copia, x), { recursive: true })
  symlinkSync(join(paquete, 'node_modules'), join(copia, 'node_modules'))
  return copia
}
// En una copia intacta tienen que pasar todas: con una prueba ya rota, todo parecería cazado.
const intacta = copiar(), sano = aMano(intacta)
rmSync(intacta, { recursive: true })
if (sano) throw new Error(`Sin quitar nada ya falla una prueba, ${sano}`)
for (const [i, [regla, archivo, de, a]] of ROTURAS.entries()) {
  if (solo ? !regla.includes(solo) : i % partes !== parte) continue
  const copia = copiar()
  try {
    const ruta = join(copia, 'src', `${archivo}.ts`), texto = readFileSync(ruta, 'utf8')
    if (texto.split(de).length !== 2) throw new Error(`«${regla}»: en ${archivo}.ts no está, o está varias veces, lo que hay que romper`)
    writeFileSync(ruta, texto.replace(de, () => a))
    const { probar } = (await import(pathToFileURL(join(copia, 'test', 'simulador.ts')).href)) as typeof import('./simulador.ts')
    const alAzar = (desde: number, cuantas: number): string | null => { try { return probar(desde, cuantas, undefined, false) } catch (e) { return `Error: ${(e as Error).message}` } }
    let visto = alAzar(1, 60)
    if (visto) azar++
    else if ((visto = aMano(copia))) mano++
    else if ((visto = alAzar(61, 500))) azar++
    if (!visto) vivas++
    console.log(`${visto ? '✓' : '✗ NO LO NOTA'}  sin «${regla}»${visto ? `  →  ${visto.split('\n')[0]!.slice(0, 170)}` : ''}`)
  } finally { rmSync(copia, { recursive: true }) }
}
console.log(`\n${azar} las ve el azar, ${mano} las contadas a mano, ${vivas} nadie`)
process.exitCode = vivas ? 1 : 0
