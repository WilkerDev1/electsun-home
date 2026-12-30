package net.electsun.home.ui

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import kotlin.math.abs
import kotlin.random.Random

/** Los cielos del sistema, hundidos en el negro del borde: el resplandor queda alrededor del sol y el texto se lee encima. */
private class Luz(val altura: Float, val dentro: Color, val medio: Color, val fuera: Color)
private val luces = listOf(
    Luz(-90f, Color(0xFF1A2F5E), Color(0xFF0D1A3A), Color(0xFF050A19)), Luz(-9f, Color(0xFF2C3F72), Color(0xFF14234B), Color(0xFF070E22)),
    Luz(-3f, Color(0xFF8A5560), Color(0xFF33406F), Color(0xFF0C1836)), Luz(0f, Color(0xFFC9784A), Color(0xFF4E4A6E), Color(0xFF101F42)),
    Luz(7f, Color(0xFFC08A5C), Color(0xFF3A6A94), Color(0xFF0B2A4A)), Luz(18f, Color(0xFF5FA3CC), Color(0xFF1F5F90), Color(0xFF082743)), Luz(90f, Color(0xFF55A6D8), Color(0xFF1A6299), Color(0xFF062541)),
)
private fun luzDe(a: Float): Luz { val i = luces.indexOfLast { it.altura <= a }.coerceIn(0, luces.size - 2); val p = luces[i]; val q = luces[i + 1]; val k = ((a - p.altura) / (q.altura - p.altura)).coerceIn(0f, 1f); return Luz(a, lerp(p.dentro, q.dentro, k), lerp(p.medio, q.medio, k), lerp(p.fuera, q.fuera, k)) }

/** Tono del cielo cuando manda otra cosa que la hora. */
enum class Animo { Cielo, Apagon, Mudo }
private class Tono(val altura: Float, val animo: Animo)

/** El cielo de la portada. Cuando cambia de golpe (se va la luz, sale el sol) vira de uno a otro; al pasar de bloque, la luz se queda atrás. [nace]: de 0 a 1 mientras amanece al abrir. */
@Composable fun Cielo(altura: Float, animo: Animo = Animo.Cielo, centroY: Float = 0.4f, modifier: Modifier = Modifier, nace: (() -> Float)? = null) {
    val v = vira(Tono(altura, animo), Muelle.calmo()) { x, y -> x.animo == y.animo && abs(x.altura - y.altura) < 1.5f }; val p = LocalPaso.current
    Spacer(modifier.fillMaxSize().graphicsLayer {
        val k = nace?.invoke()?.coerceIn(0f, 1f) ?: 1f; alpha = k * (1 - abs(p.t))
    }.drawWithCache {
        val d = size.minDimension; val c = Offset(d / 2, d * centroY)
        fun fondo(t: Tono): Brush { val l = luzDe(t.altura); return when (t.animo) {
            Animo.Cielo -> Brush.radialGradient(0f to l.dentro, 0.36f to l.medio, 0.74f to l.fuera, 1f to C.negro, center = c, radius = d * 0.66f)
            Animo.Apagon -> Brush.radialGradient(0f to Color(0xFF0F2E45), 0.4f to Color(0xFF0A1A2B), 0.78f to Color(0xFF240A0B), 1f to C.negro, center = c, radius = d * 0.66f)
            Animo.Mudo -> Brush.radialGradient(0f to Color(0xFF1C2433), 0.6f to Color(0xFF0C111A), 1f to C.negro, center = c, radius = d * 0.6f)
        } }
        fun noche(t: Tono) = if (t.altura < -6 && t.animo != Animo.Mudo) 1f else 0f
        val de = v.de; val a = v.a; val cambia = de !== a; val f0 = if (cambia) fondo(de) else null; val f1 = fondo(a); val n0 = noche(de); val n1 = noche(a)
        val az = Random(7); val estrellas = if (n0 + n1 > 0) List(34) { Triple(Offset(az.nextFloat() * d, az.nextFloat() * d * 0.8f), (0.5f + az.nextFloat() * 1.1f) * d / 480, 0.25f + az.nextFloat() * 0.6f) } else emptyList()
        // Más grande que la esfera: al subir no se le ve el borde.
        val donde = Offset(-d, -d); val todo = Size(3 * d, 3 * d)
        onDrawBehind {
            val k = v.k.value.coerceIn(0f, 1f); val sube = ((1 - (nace?.invoke()?.coerceIn(0f, 1f) ?: 1f)) * 0.42f + p.t * 0.16f) * size.height
            translate(0f, sube) { if (f0 != null && k < 1f) drawRect(f0, donde, todo); drawRect(f1, donde, todo, if (f0 != null) k else 1f) }
            val n = n0 + (n1 - n0) * k; if (n > 0f) for (i in estrellas.indices) { val (q, r, x) = estrellas[i]; drawCircle(C.luna, r, q, x * n) }
        }
    })
}
