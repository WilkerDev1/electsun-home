package net.electsun.home.nucleo

import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

fun mezcla(a: Float, b: Float, k: Float) = a + (b - a) * k
/** De 0 a 1 mientras `x` va de `a` a `b`, sin esquinas al empezar ni al acabar. */
fun tramo(x: Float, a: Float, b: Float): Float { val k = ((x - a) / (b - a)).coerceIn(0f, 1f); return k * k * (3 - 2 * k) }
fun suave(x: Float) = tramo(x, 0f, 1f)

/** Una forma redonda, contada como su radio en cada medio grado. Así dos formas cualesquiera se mezclan sin emparejar puntas. */
class Contorno(val r: FloatArray) {
    /** El radio a ese ángulo de reloj, en grados. */
    fun en(ang: Float): Float { val x = (((ang % 360f) + 360f) % 360f) * PASOS / 360f; val i = x.toInt() % PASOS; val f = x - x.toInt(); return r[i] + (r[(i + 1) % PASOS] - r[i]) * f }
    companion object {
        const val PASOS = 720
        val circulo = Contorno(FloatArray(PASOS) { 1f })
        /** De los puntos de su borde (x, y, x, y…), con el centro en 0 y seguidos. */
        fun de(p: FloatArray): Contorno {
            val n = p.size / 2; val r = FloatArray(PASOS) { Float.NaN }
            fun ang(i: Int) = ((Math.toDegrees(atan2(p[2 * i], -p[2 * i + 1]).toDouble()) + 360) % 360).toFloat()
            fun rad(i: Int) = sqrt(p[2 * i] * p[2 * i] + p[2 * i + 1] * p[2 * i + 1])
            for (i in 0 until n) {
                val j = (i + 1) % n; val a = ang(i); var d = ang(j) - a; if (d > 180) d -= 360; if (d < -180) d += 360; val ra = rad(i); val rb = rad(j)
                val lo = minOf(a, a + d) * PASOS / 360; val hi = maxOf(a, a + d) * PASOS / 360
                var x = kotlin.math.ceil(lo).toInt(); while (x <= hi) { val k = if (d == 0f) 0f else (x * 360f / PASOS - a) / d; r[Math.floorMod(x, PASOS)] = ra + (rb - ra) * k; x++ }
            }
            for (i in r.indices) if (r[i].isNaN()) r[i] = r.firstOrNull { !it.isNaN() } ?: 1f
            return Contorno(r)
        }
    }
}

/**
 * Cualquier pieza vista como una cinta: un borde de fuera y otro de dentro, con los mismos puntos en cada uno. Un sol, un trozo de anillo, un cerro
 * o una barra son la misma cinta en otro sitio: por eso una se vuelve la otra sin retorcerse.
 */
class Banda {
    /** Fuera x, y…; después, dentro x, y… */ val v = FloatArray(4 * N)
    private fun pon(i: Int, fx: Float, fy: Float, dx: Float, dy: Float) { v[2 * i] = fx; v[2 * i + 1] = fy; v[2 * (N + i)] = dx; v[2 * (N + i) + 1] = dy }

    /** Un astro: `forma` camino de `otra` (`k`), girado. `mira`: hacia dónde cae su borde de fuera. */
    fun astro(cx: Float, cy: Float, radio: Float, forma: Contorno, otra: Contorno, k: Float, giro: Float, mira: Float): Banda {
        for (i in 0 until N) {
            val g = 180f * i / (N - 1); val a = mira - 90 + g; val b = mira - 90 - g
            val ra = radio * mezcla(forma.en(a - giro), otra.en(a - giro), k); val rb = radio * mezcla(forma.en(b - giro), otra.en(b - giro), k)
            pon(i, cx + xDe(a, ra), cy + yDe(a, ra), cx + xDe(b, rb), cy + yDe(b, rb))
        }
        return this
    }
    /** Un trozo de anillo alrededor de `mira`, con las esquinas redondas. */
    fun anillo(cx: Float, cy: Float, r0: Float, r1: Float, mira: Float, medio: Float, e1: Float, e0: Float): Banda {
        for (i in 0 until N) {
            val a = mira - medio + 2 * medio * i / (N - 1); val g = (minOf(i, N - 1 - i).toFloat() / (N - 1) * 2 * medio * PI / 180).toFloat()
            fun come(d: Float, e: Float) = if (d >= e) 0f else e - sqrt(e * e - (e - d) * (e - d))
            val f = r1 - come(g * r1, e1); val d = r0 + come(g * r0, e0); pon(i, cx + xDe(a, f), cy + yDe(a, f), cx + xDe(a, d), cy + yDe(a, d))
        }
        return this
    }
    /** Un cerro: a cada `x`, su altura sobre el suelo. */
    fun cerro(x0: Float, x1: Float, suelo: Float, y: (Float) -> Float): Banda { for (i in 0 until N) { val k = i / (N - 1f); val x = mezcla(x0, x1, k); pon(i, x, y(k), x, suelo) }; return this }
    /** Un trapecio: de `a0` a `a1` por arriba, de `b0` a `b1` por abajo. */
    fun mesa(a0: Float, a1: Float, y0: Float, b0: Float, b1: Float, y1: Float): Banda { for (i in 0 until N) { val k = i / (N - 1f); pon(i, mezcla(a0, a1, k), y0, mezcla(b0, b1, k), y1) }; return this }
    /** Una barra de pie, con las cuatro esquinas redondas. */
    fun barra(x: Float, y: Float, ancho: Float, alto: Float, e: Float): Banda {
        val q = minOf(e, ancho / 2, alto / 2)
        // La mitad de los puntos, en las esquinas: es donde hacen falta.
        for (i in 0 until N) {
            val k = i / (N - 1f); val dx = if (k < 0.25f) q * (1 - cos(k * 4 * PI / 2)).toFloat() else if (k > 0.75f) ancho - q * (1 - cos((1 - k) * 4 * PI / 2)).toFloat() else q + (ancho - 2 * q) * (k - 0.25f) * 2
            val borde = minOf(dx, ancho - dx); val c = if (borde >= q) 0f else q - sqrt((q * q - (q - borde) * (q - borde)).coerceAtLeast(0f)); pon(i, x + dx, y + c, x + dx, y + alto - c)
        }
        return this
    }
    fun igualA(o: Banda) { o.v.copyInto(v) }
    companion object { const val N = 96 }
}

/** Lo que gira una esquina de radio `e` en el borde de fuera y en el de dentro, en grados. */
fun giroEsquina(e: Float, r: Float) = Math.toDegrees(asin((e / r).toDouble().coerceIn(0.0, 1.0))).toFloat()
