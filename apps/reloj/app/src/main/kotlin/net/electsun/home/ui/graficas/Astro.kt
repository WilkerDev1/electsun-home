package net.electsun.home.ui.graficas

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import net.electsun.home.ui.C
import net.electsun.home.ui.Formas
import net.electsun.home.ui.Muelle
import net.electsun.home.ui.Transforma
import net.electsun.home.ui.haciaF
import net.electsun.home.ui.segundos

/** Qué manda en el centro. */
enum class Cual { Sol, Luna, Bateria, Oscuro, Mudo }

/**
 * El astro del inicio. El sol se abre de círculo a galleta de 12 con la potencia y gira más deprisa cuanto más da. De noche es la luna; en un apagón, la batería; sin datos, un círculo de puntos.
 */
@Composable fun Astro(cual: Cual, parte: Float, luna: Pair<Double, Boolean>, cx: Float, cy: Float, radio: Float, se_ve: Boolean, modifier: Modifier = Modifier) {
    val p by haciaF(parte.coerceIn(0f, 1f)); val esSol by haciaF(if (cual == Cual.Sol) 1f else 0f, Muelle.normal())
    val t = segundos(se_ve && cual == Cual.Sol && parte > 0.02f)
    val sol = remember { Transforma(Formas.circulo, Formas.galleta12) }; val bat = remember { Transforma(Formas.circulo, Formas.galleta4) }; val roto = remember { Transforma(Formas.circulo, Formas.estallido) }
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val c = Offset(cx * u, cy * u); val R = radio * u
        val oro = Brush.radialGradient(0f to Color(0xFFFFD27F), 0.62f to C.sol, 1f to Color(0xFFF28C1E), center = Offset(-0.25f, -0.3f), radius = 1.55f)
        val halo = Brush.radialGradient(0f to C.sol.copy(alpha = 0.55f), 0.45f to C.sol.copy(alpha = 0.20f), 1f to Color.Transparent, center = c, radius = R * 1.95f)
        val plata = Brush.radialGradient(0f to Color(0xFFFFFFFF), 0.7f to C.luna, 1f to Color(0xFFA9BEE8), center = Offset(-0.25f, -0.3f), radius = 1.5f)
        val haloL = Brush.radialGradient(0.4f to C.luna.copy(alpha = 0.26f), 1f to Color.Transparent, center = c, radius = R * 1.8f)
        val agua = Brush.linearGradient(listOf(C.bateriaTrazo, Color(0xFF1E8FCB)), Offset(0f, -1f), Offset(0f, 1f))
        val disco = Path().apply { addOval(Rect(Offset.Zero, 1f)) }
        val trazos = Stroke(1.6f * u, pathEffect = PathEffect.dashPathEffect(floatArrayOf(0.1f, 5.6f * u)), cap = androidx.compose.ui.graphics.StrokeCap.Round)
        onDrawBehind {
            when (cual) {
                Cual.Sol, Cual.Luna -> {
                    if (cual == Cual.Sol) drawCircle(halo, R * 1.95f, c, 0.35f + 0.65f * p) else drawCircle(haloL, R * 1.8f, c)
                    val k = if (cual == Cual.Sol) (0.25f + 0.75f * p) * esSol else 0f
                    withTransform({ translate(c.x, c.y); rotate(t() * (3 + 15 * p), Offset.Zero); scale(R, R, Offset.Zero) }) { drawPath(sol.en(k.coerceIn(0f, 1.1f)), if (cual == Cual.Sol) oro else plata) }
                    if (cual == Cual.Luna) withTransform({ translate(c.x, c.y); scale(R, R, Offset.Zero) }) {
                        clipPath(disco) {
                            // Los mares, y la sombra de la fase por su lado.
                            for ((x, y, r) in mares) drawCircle(Color(0xFF8FA8DA), r, Offset(x, y), 0.28f)
                            val s = (luna.first * 2.3f).toFloat() * (if (luna.second) -1 else 1); drawCircle(Color(0xFF6F87BE), 1.12f, Offset(s, 0f), 0.42f, blendMode = BlendMode.Multiply)
                        }
                    }
                }
                Cual.Bateria -> {
                    drawCircle(Brush.radialGradient(0.3f to C.bateria.copy(alpha = 0.35f), 1f to Color.Transparent, center = c, radius = R * 1.8f), R * 1.8f, c)
                    withTransform({ translate(c.x, c.y); scale(R * 1.04f, R * 1.04f, Offset.Zero) }) { drawPath(bat.en(1f), agua) }
                }
                Cual.Oscuro -> withTransform({ translate(c.x, c.y); scale(R, R, Offset.Zero) }) { drawPath(roto.en(1f), Color(0xFF2A0D0C)); drawPath(roto.en(1f), C.fallaViva, style = Stroke(2.2f * u / R)) }
                Cual.Mudo -> drawCircle(C.tinta2, R, c, 0.75f, trazos)
            }
        }
    })
}
private val mares = listOf(Triple(-0.45f, -0.35f, 0.3f), Triple(0.35f, -0.5f, 0.17f), Triple(0.5f, 0.25f, 0.26f), Triple(-0.3f, 0.5f, 0.2f), Triple(-0.75f, 0.2f, 0.12f), Triple(0.1f, 0.85f, 0.14f))
