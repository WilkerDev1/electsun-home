package net.electsun.home.nucleo

import net.electsun.home.datos.Casa
import net.electsun.home.datos.StringsDia
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max

/** Desde aquí un string va claramente por debajo de sus iguales: lo mismo que la app del teléfono da por malo. */
const val MUY_POR_DEBAJO = -0.15f
/** Un string hoy: lo que dio en cada hora, en W, y cuánto se aparta de sus iguales. Lo que no se leyó es NaN. */
class CurvaString(val numero: String, val nombre: String, val w: FloatArray, val aparta: FloatArray, /** En todo el día. */ val apartaHoy: Float) {
    fun flojo(i: Int) = aparta[i] <= MUY_POR_DEBAJO
}
/** Las horas de luz de hoy, de `desde` a `hasta`, y lo leído hasta ahora: `horas` dice cuándo empieza cada una. */
class StringsHoy(val horas: FloatArray, val desde: Float, val hasta: Float, val curvas: List<CurvaString>) {
    val tope = max(300f, curvas.maxOf { c -> c.w.maxOf { if (it.isNaN()) 0f else it } })
    /** Dónde se abre: en la última hora, o en la de más sol si ya no dan nada. */
    val abre: Int = horas.indices.maxByOrNull { i -> curvas.sumOf { c -> c.w[i].let { if (it.isNaN()) 0.0 else it.toDouble() } } }!!.let { mejor -> if (curvas.any { it.w.last() > tope * 0.05f }) horas.lastIndex else mejor }
    /** El que conviene mirar primero: el que peor va o, si van parejos, el primero. */ val peor = curvas.indices.minByOrNull { i -> curvas[i].apartaHoy.let { if (it.isNaN() || it > MUY_POR_DEBAJO) 0f else it } } ?: 0
}

/** Las curvas en el mismo orden que las mesas ([mesas]), cruzadas por su entrada del inversor. Nulo si no hay nada que dibujar. */
fun stringsHoy(s: StringsDia, mesas: List<Entrada>, z: ZoneId, sale: Double, pone: Double): StringsHoy? {
    val h = s.ts.map { t -> msDe(t)?.let { horaDe(it, z) } ?: return null }; val luz = h.indices.filter { h[it] + 1 > sale && h[it] < pone }
    val ultima = luz.lastOrNull { i -> s.entradas.any { it.potenciaW.getOrNull(i) != null } } ?: return null; val van = luz.filter { it <= ultima }
    val orden = if (mesas.isEmpty()) s.entradas else mesas.map { m -> s.entradas.firstOrNull { it.mppt == m.mppt && (it.inversorId == null || m.inversorId == null || it.inversorId == m.inversorId) } ?: return null }
    fun f(v: List<Double?>) = FloatArray(van.size) { v.getOrNull(van[it])?.toFloat() ?: Float.NaN }
    return StringsHoy(FloatArray(van.size) { h[van[it]].toFloat() }, floor(h[luz.first()]).toFloat(), ceil(h[luz.last()] + 1).toFloat().coerceAtMost(24f), orden.mapIndexed { i, e -> CurvaString(numeroDe(e.nombre, i), e.nombre, f(e.potenciaW), f(e.diferencia), e.diferenciaPeriodo.valor?.toFloat() ?: Float.NaN) })
}
private class Hecho(val s: StringsDia, val de: Any?, val sale: StringsHoy?)
@Volatile private var hechos: List<Hecho> = emptyList()
/** Los de un sistema ese día, si llegaron. Se pregunta varias veces mientras se dibuja, y a veces por dos días a la vez: se guardan los últimos. */
fun stringsDe(q: Casa, dia: LocalDate = q.hoy): StringsHoy? {
    val s = q.stringsEn(dia)?.takeIf { it.hayAlgo } ?: return null; val f = q.sistema; hechos.firstOrNull { it.s === s && it.de === f?.strings }?.let { return it.sale }
    val (sale, pone) = saleYPone(medianoche(dia, q.zona), f?.latitud ?: LATITUD, f?.longitud ?: LONGITUD)
    return stringsHoy(s, entradasDe(null, f), q.zona, sale, pone).also { hechos = (listOf(Hecho(s, f?.strings, it)) + hechos).take(4) }
}
/** El día que abren los paneles: hoy o, si hoy aún no han dado nada que dibujar, ayer. */
fun diaDeStrings(q: Casa): LocalDate? = listOf(q.hoy, q.hoy.minusDays(1)).firstOrNull { stringsDe(q, it) != null }
