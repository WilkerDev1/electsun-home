package net.electsun.home.nucleo

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt

/** Ángulos en grados, como un reloj: 0 arriba, creciendo hacia la derecha. */
fun xDe(ang: Float, r: Float) = (sin(ang * PI / 180) * r).toFloat()
fun yDe(ang: Float, r: Float) = (-cos(ang * PI / 180) * r).toFloat()
/** El de Canvas empieza a las tres. */
fun aCanvas(ang: Float) = ang - 90f

/** Medio ancho libre a la altura `y` (desde el centro) dentro de un círculo de radio `r`. */
fun medioAncho(y: Float, r: Float) = sqrt(max(0f, r * r - y * y))

/** Tramos seguidos con dato, [desde, hasta). Lo de en medio es un hueco y se dibuja como hueco. */
fun tramos(v: FloatArray, hasta: Int = v.size): List<IntRange> {
    val r = ArrayList<IntRange>(); var i = 0
    while (i < hasta) { if (v[i].isNaN()) { i++; continue }; val a = i; while (i < hasta && !v[i].isNaN()) i++; r += a until i }
    return r
}
fun tramos(v: BooleanArray, hasta: Int = v.size): List<IntRange> = tramos(FloatArray(v.size) { if (v[it]) 1f else Float.NaN }, hasta)

/** A qué altura queda el agua para llenar `parte` del ÁREA de un círculo: 0 abajo, 1 arriba, en radios desde el centro (−1 a 1). */
fun nivelCirculo(parte: Float): Float {
    val p = parte.coerceIn(0f, 1f).toDouble(); var a = -1.0; var b = 1.0
    // Área bajo la cuerda a la altura h, entre la del círculo.
    repeat(30) { val h = (a + b) / 2; val area = 0.5 + (h * sqrt(1 - h * h) + kotlin.math.asin(h)) / PI; if (area < p) a = h else b = h }
    return ((a + b) / 2).toFloat()
}

/** El bisel da muchos píxeles por muesca o uno por muesca, según el reloj: se juntan hasta un paso entero. */
class Muescas(private val porPaso: Float) {
    private var resto = 0f; private var ultima = 0L
    fun gira(px: Float, ms: Long): Int {
        if (ms - ultima > 350 || (resto != 0f && (resto > 0) != (px > 0))) resto = 0f
        ultima = ms; resto += px
        val n = (resto / porPaso).toInt(); resto -= n * porPaso; return n
    }
}
