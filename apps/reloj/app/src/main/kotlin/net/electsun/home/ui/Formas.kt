package net.electsun.home.ui

import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.graphics.shapes.CornerRounding
import androidx.graphics.shapes.Morph
import androidx.graphics.shapes.RoundedPolygon
import androidx.graphics.shapes.circle
import androidx.graphics.shapes.rectangle
import androidx.graphics.shapes.star
import androidx.graphics.shapes.toPath
import androidx.compose.ui.geometry.Size
import net.electsun.home.nucleo.Contorno
import net.electsun.home.nucleo.mezcla
import net.electsun.home.nucleo.xDe
import net.electsun.home.nucleo.yDe
import kotlin.math.cos
import kotlin.math.sin

/** Las formas de Material 3 Expressive con el significado de `sistema.md`. Centro en 0, radio 1. */
object Formas {
    val circulo = RoundedPolygon.circle(12)
    /** El sol. */ val galleta12 = RoundedPolygon.star(12, innerRadius = 0.8f, rounding = CornerRounding(0.5f), innerRounding = CornerRounding(0.5f))
    val soleada = RoundedPolygon.star(8, innerRadius = 0.8f, rounding = CornerRounding(0.15f), innerRounding = CornerRounding(0.15f))
    /** La batería. */ val cuadrado = RoundedPolygon.rectangle(1.7f, 1.7f, CornerRounding(0.5f))
    val galleta4 = RoundedPolygon.star(4, innerRadius = 0.78f, rounding = CornerRounding(0.42f), innerRounding = CornerRounding(0.5f))
    /** La casa. */ val pentagono = RoundedPolygon(5, rounding = CornerRounding(0.34f)).giro(-18.0)
    /** La calle. */ val gema = RoundedPolygon(6, rounding = CornerRounding(0.3f)).giro(30.0)
    /** Falla. */ val estallido = RoundedPolygon.star(10, innerRadius = 0.72f, rounding = CornerRounding(0.06f), innerRounding = CornerRounding(0.06f))
    private fun RoundedPolygon.giro(g: Double): RoundedPolygon { val c = cos(Math.toRadians(g)).toFloat(); val s = sin(Math.toRadians(g)).toFloat(); return transformed { x, y -> androidx.graphics.shapes.TransformResult(x * c - y * s, x * s + y * c) } }
}

/** Una forma camino de otra. Guarda su trazo para no pedir memoria al dibujar. */
class Transforma(a: RoundedPolygon, b: RoundedPolygon) {
    private val m = Morph(a, b); private val p = Path(); private var hecho = Float.NaN
    fun en(k: Float): Path { if (k != hecho) { p.rewind(); m.toPath(k, p.asAndroidPath()); hecho = k }; return p }
}
/** El borde, contado como radios: para mezclarla con lo que no es una forma de estas. */
fun RoundedPolygon.contorno(): Contorno {
    val c = cubics; val n = 16; val p = FloatArray(c.size * n * 2); var j = 0
    for (q in c) for (i in 0 until n) { val t = i / n.toFloat(); val r = 1 - t; val a = r * r * r; val b = 3 * r * r * t; val d = 3 * r * t * t; val e = t * t * t
        p[j++] = a * q.anchor0X + b * q.control0X + d * q.control1X + e * q.anchor1X; p[j++] = a * q.anchor0Y + b * q.control0Y + d * q.control1Y + e * q.anchor1Y }
    return Contorno.de(p)
}
/** Los contornos de quien ocupa el centro de la portada. */
object Contornos { val galleta12 = Formas.galleta12.contorno(); val galleta4 = Formas.galleta4.contorno(); val estallido = Formas.estallido.contorno() }
/** El trazo de una mezcla de dos contornos, con radio 1 y el centro en 0. `ka` y `kb`: lo abierto que está cada uno desde el círculo. */
fun Path.contorno(a: Contorno, ka: Float, b: Contorno, kb: Float, k: Float): Path {
    val p = asAndroidPath(); p.rewind(); val n = 240
    for (i in 0..n) { val g = i * 360f / n; val r = mezcla(1 + (a.en(g) - 1) * ka, 1 + (b.en(g) - 1) * kb, k); if (i == 0) p.moveTo(xDe(g, r), yDe(g, r)) else p.lineTo(xDe(g, r), yDe(g, r)) }
    p.close(); return this
}
fun RoundedPolygon.trazo(): Path = Path().also { p -> p.asAndroidPath().set(toPath()) }

/** Para recortar un componente con una de estas formas. */
class ConForma(f: RoundedPolygon) : Shape {
    private val p = f.trazo()
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val m = Matrix(); m.translate(size.width / 2, size.height / 2); m.scale(size.width / 2, size.height / 2)
        return Outline.Generic(Path().also { it.addPath(p); it.transform(m) })
    }
}
