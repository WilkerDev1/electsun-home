package net.electsun.home.ui.graficas

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.lerp
import net.electsun.home.nucleo.Nodo
import net.electsun.home.nucleo.Trabajo
import net.electsun.home.nucleo.mezcla
import net.electsun.home.nucleo.tramo
import net.electsun.home.ui.*
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** Cómo está el inversor: trabajando, quieto, en falla o sin que se sepa. */
enum class Pulso { Trabaja, Reposa, Falla, Mudo }

/** Las medidas de la máquina, en una esfera de 240. */
const val MAQUINA_Y = 122f; const val MAQUINA_PANTALLA = 109f
private const val MEDIO = 40f; private const val ALTO = 43f; private const val CABLE = 39f; private const val CARRIL = 32f; private const val ESFUERZO = 63f; private const val ABRE = 46f
/** A qué distancia del centro va el icono de quien da o recibe. */ const val PUNTA = 95f

/** Un cable: si está (de 0 a 1), a qué altura y lo grueso que es. Cambian con su muelle: entra la batería y los demás le hacen sitio. */
class Cable(val n: Nodo, val hay: State<Float>, val y: State<Float>, val grueso: State<Float>)
/** Los de un lado, repartidos en altura: solo los que llevan algo. `tope`: lo que da un cable gordo del todo, en W. */
@Composable fun cables(nodos: List<Nodo>, tope: Double, cuanto: (Nodo) -> Double): List<Cable> {
    val van = nodos.filter { cuanto(it) > 0 }
    return nodos.map { n -> key(n) {
        val i = van.indexOf(n); val ultimo = remember { floatArrayOf(MAQUINA_Y, 3f) }; if (i >= 0) { ultimo[0] = MAQUINA_Y + (i - (van.size - 1) / 2f) * CARRIL; ultimo[1] = 3f + 6.5f * sqrt((cuanto(n) / tope).coerceIn(0.0, 1.0)).toFloat() }
        Cable(n, haciaF(if (i >= 0) 1f else 0f), haciaF(ultimo[0], Muelle.normal()), haciaF(ultimo[1]))
    } }
}

/**
 * El inversor trabajando. Por la izquierda le entra lo que de verdad entra y por la derecha sale lo que sale, cada cable con el color de quien es y tan
 * grueso como lo que lleva: la continua (sol y batería) va recta y a golpes; la alterna (calle y casa), en onda. Encima, su esfuerzo. En reposo, quieto.
 */
@Composable fun Maquina(t: Trabajo, pulso: Pulso, entran: List<Cable>, salen: List<Cable>, corre: Boolean, modifier: Modifier = Modifier) {
    val paso = LocalPaso.current; val sitios = LocalSitios.current; val k = entrada(); val trabaja = pulso == Pulso.Trabaja; val s = segundos(corre && trabaja)
    val parte = haciaF(if (trabaja) (t.parte ?: 0.0).toFloat().coerceIn(0f, 1f) else 0f, Muelle.calmo()); val vivo = haciaF(if (t.trabaja && pulso != Pulso.Mudo) 1f else 0f)
    // La luz de la máquina es de quien más le da; la de la calle, que es gris, clara como la luna.
    val manda = t.flujos.groupBy { it.de }.maxByOrNull { (_, f) -> f.sumOf { it.w } }?.key ?: Nodo.Sol.takeIf { t.de(it) > 0 }; val luz = if (pulso == Pulso.Falla) C.fallaViva else if (manda != null && manda != Nodo.Calle) colorNodo(manda) else C.luna; val apura = (t.parte ?: 0.0) > 0.9
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val c = Offset(size.width / 2, MAQUINA_Y * u); val medio = MEDIO * u; val alto = ALTO * u; val onda = Path(); val esquina = CornerRadius(15 * u, 15 * u)
        val cuerpo = Brush.verticalGradient(listOf(Color(0xFFF7FAFF), Color(0xFFC4D1E6)), c.y - alto, c.y + alto); val fondo = Color(0xFF0B1628)
        val pantalla = Brush.verticalGradient(0.2f to fondo, 1f to if (pulso == Pulso.Trabaja || pulso == Pulso.Falla) lerp(fondo, luz, 0.38f) else fondo, startY = c.y - 35 * u, endY = c.y + 13 * u)
        val halo = Brush.radialGradient(0f to luz.copy(alpha = 0.42f), 0.5f to luz.copy(alpha = 0.15f), 1f to Color.Transparent, center = c, radius = 112 * u)
        val arco = Stroke(5.5f * u, cap = StrokeCap.Round); val r = ESFUERZO * u; val esq = Offset(c.x - r, c.y - r); val caja = Size(2 * r, 2 * r); val esfuerzo = if (apura) C.aviso else luz
        val trazos = Array(12) { Stroke((it + 1) * 0.75f * u, cap = StrokeCap.Round, join = StrokeJoin.Round) }; val roto = Stroke(1.8f * u, pathEffect = PathEffect.dashPathEffect(floatArrayOf(4 * u, 4.5f * u))); val filo = Stroke(2.4f * u)
        // Los paneles, al llegar, se aplastan hasta ser este cable.
        entran.first { it.n == Nodo.Sol }.let { sitios.cable[0] = 120 - MEDIO - CABLE / 2; sitios.cable[1] = it.y.value; sitios.cable[2] = CABLE; sitios.cable[3] = it.grueso.value }
        fun DrawScope.cable(q: Cable, x0: Float, sale: Boolean, a: Float) {
            val hay = q.hay.value.coerceIn(0f, 1f) * a; if (hay <= 0.01f) return
            val y = q.y.value * u; val g = q.grueso.value * u * (0.4f + 0.6f * hay); val color = colorNodo(q.n); val x1 = x0 + CABLE * u; val ss = s()
            if (q.n == Nodo.Sol || q.n == Nodo.Bateria) {
                drawLine(color, Offset(x0, y), Offset(x1, y), g, alpha = 0.26f * hay)
                val largo = 10 * u; val vuelta = 17 * u; var x = x0 - vuelta + (ss * 30 * u) % vuelta
                while (x < x1) { val i = max(x, x0); val f = min(x + largo, x1); if (f > i) drawLine(color, Offset(i, y), Offset(f, y), g, alpha = hay); x += vuelta }
            } else {
                // La onda nace de la caja y crece hacia fuera; con más carga, más alta.
                val amp = (3.5f * u + g * 0.62f) * hay; onda.rewind(); var x = 0f; val fin = CABLE * u
                while (x <= fin) { val yy = y + amp * sin(x / (19.5f * u) * 2 * PI.toFloat() - ss * 5) * min(1f, (if (sale) x else fin - x) / (5 * u)); if (x == 0f) onda.moveTo(x0, yy) else onda.lineTo(x0 + x, yy); x += 1.5f * u }
                drawPath(onda, color, hay, trazos[((g * 0.8f) / (0.75f * u)).toInt().coerceIn(1, 11)])
            }
        }
        onDrawBehind {
            val viene = paso.t > 0 && paso.entra != null; val llega = if (viene) paso.llega else 1f; val e = k().coerceIn(0f, 1f); val va = vivo.value.coerceIn(0f, 1f)
            val nace = e * tramo(llega, 0.6f, 1f); val fuera = if (pulso == Pulso.Falla) 1f else va; if (fuera > 0f) drawCircle(halo, 112 * u, c, nace * fuera)
            for (q in entran) cable(q, c.x - medio - CABLE * u, false, if (viene && q.n == Nodo.Sol) tramo(llega, 0.86f, 1f) else nace); for (q in salen) cable(q, c.x + medio, true, nace)
            // Parado, los cables siguen ahí, pero sin nada dentro.
            if (va < 1f) for (l in -1..1 step 2) drawLine(if (pulso == Pulso.Falla) C.fallaViva else C.celda4, Offset(c.x + l * medio, c.y), Offset(c.x + l * (medio + CABLE * u), c.y), 3.4f * u, StrokeCap.Round, alpha = (1 - va) * nace * (if (pulso == Pulso.Reposa) 1f else 0.45f))
            if (pulso != Pulso.Mudo) { val x = tramo(llega, 0.5f, 1f); drawArc(C.celda3, 270 - ABRE, 2 * ABRE * x, false, esq, caja, x, arco); val v = parte.value * e * x; if (v > 0.004f) drawArc(esfuerzo, 270 - ABRE, 2 * ABRE * v, false, esq, caja, x, arco) }
            val crece = tramo(llega, 0.25f, 0.95f); if (crece > 0f) withTransform({ val x = 0.3f + 0.7f * crece; scale(x, x, c) }) {
                val a = if (pulso == Pulso.Mudo) 0.32f else if (pulso == Pulso.Reposa) 0.8f else 1f
                for (x in -1..1) drawLine(Color(0xFF8593AA), Offset(c.x + x * 16 * u, c.y + alto), Offset(c.x + x * 16 * u, c.y + alto + 6 * u), 4 * u, StrokeCap.Round, alpha = a)
                val esq0 = Offset(c.x - medio, c.y - alto); val todo = Size(2 * medio, 2 * alto); drawRoundRect(fondo, esq0, todo, esquina); drawRoundRect(cuerpo, esq0, todo, esquina, alpha = a)
                if (pulso == Pulso.Falla) drawRoundRect(C.fallaViva, esq0, todo, esquina, filo) else if (pulso == Pulso.Mudo) drawRoundRect(C.tinta2, esq0, todo, esquina, roto)
                drawRoundRect(pantalla, Offset(c.x - 33 * u, c.y - 36 * u), Size(66 * u, 49 * u), CornerRadius(10 * u, 10 * u))
                val pie = Offset(c.x, c.y + 28 * u); val led = when (pulso) { Pulso.Falla -> C.fallaViva; Pulso.Trabaja -> Color(0xFF35B36B); else -> Color(0xFF97A6BF) }; drawCircle(led, 3.2f * u, pie); if (trabaja) drawCircle(led, mezcla(3.5f, 7f, 0.5f + 0.5f * sin(s() * 1.6f)) * u, pie, 0.25f)
            }
        }
    })
}
