package net.electsun.home.ui.graficas

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.clipPath
import net.electsun.home.nucleo.medioAncho
import net.electsun.home.nucleo.nivelCirculo
import net.electsun.home.ui.C
import net.electsun.home.ui.Muelle
import net.electsun.home.ui.entrada
import net.electsun.home.ui.haciaF
import net.electsun.home.ui.segundos
import kotlin.math.PI
import kotlin.math.sin
import kotlin.random.Random

/**
 * La esfera entera es la batería: el agua llega a la altura que llena ese tanto por ciento del círculo. Al cargar suben burbujas; en uso, la ola
 * es más viva. Las marcas de los lados son la reserva. Lo que se escribe encima cambia de color justo donde lo cubre el agua.
 */
@Composable fun Tanque(soc: Double?, w: Double?, reserva: Double?, corre: Boolean, modifier: Modifier = Modifier, contenido: @Composable (mojado: Boolean) -> Unit) {
    val nivel by haciaF(((soc ?: 0.0) / 100).toFloat(), Muelle.calmo()); val k = entrada(soc != null); val t = segundos(corre && soc != null); val agua = remember { Path() }; val detras = remember { Path() }
    val cargando = (w ?: 0.0) < -50; val usando = (w ?: 0.0) > 50
    // La ola se calcula una vez por cuadro y la usan el dibujo y el recorte del texto.
    fun ola(p: Path, ancho: Float, alto: Float, desfase: Float, mas: Float) {
        val r = ancho / 2; val y0 = alto / 2 - nivelCirculo(nivel * k().coerceIn(0f, 1f)) * r; val amp = if (nivel <= 0.005f || nivel > 0.985f) 0f else ancho * (if (usando) 0.016f else 0.011f); val s = t()
        p.rewind(); p.moveTo(0f, alto); var x = 0f; val paso = ancho / 48
        while (x <= ancho + 1) { p.lineTo(x, y0 + mas + amp * (sin(x / ancho * 2.6f * PI.toFloat() + s * 1.6f + desfase) + 0.45f * sin(x / ancho * 5.2f * PI.toFloat() - s * 2.1f + desfase))); x += paso }
        p.lineTo(ancho, alto); p.close()
    }
    Box(modifier.fillMaxSize()) {
        Spacer(Modifier.fillMaxSize().drawWithCache {
            val u = size.minDimension / 240; val aire = Brush.radialGradient(0f to Color(0xFF0B2A3B), 0.75f to Color(0xFF061722), 1f to Color(0xFF020A10))
            val hondo = Brush.verticalGradient(0f to Color(0xFF6FD0FB), 0.35f to C.bateria, 1f to Color(0xFF0D6FA6))
            val az = Random(3); val burbujas = List(11) { floatArrayOf(0.18f + az.nextFloat() * 0.64f, az.nextFloat(), 1.2f + az.nextFloat() * 2.6f, 0.10f + az.nextFloat() * 0.13f) }
            val trazos = PathEffect.dashPathEffect(floatArrayOf(4 * u, 4 * u)); val yr = reserva?.let { size.height / 2 - nivelCirculo((it / 100).toFloat()) * size.width / 2 }
            onDrawBehind {
                drawRect(aire)
                if (soc != null) {
                    ola(detras, size.width, size.height, 2.1f, -3.5f * u); drawPath(detras, C.bateriaTrazo, 0.32f)
                    ola(agua, size.width, size.height, 0f, 0f); drawPath(agua, hondo)
                    if (cargando) clipPath(agua) { val s = t(); for (b in burbujas) { val y = 1 - ((b[1] + s * b[3]) % 1f); drawCircle(Color.White, b[2] * u, Offset((b[0] + 0.012f * sin(s * 2 + b[1] * 9)) * size.width, y * size.height), 0.30f * y) } }
                }
                if (yr != null) { val m = medioAncho(yr - size.height / 2, size.width / 2 - 5 * u); val q = if (soc != null && soc > reserva) C.sobreBateria else C.bateriaTrazo; for (s in floatArrayOf(-1f, 1f)) drawLine(q, Offset(size.width / 2 + s * m, yr), Offset(size.width / 2 + s * (m - 24 * u), yr), 1.8f * u, pathEffect = trazos, alpha = 0.6f) }
            }
        })
        if (soc != null) {
            Box(Modifier.fillMaxSize().drawWithContent { t(); clipPath(agua, ClipOp.Difference) { this@drawWithContent.drawContent() } }) { contenido(false) }
            Box(Modifier.fillMaxSize().drawWithContent { t(); clipPath(agua) { this@drawWithContent.drawContent() } }) { contenido(true) }
        } else contenido(false)
    }
}
