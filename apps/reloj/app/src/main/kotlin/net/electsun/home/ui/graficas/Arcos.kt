package net.electsun.home.ui.graficas

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import net.electsun.home.Bloque
import net.electsun.home.nucleo.aCanvas
import net.electsun.home.nucleo.tramo
import net.electsun.home.nucleo.xDe
import net.electsun.home.nucleo.yDe
import net.electsun.home.ui.C
import net.electsun.home.ui.LocalPaso
import net.electsun.home.ui.LocalQuieto
import net.electsun.home.ui.Muelle
import net.electsun.home.ui.entrada
import net.electsun.home.ui.haciaF

fun DrawScope.arco(color: Color, desde: Float, barre: Float, r: Float, grueso: Float, punta: StrokeCap = StrokeCap.Round, alpha: Float = 1f) =
    drawArc(color, aCanvas(desde), barre, false, Offset(center.x - r, center.y - r), Size(2 * r, 2 * r), alpha, Stroke(grueso, cap = punta))
fun DrawScope.arco(b: Brush, desde: Float, barre: Float, r: Float, grueso: Float, punta: StrokeCap = StrokeCap.Round, alpha: Float = 1f) =
    drawArc(b, aCanvas(desde), barre, false, Offset(center.x - r, center.y - r), Size(2 * r, 2 * r), alpha, Stroke(grueso, cap = punta))
/** Un punto a ese ángulo y radio, desde el centro. */
fun DrawScope.punto(ang: Float, r: Float) = Offset(center.x + xDe(ang, r), center.y + yDe(ang, r))

const val ARCO_MEDIO = 41f; const val ARCO_GRUESO = 7.5f
/** El radio de fuera del arco, en doscientos cuarentavos. */ const val ARCO_R = 118f
/**
 * Lo que guarda la batería, abrazando el pie de la esfera. La muesca es la reserva. Cuando empieza a cargar, un brillo lo recorre una vez. [nace]: de 0
 * a 1 mientras se abre la app.
 */
@Composable fun ArcoBateria(soc: Double?, reserva: Double?, modifier: Modifier = Modifier, cargando: Boolean = false, viaja: Boolean = true, nace: (() -> Float)? = null) {
    val k = entrada(soc != null, Muelle.arco()); val carga by haciaF(((soc ?: 0.0) / 100).toFloat()); val paso = LocalPaso.current
    val brillo = remember { Animatable(1f) }; val quieto = LocalQuieto.current; var iba by remember { mutableStateOf(cargando) }
    LaunchedEffect(cargando) { if (cargando && !iba && !quieto) { brillo.snapTo(0f); brillo.animateTo(1f, Muelle.calmo()) }; iba = cargando }
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val g = ARCO_GRUESO * u; val r = ARCO_R * u - g / 2; val agua = Brush.horizontalGradient(listOf(Color(0xFF1C86C4), C.bateria, C.bateriaTrazo), 40 * u, 200 * u)
        val fino = Stroke(g, cap = StrokeCap.Round); val sitio = Offset(center().x - r, center().y - r); val caja = Size(2 * r, 2 * r); val inicio = aCanvas(180 + ARCO_MEDIO)
        onDrawBehind {
            // Al pasar al flujo, el arco se va por el borde hasta ser la celda de la batería: lo dibuja él.
            val t = paso.t; if (t < 0 && paso.sale == Bloque.Flujo && viaja) return@onDrawBehind
            val hay = (nace?.invoke()?.coerceIn(0f, 1f) ?: 1f) * (1 - tramo(kotlin.math.abs(t), 0f, 0.5f)); if (hay <= 0f) return@onDrawBehind
            drawArc(C.bateria, inicio, -2 * ARCO_MEDIO, false, sitio, caja, 0.22f * hay, fino)
            if (soc != null) { val lleno = 2 * ARCO_MEDIO * (carga * k()).coerceIn(0.01f, 1f); drawArc(agua, inicio, -lleno, false, sitio, caja, hay, fino)
                val b = brillo.value; if (b < 0.999f) { val a = 180 + ARCO_MEDIO - lleno * b.coerceIn(0f, 1f); drawArc(Color.White, aCanvas(a), minOf(14f, 180 + ARCO_MEDIO - a), false, sitio, caja, 0.75f * (1 - b).coerceIn(0f, 1f) * hay, fino) } }
            if (reserva != null && reserva > 1) { val a = 180 + ARCO_MEDIO - 2 * ARCO_MEDIO * (reserva / 100).toFloat(); drawLine(C.negro, punto(a, r - g / 2), punto(a, r + g / 2), 1.6f * u, alpha = hay) }
        }
    })
}
private fun androidx.compose.ui.draw.CacheDrawScope.center() = Offset(size.width / 2, size.height / 2)
