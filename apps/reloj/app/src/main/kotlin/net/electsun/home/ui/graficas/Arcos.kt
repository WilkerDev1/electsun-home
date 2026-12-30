package net.electsun.home.ui.graficas

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import net.electsun.home.nucleo.aCanvas
import net.electsun.home.nucleo.xDe
import net.electsun.home.nucleo.yDe
import net.electsun.home.ui.C
import net.electsun.home.ui.entrada
import net.electsun.home.ui.haciaF

fun DrawScope.arco(color: Color, desde: Float, barre: Float, r: Float, grueso: Float, punta: StrokeCap = StrokeCap.Round, alpha: Float = 1f) =
    drawArc(color, aCanvas(desde), barre, false, Offset(center.x - r, center.y - r), Size(2 * r, 2 * r), alpha, Stroke(grueso, cap = punta))
fun DrawScope.arco(b: Brush, desde: Float, barre: Float, r: Float, grueso: Float, punta: StrokeCap = StrokeCap.Round, alpha: Float = 1f) =
    drawArc(b, aCanvas(desde), barre, false, Offset(center.x - r, center.y - r), Size(2 * r, 2 * r), alpha, Stroke(grueso, cap = punta))
/** Un punto a ese ángulo y radio, desde el centro. */
fun DrawScope.punto(ang: Float, r: Float) = Offset(center.x + xDe(ang, r), center.y + yDe(ang, r))

private const val MEDIO = 41f
/** Lo que guarda la batería, abrazando el pie de la esfera. La muesca es la reserva. */
@Composable fun ArcoBateria(soc: Double?, reserva: Double?, modifier: Modifier = Modifier) {
    val k = entrada(soc != null); val carga by haciaF(((soc ?: 0.0) / 100).toFloat())
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val g = 7.5f * u; val r = 120 * u - g / 2 - 2f * u; val agua = Brush.horizontalGradient(listOf(Color(0xFF1C86C4), C.bateria, C.bateriaTrazo), 40 * u, 200 * u)
        onDrawBehind {
            arco(C.bateria, 180 + MEDIO, -2 * MEDIO, r, g, alpha = 0.22f)
            if (soc != null) arco(agua, 180 + MEDIO, -2 * MEDIO * (carga * k()).coerceIn(0.01f, 1f), r, g)
            if (reserva != null && reserva > 1) { val a = 180 + MEDIO - 2 * MEDIO * (reserva / 100).toFloat(); drawLine(C.negro, punto(a, r - g / 2), punto(a, r + g / 2), 1.6f * u) }
        }
    })
}
