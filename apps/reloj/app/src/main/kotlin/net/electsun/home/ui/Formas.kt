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
fun RoundedPolygon.trazo(): Path = Path().also { p -> p.asAndroidPath().set(toPath()) }

/** Para recortar un componente con una de estas formas. */
class ConForma(f: RoundedPolygon) : Shape {
    private val p = f.trazo()
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val m = Matrix(); m.translate(size.width / 2, size.height / 2); m.scale(size.width / 2, size.height / 2)
        return Outline.Generic(Path().also { it.addPath(p); it.transform(m) })
    }
}
