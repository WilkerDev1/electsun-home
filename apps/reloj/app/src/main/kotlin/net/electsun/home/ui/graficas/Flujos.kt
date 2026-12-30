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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.lerp
import net.electsun.home.nucleo.Flujo
import net.electsun.home.nucleo.Nodo
import net.electsun.home.nucleo.xDe
import net.electsun.home.nucleo.yDe
import net.electsun.home.ui.C
import net.electsun.home.ui.entrada
import net.electsun.home.ui.haciaF
import net.electsun.home.ui.segundos
import kotlin.math.asin
import kotlin.math.sqrt

/** A qué altura queda el agua en la pieza de la batería, en doscientos cuarentavos desde arriba. */
fun aguaPieza(parte: Float) = 120f + 82f - 164f * parte

/** Dónde vive cada quien en el anillo. */
fun angNodo(n: Nodo) = when (n) { Nodo.Sol -> 0f; Nodo.Casa -> 90f; Nodo.Calle -> 180f; Nodo.Bateria -> 270f }
fun colorNodo(n: Nodo) = when (n) { Nodo.Sol -> C.sol; Nodo.Casa -> C.casa; Nodo.Calle -> C.calle; Nodo.Bateria -> C.bateria }

/** Un trozo de anillo con las cuatro esquinas redondas: la pieza que abraza el borde del reloj. */
fun trozoAnillo(c: Offset, r0: Float, r1: Float, desde: Float, barre: Float, e1: Float, e0: Float): Path = Path().apply {
    val d1 = Math.toDegrees(asin((e1 / (r1 - e1)).toDouble().coerceIn(0.0, 1.0))).toFloat(); val d0 = Math.toDegrees(asin((e0 / (r0 + e0)).toDouble().coerceIn(0.0, 1.0))).toFloat(); val h = desde + barre
    fun p(a: Float, r: Float) = Offset(c.x + xDe(a, r), c.y + yDe(a, r))
    fun pt(o: Offset) = lineTo(o.x, o.y)
    fun esquina(v: Offset, fin: Offset) = quadraticTo(v.x, v.y, fin.x, fin.y)
    p(desde, r0 + e0).let { moveTo(it.x, it.y) }; pt(p(desde, r1 - e1)); esquina(p(desde, r1), p(desde + d1, r1))
    arcTo(Rect(c, r1), desde + d1 - 90, barre - 2 * d1, false); esquina(p(h, r1), p(h, r1 - e1))
    pt(p(h, r0 + e0)); esquina(p(h, r0), p(h - d0, r0)); arcTo(Rect(c, r0), h - d0 - 90, -(barre - 2 * d0), false); esquina(p(desde, r0), p(desde, r0 + e0)); close()
}

private class Cinta(val f: Flujo, val camino: Path, val medida: PathMeasure, val largo: Float, val grueso: Float, val tinte: Brush, val desde: Color, val hasta: Color)

/**
 * De dónde a dónde va la energía: cada cinta sale de quien da y llega a quien recibe, tan ancha como lo que lleva, y las gotas corren en su
 * sentido, más deprisa cuanto más pasa. Los cuatro abrazan el borde; la batería, además, llena hasta su carga.
 */
@Composable fun AnilloFlujo(flujos: List<Flujo>, hay: Set<Nodo>, soc: Double?, activos: Set<Nodo>, corte: Boolean, apagada: Boolean, corre: Boolean, modifier: Modifier = Modifier) {
    val k = entrada(); val t = segundos(corre && flujos.isNotEmpty()); val carga by haciaF(((soc ?: 0.0) / 100).toFloat()); val gota = remember { FloatArray(2) }
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val c = Offset(size.width / 2, size.height / 2); val r1 = 118.5f * u; val r0 = 76f * u
        // Sin alguno (casa sin batería, sistema aislado), los demás se reparten la vuelta.
        val piezas = hay.associateWith { n -> trozoAnillo(c, r0, r1, angNodo(n) - 43.6f, 87.2f, 15 * u, 9 * u) }
        val vacios = Nodo.entries.filter { it !in hay }.map { n -> trozoAnillo(c, r0, r1, angNodo(n) - 43.6f, 87.2f, 15 * u, 9 * u) }
        val mayor = flujos.maxOfOrNull { it.w } ?: 1.0
        // Cada cinta ocupa su sitio en la orilla de quien la da y de quien la recibe, sin pisar a las demás.
        fun ancho(f: Flujo) = (4f + 19f * (f.w / mayor).toFloat()) * u
        val puesto = HashMap<Pair<Flujo, Nodo>, Float>()
        for (n in hay) {
            val suyos = flujos.filter { it.de == n || it.a == n }.sortedBy { f -> val o = if (f.de == n) f.a else f.de; -((angNodo(o) - angNodo(n) + 360) % 360) }
            var x = -(suyos.sumOf { ancho(it).toDouble() }.toFloat() + 3.5f * u * (suyos.size - 1)) / 2
            for (f in suyos) { puesto[f to n] = x + ancho(f) / 2; x += ancho(f) + 3.5f * u }
        }
        fun orilla(f: Flujo, n: Nodo, r: Float): Offset { val g = Math.toDegrees((puesto.getValue(f to n) / r0).toDouble()).toFloat(); return Offset(c.x + xDe(angNodo(n) + g, r), c.y + yDe(angNodo(n) + g, r)) }
        val cintas = flujos.map { f ->
            val a = orilla(f, f.de, r0 - 2.5f * u); val b = orilla(f, f.a, r0 - 2.5f * u); val ca = orilla(f, f.de, r0 * 0.36f); val cb = orilla(f, f.a, r0 * 0.36f)
            val p = Path().apply { moveTo(a.x, a.y); cubicTo(ca.x, ca.y, cb.x, cb.y, b.x, b.y) }; val m = PathMeasure().apply { setPath(p, false) }
            val x = colorNodo(f.de); val y = if (f.a == Nodo.Casa || f.a == Nodo.Calle) lerp(x, colorNodo(f.a), 0.55f) else colorNodo(f.a)
            Cinta(f, p, m, m.length, ancho(f), Brush.linearGradient(listOf(x, y), a, b), x, y)
        }
        val rayas = Path().apply { var x = -size.width; while (x < size.width * 2) { moveTo(x, size.height); lineTo(x + size.height, 0f); x += 7 * u } }
        val agua = Brush.linearGradient(listOf(C.bateriaTrazo, Color(0xFF1C86C4)), Offset(0f, 0f), Offset(0f, size.height))
        val oro = Brush.radialGradient(0f to C.solClaro, 1f to C.sol, center = Offset(c.x, 0f), radius = 90 * u)
        onDrawBehind {
            val e = k().coerceIn(0f, 1.1f)
            for (q in cintas) { drawPath(q.camino, q.tinte, alpha = 0.42f * e.coerceAtMost(1f), style = Stroke(q.grueso, cap = StrokeCap.Round)); drawPath(q.camino, q.tinte, alpha = 0.55f * e.coerceAtMost(1f), style = Stroke(1.1f * u, cap = StrokeCap.Round)) }
            val s = t()
            for (q in cintas) {
                val n = 4; val v = 0.14f + 0.30f * sqrt((q.f.w / mayor).toFloat())
                for (i in 0 until n) {
                    val x = ((s * v + i.toFloat() / n + 0.1f) % 1f); val o = q.medida.getPosition(x * q.largo); val orilla = (minOf(x, 1 - x) * 8).coerceIn(0f, 1f)
                    drawCircle(lerp(q.desde, q.hasta, x), (q.grueso * 0.30f).coerceAtLeast(1.5f * u) * (0.55f + 0.45f * orilla), o, orilla * e.coerceAtMost(1f))
                }
            }
            for (v in vacios) drawPath(v, C.celda2)
            for ((n, p) in piezas) {
                val vivo = n in activos
                when (n) {
                    Nodo.Sol -> if (vivo) drawPath(p, oro) else drawPath(p, C.solCaja, 0.6f)
                    Nodo.Casa -> drawPath(p, if (apagada) C.celda2 else if (vivo) C.casa else C.celda3)
                    Nodo.Calle -> { drawPath(p, if (corte) C.fallaCaja else C.calleCaja); if (vivo || corte) clipPath(p) { drawPath(rayas, if (corte) C.fallaViva else C.calle, if (corte) 0.28f else 0.30f, Stroke(2.4f * u)) } }
                    Nodo.Bateria -> { drawPath(p, C.bateriaCaja); if (soc != null) clipPath(p) { val alto = 2 * 82f * u; drawRect(agua, Offset(0f, c.y + alto / 2 - alto * carga * e.coerceAtMost(1f)), androidx.compose.ui.geometry.Size(size.width / 2, alto)) } }
                }
            }
        }
    })
}
