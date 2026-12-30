package net.electsun.home.ui.graficas

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import net.electsun.home.nucleo.Banda
import net.electsun.home.nucleo.Contorno
import net.electsun.home.nucleo.tramo
import net.electsun.home.nucleo.xDe
import net.electsun.home.nucleo.yDe
import net.electsun.home.ui.*
import kotlin.math.PI
import kotlin.math.sin

/**
 * Abrir en frío: las tres celdas del icono de arranque se vuelven la portada. La del sol crece hasta ser el astro mientras amanece debajo, y la de la
 * batería baja al borde, donde empieza su arco. No espera a los datos. Vive hasta que la portada tiene qué enseñar.
 */
@Stable class Estreno(val altura: Float) {
    val k = Animatable(0f)
    /** Lo que mide el icono del sistema, en dp: se le pregunta a él, para empezar justo encima. */ var logo by mutableFloatStateOf(58.5f)
    /** El icono del sistema ya se quitó. */ var anda by mutableStateOf(false)
    /** Tapa todo hasta que la portada, que dibuja lo mismo, está puesta. */ var tapa by mutableStateOf(true)
    /** No hay portada a la que llegar (lista, entrada, sin datos): se va. */ var sobra by mutableStateOf(false)
    val cual = if (altura > 4) Cual.Sol else Cual.Luna
}
val LocalEstreno = compositionLocalOf<Estreno?> { null }
/** Quién nació al abrir: si los datos dicen que manda otro, sale de él. */
val LocalNacido = compositionLocalOf<Cual?> { null }
/** Lo abierto que queda el sol al nacer, sin saber aún lo que da. */
const val PUNTAS_AL_NACER = 0.6f

private class Celda(d: String, val cx: Float, val cy: Float) {
    val trazo = PathParser().parsePathString(d).toPath()
    val contorno: Contorno = PathMeasure().let { m -> m.setPath(trazo, true); val n = 360; Contorno.de(FloatArray(2 * n).also { p -> for (i in 0 until n) { val o = m.getPosition(m.length * i / n); p[2 * i] = o.x - cx; p[2 * i + 1] = o.y - cy } }) }
}
/** Las tres del logotipo (`simbolo.xml`), en centésimos de su lado. */
private val celdas by lazy { listOf(
    Celda("M89.616 21.44A4.8 4.8 0 0 1 86.736 28.96L9.552 45.36A4.8 4.8 0 0 1 3.856 39.664A48 48 0 0 1 89.616 21.44Z", 47f, 25f),
    Celda("M2.8 58.864A4.8 4.8 0 0 1 6.608 54.16L33.808 48.384A4.8 4.8 0 0 1 39.6 53.088V92.272A4.8 4.8 0 0 1 33.888 96.976A38.4 38.4 0 0 1 2.8 59.28Z", 24f, 70f),
    Celda("M47.6 68.88A4.8 4.8 0 0 1 52.4 64.08H92.592A4.8 4.8 0 0 1 97.2 70.256A38.4 38.4 0 0 1 60.4 97.68H52.4A4.8 4.8 0 0 1 47.6 92.88Z", 70f, 79f),
) }

@Composable fun Arranque(e: Estreno, conBateria: Boolean = true) {
    val trazo = remember { Path() }; val lado = with(LocalDensity.current) { e.logo.dp.toPx() }
    Cielo(e.altura, nace = { e.k.value })
    Spacer(Modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val s = lado / 100; val ox = size.width / 2 - 50 * s; val oy = size.height / 2 - 50 * s; val (sol, casa, bat) = celdas
        fun donde(c: Celda, mira: Float) = Banda().astro(ox + c.cx * s, oy + c.cy * s, s, c.contorno, c.contorno, 0f, 0f, mira)
        val sol0 = donde(sol, 0f); val sol1 = Banda().astro(ASTRO_X * u, ASTRO_Y * u, ASTRO_R * u, Contorno.circulo, Contornos.galleta12, if (e.cual == Cual.Sol) PUNTAS_AL_NACER else 0f, 0f, 0f)
        // La gota de la que sale el arco: su primer grado, con la punta redonda.
        val mira = 180 + ARCO_MEDIO; val r = (ARCO_R - ARCO_GRUESO / 2) * u; val bat0 = donde(bat, mira)
        val bat1 = Banda().astro(size.width / 2 + xDe(mira, r), size.height / 2 + yDe(mira, r), ARCO_GRUESO / 2 * u, Contorno.circulo, Contorno.circulo, 0f, 0f, mira); val tinta = tinteAstro(e.cual, u); val c = Offset(ASTRO_X * u, ASTRO_Y * u); val halo = haloAstro(e.cual, c, ASTRO_R * u); val luz = if (e.cual == Cual.Sol) 0.35f + 0.65f * (PUNTAS_AL_NACER - 0.25f) / 0.75f else 1f
        onDrawBehind {
            val k = e.k.value; val v = k.coerceIn(0f, 1f)
            drawCircle(halo, ASTRO_R * u * (if (e.cual == Cual.Sol) 1.95f else 1.8f), c, luz * tramo(v, 0.3f, 1f))
            // Coge impulso desde el horizonte: primero baja un poco y luego sube a su sitio.
            withTransform({ translate(0f, 30 * u * sin(v * PI.toFloat()) * (1 - v)) }) { trazo.mezcla(sol0, sol1, k); drawPath(trazo, C.sol); drawPath(trazo, tinta, tramo(v, 0.05f, 0.7f)) }
            if (v < 0.7f) withTransform({ translate(ox, oy + 34 * u * v); scale(s, s, Offset.Zero); val x = 1 - 0.45f * v; scale(x, x, Offset(casa.cx, casa.cy)) }) { drawPath(casa.trazo, Color.White, 1 - tramo(v, 0.1f, 0.65f)) }
            val queda = if (conBateria) 1f else 1 - tramo(v, 0.3f, 0.9f)
            if (queda > 0f) { trazo.mezcla(bat0, bat1, tramo(k, 0f, 1f)); drawPath(trazo, lerp(Color(0xFF31B6EF), Color(0xFF1C86C4), v), queda) }
        }
    })
}
