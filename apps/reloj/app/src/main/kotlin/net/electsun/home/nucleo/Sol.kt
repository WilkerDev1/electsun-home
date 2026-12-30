package net.electsun.home.nucleo

import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.tan

private const val G = PI / 180
/** Santo Domingo, mientras no se sepa dónde está la casa. */
const val LATITUD = 18.48
const val LONGITUD = -69.93

/** Altura del sol en grados. La misma cuenta que `packages/sol` (Meeus, precisión reducida). */
fun alturaSol(ms: Long, latitud: Double = LATITUD, longitud: Double = LONGITUD): Double {
    val jd = ms / 86_400_000.0 + 2440587.5
    val t = (jd + 69 / 86400.0 - 2451545) / 36525
    val l = 280.46646 + t * (36000.76983 + t * 0.0003032)
    val m = (357.52911 + t * (35999.05029 - 0.0001537 * t)) * G
    val c = sin(m) * (1.914602 - t * 0.004817) + sin(2 * m) * 0.019993 + sin(3 * m) * 0.000289
    val omega = (125.04 - 1934.136 * t) * G
    val lambda = (l + c - 0.00569 - 0.00478 * sin(omega)) * G
    val eps = (23.439291 - 0.0130042 * t + 0.00256 * cos(omega)) * G
    val ra = atan2(cos(eps) * sin(lambda), cos(lambda))
    val dec = asin(sin(eps) * sin(lambda))
    val h = (280.46061837 + 360.98564736629 * (jd - 2451545) + longitud) * G - ra
    val f = latitud * G
    return asin((sin(f) * sin(dec) + cos(f) * cos(dec) * cos(h)).coerceIn(-1.0, 1.0)) / G
}

/** Hora decimal a la que sale y se pone, contando desde la medianoche local. */
fun saleYPone(medianoche: Long, latitud: Double = LATITUD, longitud: Double = LONGITUD): Pair<Double, Double> {
    fun alt(min: Int) = alturaSol(medianoche + min * 60_000L, latitud, longitud) + 0.833
    var sale = -1; var pone = -1
    for (m in 0 until 1440 step 2) { val a = alt(m) > 0; val b = alt(m + 2) > 0; if (!a && b && sale < 0) sale = m + 1; if (a && !b) pone = m + 1 }
    return if (sale in 0..<pone) sale / 60.0 to pone / 60.0 else 6.5 to 18.5
}

/** Qué parte de la luna se ve iluminada (0 a 1) y si va creciendo. */
fun luna(ms: Long): Pair<Double, Boolean> { val f = (((ms / 86_400_000.0 - 10962.76) / 29.530588853) % 1 + 1) % 1; return (1 - cos(2 * PI * f)) / 2 to (f < 0.5) }
