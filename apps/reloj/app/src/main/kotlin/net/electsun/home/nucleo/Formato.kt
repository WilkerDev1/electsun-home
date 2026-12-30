package net.electsun.home.nucleo

import java.util.Locale
import net.electsun.home.datos.Dato
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.roundToInt

const val NADA = "—"
/** Por debajo de esto, la potencia es ruido del aparato. */
const val RUIDO_W = 50.0

/** es-DO: coma de miles y punto decimal. */
fun numero(v: Double?, decimales: Int): String {
    if (v == null || !v.isFinite()) return NADA
    val t = String.format(Locale.US, "%,.${decimales}f", v)
    return if (t.trimStart('-').all { it == '0' || it == '.' || it == ',' }) t.trimStart('-') else t
}
private fun justo(v: Double, menos: Double = 9.95) = if (abs(v) < menos) 1 else 0
/** Potencia en kW desde W, sin signo (el sentido se dice con palabras): «4.8», «12.4», «412». */
fun kw(w: Double?): String { val k = w?.let { abs(it) / 1000 } ?: return NADA; return numero(k, justo(k, 99.95)) }
/** Energía en kWh: «18.4», «1,240». */
fun kwh(v: Double?): String { val k = v?.let(::abs) ?: return NADA; return numero(k, justo(k, 99.95)) }
/** Lo mismo, con «≈» si sale de una cuenta y no de un contador. */
fun kwh(v: Double?, casi: Boolean?): String = if (v != null && casi == true) "≈${kwh(v)}" else kwh(v)
fun kw(w: Double?, casi: Boolean): String = if (w != null && casi) "≈${kw(w)}" else kw(w)
fun kwhDe(d: Dato?): String = kwh(d?.valor, d?.aproximado)
fun pct(v: Double?): String = v?.let { it.roundToInt().toString() } ?: NADA
/** Una parte de 0 a 1, en %: 99.6 % no es 100. */
fun parte(v: Double?): String = v?.let { val p = it * 100; (if (p > 99 && p < 100) 99 else if (p > 0 && p < 1) 1 else p.roundToInt()).toString() } ?: NADA

/** Cuánto dura: «menos de 1 min», «40 min», «1 h 5», «6 h», «2 días». */
fun duracion(min: Int): String = when {
    min < 1 -> "menos de 1 min"
    min < 60 -> "$min min"
    min < 48 * 60 -> "${min / 60} h${if (min % 60 > 0) " ${min % 60}" else ""}"
    else -> "${min / 1440} días"
}
/** Lo que aguanta la batería. Una estimación no va al minuto: de cinco en cinco, y de diez horas en adelante, en horas. */
fun autonomia(min: Int): String = when {
    min < 60 -> duracion(if (min < 10) min else min / 5 * 5)
    min < 600 -> duracion(min / 10 * 10)
    min < 48 * 60 -> "${floor(min / 60.0).toInt()} h"
    else -> "${min / 1440} días"
}

/** Cómo estuvo la calle esos días. Solo cuentan los leídos: sin lecturas no se sabe si hubo cortes. */
fun sinCortes(dias: Int, leidos: Int, cortes: Int, min: Int): String = when {
    cortes > 0 -> "${duracion(min)} sin luz en $dias días"
    leidos == 0 -> "Cortes: sin lecturas"
    leidos < dias -> "Sin cortes en $leidos de $dias días"
    else -> "$dias días sin cortes"
}

/** La batería con su palabra: el signo se dice, no se escribe. Positiva entrega. */
fun sentidoBateria(w: Double?, estado: String? = null): String = when {
    w == null -> when (estado) { "cargando" -> "cargando"; "en_uso" -> "en uso"; "en_reposo" -> "en reposo"; else -> NADA }
    w > RUIDO_W -> "en uso"
    w < -RUIDO_W -> "cargando"
    else -> "en reposo"
}
/** La calle con su palabra. Positiva compra. */
fun sentidoCalle(w: Double?): String = when { w == null -> NADA; w > RUIDO_W -> "comprando"; w < -RUIDO_W -> "mandando"; else -> "sin uso" }
