package net.electsun.home.ui.graficas

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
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
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import net.electsun.home.Bloque
import net.electsun.home.nucleo.Banda
import net.electsun.home.nucleo.Contorno
import net.electsun.home.nucleo.tramo
import net.electsun.home.ui.*
import kotlin.math.PI
import kotlin.math.sin

/** Qué manda en el centro. */
enum class Cual { Sol, Luna, Bateria, Oscuro, Mudo }
/** Dónde y de qué tamaño vive el astro, en doscientos cuarentavos. */
const val ASTRO_X = 120f; const val ASTRO_Y = 101f; const val ASTRO_R = 57f

private fun lejos(c: Cual) = when (c) { Cual.Sol -> Contornos.galleta12; Cual.Bateria -> Contornos.galleta4; Cual.Oscuro -> Contornos.estallido; else -> Contorno.circulo }
/** El sol se abre con la potencia; los demás están siempre enteros. */
fun puntasDe(cual: Cual, parte: Float) = if (cual == Cual.Sol) 0.25f + 0.75f * parte else 1f
/** El astro de la portada, tal como se ve ahora, hecho cinta para salir de ella. */
fun Banda.desdePortada(cual: Cual, s: Sitios, u: Float, mira: Float) = astro(ASTRO_X * u, ASTRO_Y * u, ASTRO_R * u * (if (cual == Cual.Bateria) 1.04f else 1f), Contorno.circulo, lejos(cual), if (cual == Cual.Sol) s.puntas else 1f, if (cual == Cual.Sol) s.giro else 0f, mira)
/** El color de cada uno, puesto en su sitio de la portada. */
fun tinteAstro(cual: Cual, u: Float): Brush { val r = ASTRO_R * u; val c = Offset(ASTRO_X * u - 0.25f * r, ASTRO_Y * u - 0.3f * r); return when (cual) {
    Cual.Sol -> Brush.radialGradient(0f to Color(0xFFFFD27F), 0.62f to C.sol, 1f to Color(0xFFF28C1E), center = c, radius = 1.55f * r)
    Cual.Bateria -> Brush.linearGradient(listOf(C.bateriaTrazo, Color(0xFF1E8FCB)), Offset(0f, (ASTRO_Y - ASTRO_R) * u), Offset(0f, (ASTRO_Y + ASTRO_R) * u))
    Cual.Oscuro -> Brush.linearGradient(listOf(Color(0xFF2A0D0C), Color(0xFF2A0D0C)))
    else -> Brush.radialGradient(0f to Color(0xFFFFFFFF), 0.7f to C.luna, 1f to Color(0xFFA9BEE8), center = c, radius = 1.5f * r)
} }

/** El resplandor de cada uno, en su sitio de la portada, y hasta dónde llega. */
fun haloAstro(cual: Cual, c: Offset, r: Float): Brush = when (cual) {
    Cual.Sol -> Brush.radialGradient(0f to C.sol.copy(alpha = 0.55f), 0.45f to C.sol.copy(alpha = 0.20f), 1f to Color.Transparent, center = c, radius = r * 1.95f)
    Cual.Bateria -> Brush.radialGradient(0.3f to C.bateria.copy(alpha = 0.35f), 1f to Color.Transparent, center = c, radius = r * 1.8f)
    else -> Brush.radialGradient(0.4f to C.luna.copy(alpha = 0.26f), 1f to Color.Transparent, center = c, radius = r * 1.8f)
}

/**
 * El astro del inicio. El sol se abre de círculo a galleta de 12 con la potencia y gira más deprisa cuanto más da. De noche es la luna; en un apagón, la
 * batería; sin datos, un círculo de puntos. Cuando manda otra cosa, una forma se vuelve la otra. [desde]: lo abierto que lo dejó el arranque.
 */
@Composable fun Astro(cual: Cual, parte: Float, luna: Pair<Double, Boolean>, cx: Float, cy: Float, radio: Float, seVe: Boolean, modifier: Modifier = Modifier, desde: Cual? = null) {
    // El arranque lo dejó a medio abrir: de ahí sigue hasta lo que da.
    val abierto = remember { mutableStateOf(desde == null) }; LaunchedEffect(Unit) { abierto.value = true }
    val p by haciaF(if (abierto.value) parte.coerceIn(0f, 1f) else (PUNTAS_AL_NACER - 0.25f) / 0.75f); val v = vira(cual, Muelle.calmo(), remember { desde ?: cual })
    val t = segundos(seVe && cual == Cual.Sol && parte > 0.02f); val paso = LocalPaso.current; val sitios = LocalSitios.current
    val sol = remember { Transforma(Formas.circulo, Formas.galleta12) }; val bat = remember { Formas.galleta4.trazo() }; val roto = remember { Formas.estallido.trazo() }; val mezcla = remember { Path() }
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val c = Offset(cx * u, cy * u); val R = radio * u
        val oro = Brush.radialGradient(0f to Color(0xFFFFD27F), 0.62f to C.sol, 1f to Color(0xFFF28C1E), center = Offset(-0.25f, -0.3f), radius = 1.55f)
        val halo = haloAstro(Cual.Sol, c, R)
        val plata = Brush.radialGradient(0f to Color(0xFFFFFFFF), 0.7f to C.luna, 1f to Color(0xFFA9BEE8), center = Offset(-0.25f, -0.3f), radius = 1.5f)
        val haloL = haloAstro(Cual.Luna, c, R)
        val agua = Brush.linearGradient(listOf(C.bateriaTrazo, Color(0xFF1E8FCB)), Offset(0f, -1f), Offset(0f, 1f)); val haloB = haloAstro(Cual.Bateria, c, R)
        val hondo = Brush.linearGradient(listOf(Color(0xFF2A0D0C), Color(0xFF2A0D0C)))
        val disco = Path().apply { addOval(Rect(Offset.Zero, 1f)) }
        val trazos = Stroke(1.6f * u, pathEffect = PathEffect.dashPathEffect(floatArrayOf(0.1f, 5.6f * u)), cap = StrokeCap.Round); val filo = Stroke(2.2f * u / R)
        fun tinta(q: Cual) = when (q) { Cual.Sol -> oro; Cual.Bateria -> agua; Cual.Oscuro -> hondo; else -> plata }
        fun DrawScope.resplandor(q: Cual, a: Float) { when (q) { Cual.Sol -> drawCircle(halo, R * 1.95f, c, (0.35f + 0.65f * p) * a); Cual.Luna -> drawCircle(haloL, R * 1.8f, c, a); Cual.Bateria -> drawCircle(haloB, R * 1.8f, c, a); else -> Unit } }
        // Los mares, y la sombra de la fase por su lado. Dentro de la escala de radio 1.
        fun DrawScope.mares(a: Float) = clipPath(disco) { for ((x, y, r) in mares) drawCircle(Color(0xFF8FA8DA), r, Offset(x, y), 0.28f * a); val s = (luna.first * 2.3f).toFloat() * (if (luna.second) -1 else 1); drawCircle(Color(0xFF6F87BE), 1.12f, Offset(s, 0f), 0.42f * a, blendMode = BlendMode.Multiply) }
        onDrawBehind {
            val giro = t() * (3 + 15 * p); val puntas = (0.25f + 0.75f * p).coerceIn(0f, 1.1f); sitios.giro = giro; sitios.puntas = puntas
            val tt = paso.t; val solo = 1 - tramo(kotlin.math.abs(tt), 0f, 0.4f); val k = v.k.value; val de = v.de; val a = v.a
            // Ya va de camino: lo dibuja el bloque que lo recibe. Aquí solo se apaga su luz.
            if (tt < 0 && paso.sale != null && (tt < -0.15f || paso.sale != Bloque.Urge)) { resplandor(a, solo); return@onDrawBehind }
            if (k >= 1f || de == a) {
                resplandor(a, solo)
                if (a == Cual.Mudo) { drawCircle(C.tinta2, R, c, 0.75f, trazos); return@onDrawBehind }
                val r = if (a == Cual.Bateria) R * 1.04f else R
                withTransform({ translate(c.x, c.y); if (a == Cual.Sol) rotate(giro, Offset.Zero); scale(r, r, Offset.Zero) }) { drawPath(when (a) { Cual.Sol -> sol.en(puntas); Cual.Bateria -> bat; Cual.Oscuro -> roto; else -> disco }, tinta(a)); if (a == Cual.Luna) mares(1f); if (a == Cual.Oscuro) drawPath(roto, C.fallaViva, style = filo) }
                return@onDrawBehind
            }
            // De una a otra: la forma cambia con el muelle, el color la sigue y todo se hincha un poco en medio, como quien toma aire.
            val m = k.coerceIn(0f, 1f); val aire = 1 + 0.10f * sin(m * PI.toFloat()); resplandor(de, 1 - m); resplandor(a, m)
            if (de == Cual.Mudo || a == Cual.Mudo) drawCircle(C.tinta2, R, c, 0.75f * (if (a == Cual.Mudo) m else 1 - m), trazos)
            val r = R * aire * (if (a == Cual.Bateria) 1 + 0.04f * m else if (de == Cual.Bateria) 1.04f - 0.04f * m else 1f); val hay = if (a == Cual.Mudo) 1 - m else if (de == Cual.Mudo) m else 1f
            mezcla.contorno(lejos(de), if (de == Cual.Sol) puntas else 1f, lejos(a), if (a == Cual.Sol) puntas else 1f, k)
            withTransform({ translate(c.x, c.y); rotate(if (de == Cual.Sol) giro * (1 - m) else if (a == Cual.Sol) giro else 0f, Offset.Zero); scale(r, r, Offset.Zero) }) {
                if (de != Cual.Mudo) drawPath(mezcla, tinta(de), hay); if (a != Cual.Mudo) drawPath(mezcla, tinta(a), if (de == Cual.Mudo) hay else m)
                if (de == Cual.Luna) mares(1 - tramo(m, 0f, 0.5f)); if (a == Cual.Luna) mares(tramo(m, 0.5f, 1f))
                if (de == Cual.Oscuro || a == Cual.Oscuro) drawPath(mezcla, C.fallaViva, if (a == Cual.Oscuro) m else 1 - m, filo)
            }
        }
    })
}
private val mares = listOf(Triple(-0.45f, -0.35f, 0.3f), Triple(0.35f, -0.5f, 0.17f), Triple(0.5f, 0.25f, 0.26f), Triple(-0.3f, 0.5f, 0.2f), Triple(-0.75f, 0.2f, 0.12f), Triple(0.1f, 0.85f, 0.14f))
