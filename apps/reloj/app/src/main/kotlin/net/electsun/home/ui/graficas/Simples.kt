package net.electsun.home.ui.graficas

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.TransformOrigin
import net.electsun.home.nucleo.Banda
import net.electsun.home.nucleo.Dia
import net.electsun.home.nucleo.Nodo
import net.electsun.home.nucleo.StringsHoy
import net.electsun.home.nucleo.TRAMOS
import net.electsun.home.nucleo.mezcla
import net.electsun.home.nucleo.suave
import net.electsun.home.nucleo.tramo
import net.electsun.home.nucleo.tramos
import net.electsun.home.ui.*
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin

/** Una curva que pasa por sus puntos sin picos: cada media hora, la media de lo leído. */
internal fun Path.curva(p: List<Offset>, empieza: Boolean) {
    if (p.isEmpty()) return
    if (empieza) moveTo(p[0].x, p[0].y) else lineTo(p[0].x, p[0].y)
    for (i in 0 until p.size - 1) { val a = p[maxOf(i - 1, 0)]; val b = p[i]; val c = p[i + 1]; val d = p[minOf(i + 2, p.size - 1)]; val alto = minOf(b.y, c.y); val bajo = maxOf(b.y, c.y)
        cubicTo(b.x + (c.x - a.x) / 6, (b.y + (c.y - a.y) / 6).coerceIn(alto, bajo), c.x - (d.x - b.x) / 6, (c.y - (d.y - b.y) / 6).coerceIn(alto, bajo), c.x, c.y) }
}
/** De tantos tramos en tantos; los de los bordes se quedan donde empieza y acaba lo leído. */
private fun puntos(v: FloatArray, t: IntRange, junta: Int, pt: (Float, Float) -> Offset): List<Offset> {
    val r = ArrayList<Offset>(); var i = t.first
    while (i <= t.last) { val f = minOf(i + junta - 1, t.last); var s = 0f; for (j in i..f) s += v[j]; r += pt((i + f + 1) / 2f, s / (f - i + 1)); i = f + 1 }
    if (r.size > 1) { r.add(0, Offset(pt(t.first.toFloat(), 0f).x, r[0].y)); r += Offset(pt(t.last + 1f, 0f).x, r.last().y) }
    return r
}

/** Dónde acaba la línea: la media de lo último, igual que se dibuja. */
private fun cola(v: FloatArray, i: Int, junta: Int): Float { var s = 0f; var n = 0; for (j in maxOf(0, i - (i % junta))..i) if (!v[j].isNaN()) { s += v[j]; n++ }; return if (n > 0) s / n else Float.NaN }

private class Trazado(val area: Path, val sol: Path, val casa: Path, /** Lo que puso la batería. */ val bateria: Path)
/**
 * El día de lado a lado del reloj: el sol, lleno; la casa, una línea, y debajo, en azul, lo que le dio la batería. Lo previsto, a puntos, y en rojo sobre el suelo cuando no hubo luz. Un hueco es
 * un hueco. Al abrirse, de la punta del día sale el cursor ([Abre.cursor]: el momento que se mira, en tramos). Llega derritiéndose de la pieza del sol
 * y se va dentro de la barra de hoy.
 */
@Composable fun LineaDia(d: Dia, modifier: Modifier = Modifier, abre: Abre = Cerrado, solVivo: Boolean = true) {
    val k = entrada(); val paso = LocalPaso.current; val sitios = LocalSitios.current; val pieza = remember { Path() }
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val base = 194 * u; val alto = 104 * u; val x0 = 6 * u; val ancho = 228 * u
        fun x(t: Float) = x0 + ancho * t / TRAMOS
        val pt = { t: Float, v: Float -> Offset(x(t), base - alto * v / d.tope) }
        val deBateria = d.deBateria(); val azul = Brush.verticalGradient(0f to C.bateria.copy(alpha = 0.72f), 1f to C.bateria.copy(alpha = 0.22f), startY = base - alto * 0.42f, endY = base)
        fun trazado(junta: Int): Trazado {
            val area = Path(); val sol = Path(); val casa = Path()
            for (t in tramos(d.sol, d.hasta)) { val p = puntos(d.sol, t, junta, pt); area.moveTo(p.first().x, base); area.curva(p, false); area.lineTo(p.last().x, base); area.close(); sol.curva(p, true) }
            for (t in tramos(d.casa, d.hasta)) casa.curva(puntos(d.casa, t, junta, pt), true)
            val bateria = Path(); if (deBateria != null) for (t in tramos(deBateria, d.hasta)) { val p = puntos(deBateria, t, junta, pt); bateria.moveTo(p.first().x, base); bateria.curva(p, false); bateria.lineTo(p.last().x, base); bateria.close() }
            return Trazado(area, sol, casa, bateria)
        }
        val gordo = trazado(6); val fino = if (abre.monta) trazado(3) else gordo
        val luz = Brush.verticalGradient(0f to C.sol.copy(alpha = 0.88f), 0.55f to C.sol.copy(alpha = 0.42f), 1f to C.sol.copy(alpha = 0.04f), startY = base - alto, endY = base)
        // Lo previsto pasa por el centro de cada hora, que es como viene: así una hora de nubes se ve como una hora de nubes y no como puntos sueltos.
        val previsto = Path(); val hayPrevisto = (d.hasta + 2 until TRAMOS).filter { i -> !d.previsto[i].isNaN() && (i == d.hasta + 2 || i % 6 == 2) }.let { h ->
            fun da(i: Int) = d.previsto[i] > d.tope * 0.02f
            val p = h.filterIndexed { j, i -> da(i) || (j > 0 && da(h[j - 1])) || (j < h.lastIndex && da(h[j + 1])) }.map { pt(if (it == d.hasta + 2) it + 0.5f else it + 1f, d.previsto[it]) }
            previsto.curva(p, true); p.size > 1 }
        val aPuntos = Stroke(2.5f * u, cap = StrokeCap.Round, pathEffect = PathEffect.dashPathEffect(floatArrayOf(0.1f, 6 * u)))
        val rojas = tramos(d.sinLuz, d.hasta); val huecos = ArrayList<IntRange>(); var a = 0
        while (a < d.hasta) { if (!d.sol[a].isNaN() || !d.casa[a].isNaN()) { a++; continue }; val b = a; while (a < d.hasta && d.sol[a].isNaN() && d.casa[a].isNaN()) a++; /* El tramo en marcha aún no tiene por qué haber llegado. */ if (a < d.hasta || a - b > 1) huecos += b until a }
        val ultimo = (d.hasta - 1 downTo 0).firstOrNull { !d.sol[it].isNaN() || !d.casa[it].isNaN() } ?: 0
        val finCasa = cola(d.casa, ultimo, 6); val finSol = cola(d.sol, ultimo, 6); val corta = PathEffect.dashPathEffect(floatArrayOf(2 * u, 4 * u))
        // El mismo cerro, hecho cinta: para venir de la pieza del sol y para irse a la barra de hoy.
        val medias = FloatArray(ultimo / 6 + 1) { g -> var s = 0f; var n = 0; for (i in g * 6..minOf(g * 6 + 5, ultimo)) if (!d.sol[i].isNaN()) { s += d.sol[i]; n++ }; if (n > 0) s / n else 0f }
        sitios.cerro.cerro(x(0f), x(ultimo + 1f), base) { q -> val t = q * (ultimo + 1) / 6 - 0.5f; val i = kotlin.math.floor(t).toInt(); val a = medias[i.coerceIn(0, medias.lastIndex)]; val b = medias[(i + 1).coerceIn(0, medias.lastIndex)]; base - 0.5f - alto * mezcla(a, b, suave(t - i)) / d.tope }
        sitios.hayCerro = true
        val delSol = Banda().pieza(Nodo.Sol, u); val oro = Brush.radialGradient(0f to C.solClaro, 1f to C.sol, center = Offset(size.width / 2, 0f), radius = 90 * u)
        val filo = Stroke(2.8f * u, cap = StrokeCap.Round, join = StrokeJoin.Round); val sombra = Stroke(4.6f * u, cap = StrokeCap.Round, join = StrokeJoin.Round); val linea = Stroke(2.2f * u, cap = StrokeCap.Round, join = StrokeJoin.Round)
        onDrawBehind {
            val e = k().coerceIn(0f, 1f); val o = abre.a().coerceIn(0f, 1f); val tt = paso.t; val viene = tt > 0 && paso.entra != null; val seVa = tt < 0 && paso.sale != null; val p = if (viene) paso.llega else 1f
            // Al irse a la semana solo queda el cerro, y ese lo lleva ella.
            val hay = if (seVa) 1 - tramo(paso.seVa, 0f, 0.35f) else 1f; if (hay <= 0f) return@onDrawBehind
            val largo = size.width / 2 * tramo(p, 0.1f, 0.7f); drawLine(C.celda3, Offset(size.width / 2 - largo, base + 4 * u), Offset(size.width / 2 + largo, base + 4 * u), 2.4f * u, StrokeCap.Round, alpha = hay)
            if (p < 1f) { pieza.mezcla(delSol, sitios.cerro, p); if (solVivo) drawPath(pieza, oro, 1 - p * p) else drawPath(pieza, C.solCaja, 0.6f * (1 - p * p)); drawPath(pieza, luz, p) }
            clipRect(right = x0 + ancho * e) {
                if (p >= 1f && !seVa) { if (o < 1f) drawPath(gordo.area, luz, 1 - o); if (o > 0f) drawPath(fino.area, luz, o) }
                val s = hay * tramo(p, 0.75f, 1f); if (o < 1f) drawPath(gordo.sol, C.solClaro, s * (1 - o), filo); if (o > 0f) drawPath(fino.sol, C.solClaro, s * o, filo)
            }
            clipRect(right = x0 + ancho * e * tramo(p, 0.35f, 1f)) { for (n in 0..1) { val g = if (n == 0) gordo else fino; val f = hay * (if (n == 0) 1 - o else o); if (f > 0f) { if (deBateria != null) drawPath(g.bateria, azul, f); drawPath(g.casa, C.negro, 0.35f * f, sombra); drawPath(g.casa, C.casa, f, linea) } } }
            val tarde = hay * tramo(p, 0.7f, 1f)
            if (hayPrevisto) drawPath(previsto, C.solTrazo, 0.75f * e * tarde, aPuntos)
            for (r in rojas) drawLine(C.fallaViva, Offset(x(r.first.toFloat()), base + 4 * u), Offset(x(r.last + 1f), base + 4 * u), 4.4f * u, StrokeCap.Round, alpha = tarde)
            for (r in huecos) drawLine(C.tinta2, Offset(x(r.first.toFloat()), base - 5 * u), Offset(x(r.last + 1f), base - 5 * u), 1.3f * u, pathEffect = corta, alpha = 0.7f * tarde)
            val t = abre.cursor?.invoke()?.let { mezcla(ultimo + 1f, it, o) } ?: (ultimo + 1f); val j = t.toInt().coerceIn(0, d.hasta - 1); val xx = x(t)
            if (o > 0f) drawLine(Color.White, Offset(xx, base + 4 * u - (alto + 11 * u) * o), Offset(xx, base + 4 * u), 1.6f * u, StrokeCap.Round, alpha = tramo(o, 0f, 0.3f))
            for (z in 0..1) { val f = if (z == 0) finCasa else finSol; val g = if (z == 0) d.casa[j] else d.sol[j]; val v = if (o <= 0f) f else if (f.isNaN() || g.isNaN()) g else mezcla(f, g, o); if (v.isNaN()) continue
                val q = if (z == 0) C.casa else C.sol; val c = Offset(xx, base - alto * v / d.tope); val h = e * tarde; drawCircle(C.negro, 6.4f * u, c, h); drawCircle(Color.White, 4.7f * u, c, h); drawCircle(q, 3.1f * u, c, h) }
        }
    })
}

/** Dónde cae cada mesa de paneles, en las medidas de una esfera de 240: todas en el mismo techo, con la misma fuga. */
object Techo {
    const val ARRIBA = 88f; const val ABAJO = 178f; private const val M0 = 62f; private const val M1 = 101f
    private fun medio(y: Float) = M0 + (M1 - M0) * (y - ARRIBA) / (ABAJO - ARRIBA)
    /** Lo que se deja a cada lado de una mesa, para que se vean separadas. */ private fun aire(n: Int) = if (n == 1) 0f else if (n == 2) 0.024f else if (n <= 4) 0.016f else 0.10f / n
    /** De la mesa `i` de `n`, a qué `x` cae ese punto de su ancho (de 0 a 1) a la altura `y`. */
    fun x(n: Int, i: Int, parte: Float, y: Float): Float { val g = aire(n); return 120 + (((i + parte) / n + g * (1 - 2 * parte)) * 2 - 1) * medio(y) }
    /** Las filas de atrás, más bajas y más juntas. */ fun fila(f: Float): Float { val z = 1f / (1.62f - 0.62f * f); return ARRIBA + (ABAJO - ARRIBA) * (z - 1 / 1.62f) / (1 - 1 / 1.62f) }
}
/**
 * Los paneles en el techo: una mesa por string, que es lo que mide el inversor. Cada una se llena entera, de abajo arriba, según lo que da de lo que
 * pueden sus paneles; la que no se leyó queda apagada y a trazos. Con sol, un reflejo las recorre; de noche, se refleja la luna. Salen de debajo del
 * agua de la batería y, hacia el inversor, se aplastan hasta ser el cable que le entra.
 */
@Composable fun Paneles(partes: List<Float?>, corre: Boolean, modifier: Modifier = Modifier, abre: Abre = Cerrado, noche: Boolean = false, /** Al abrirse, cada mesa se vuelve su curva ([CurvasStrings]): aquí solo se apaga el vidrio. */ curvas: Boolean = false) {
    val paso = LocalPaso.current; val sitios = LocalSitios.current; val k = entrada(); val n = partes.size.coerceAtLeast(1); val hayLuz = partes.any { (it ?: 0f) > 0.02f }; val t = segundos(corre && hayLuz)
    val niveles = key(n) { List(n) { haciaF(partes.getOrNull(it) ?: 0f, Muelle.calmo()) } }
    Spacer(modifier.fillMaxSize().graphicsLayer {
        val tt = paso.t; val o = abre.a(); val u = size.minDimension / 240; transformOrigin = TransformOrigin(0.5f, 134f / 240)
        if (o > 0f && curvas) alpha = 1 - tramo(o, 0f, 0.5f)
        else if (o > 0f) { val x = 1 - 0.62f * o; scaleX = x; scaleY = x; alpha = 1 - tramo(o, 0.1f, 0.6f); translationY = -14 * u * o }
        else if (tt < 0 && paso.sale != null) { val x = paso.seVa; val q = sitios.cable; scaleX = mezcla(1f, q[2] / 202f, x); scaleY = mezcla(1f, q[3] / 90f, x); translationX = (q[0] - 120) * u * x; translationY = (q[1] - 134) * u * x; alpha = 1 - tramo(x, 0.86f, 1f) }
    }.drawWithCache {
        val u = size.minDimension / 240; val yA = Techo.ARRIBA * u; val yB = Techo.ABAJO * u; val cols = if (n == 1) 6 else if (n == 2) 3 else if (n <= 4) 2 else 1; val filas = 4
        fun Path.mesa(i: Int, y: Float) { moveTo(Techo.x(n, i, 0f, y) * u, y * u); lineTo(Techo.x(n, i, 1f, y) * u, y * u); lineTo(Techo.x(n, i, 1f, Techo.ABAJO) * u, yB); lineTo(Techo.x(n, i, 0f, Techo.ABAJO) * u, yB); close() }
        val mesas = List(n) { Path().apply { mesa(it, Techo.ARRIBA) } }; val todas = Path().apply { for (m in mesas) addPath(m) }; val lleno = Path(); val brillo = Path()
        // Las juntas son las mismas en toda la mesa, llena o no: nadie mide cada panel.
        val juntas = Path().apply { for (i in 0 until n) { for (c in 1 until cols) { val x = c / cols.toFloat(); moveTo(Techo.x(n, i, x, Techo.ARRIBA) * u, yA); lineTo(Techo.x(n, i, x, Techo.ABAJO) * u, yB) }
            for (f in 1 until filas) { val y = Techo.fila(f / filas.toFloat()); moveTo(Techo.x(n, i, 0f, y) * u, y * u); lineTo(Techo.x(n, i, 1f, y) * u, y * u) } } }
        val vidrio = Brush.linearGradient(if (noche) listOf(Color(0xFF223F7C), Color(0xFF0C1C44)) else listOf(Color(0xFF2A4F96), Color(0xFF142C63)), Offset(0f, yA), Offset(size.width, yB)); val oros = List(n) { oroDe(tonoString(it, n), yA, yB) }
        val acero = Color(0xFF5B76B5); val filo = Stroke(2f * u, join = StrokeJoin.Round); val roto = Stroke(1.6f * u, join = StrokeJoin.Round, pathEffect = PathEffect.dashPathEffect(floatArrayOf(4 * u, 4 * u))); val junta = Stroke(1.3f * u)
        val c = Offset(160 * u, 112 * u); val halo = Brush.radialGradient(0f to C.luna.copy(alpha = 0.55f), 0.35f to C.luna.copy(alpha = 0.20f), 1f to Color.Transparent, center = c, radius = 62 * u)
        onDrawBehind {
            val e = k().coerceIn(0f, 1.05f) * (if (paso.t > 0) tramo(1 - paso.t, 0.3f, 1f) else 1f)
            // Las patas, para que se entienda que están inclinados.
            if (n <= 4) for (i in 0 until n) for (l in 0..1) { val x = Techo.x(n, i, if (n == 1) 0.12f + 0.76f * l else 0.2f + 0.6f * l, Techo.ABAJO) * u; drawLine(acero, Offset(x, yB), Offset(x, yB + 8 * u), 2.4f * u, StrokeCap.Round, alpha = if (partes.getOrNull(i) == null) 0.4f else 1f) }
            for (i in 0 until n) {
                val hay = partes.getOrNull(i) != null; drawPath(mesas[i], vidrio, if (hay) 1f else 0.3f); if (!hay) continue
                val v = (niveles[i].value * e).coerceIn(0f, 1f); if (v > 0.004f) { val y = Techo.ABAJO - (Techo.ABAJO - Techo.ARRIBA) * v; lleno.rewind(); lleno.mesa(i, y); drawPath(lleno, oros[i]); drawLine(Color(0xFFFFE9BF), Offset(Techo.x(n, i, 0f, y) * u, y * u), Offset(Techo.x(n, i, 1f, y) * u, y * u), 1.8f * u) }
            }
            if (noche) clipPath(todas) { drawRect(halo); drawOval(C.luna, Offset(c.x - 11 * u, c.y - 6.5f * u), Size(22 * u, 13 * u), 0.9f); for ((x, y, r) in reflejos) drawCircle(Color.White, r * u, Offset(x * u, y * u), 0.5f) }
            drawPath(juntas, Color(0xFF0B1530), 0.6f, junta)
            if (hayLuz) { val s = ((t() * 0.22f + 0.35f) % 1.6f) * size.width * 1.1f - size.width * 0.3f
                brillo.rewind(); brillo.moveTo(s, yB + 9 * u); brillo.lineTo(s + 26 * u, yB + 9 * u); brillo.lineTo(s + 74 * u, yA - 9 * u); brillo.lineTo(s + 48 * u, yA - 9 * u); brillo.close(); clipPath(todas) { drawPath(brillo, Color.White, 0.22f) } }
            for (i in 0 until n) if (partes.getOrNull(i) == null) drawPath(mesas[i], C.tinta2, 0.7f, roto) else drawPath(mesas[i], acero, style = filo)
        }
    })
}
/** Cada string, con su tono de sol: el de su mesa, el de su curva y el de su número. Con uno solo, o con tantos que ya no se distinguen, el de siempre. */
fun tonoString(i: Int, n: Int): Color = if (n !in 2..4) C.sol else TONOS[i]
private val TONOS = listOf(C.sol, Color(0xFFFFE27D), Color(0xFFE07B45), Color(0xFFE9A9B8))
private fun oroDe(c: Color, y0: Float, y1: Float) = Brush.verticalGradient(listOf(lerp(c, Color.White, 0.18f), c, lerp(c, Color(0xFFB85A00), 0.28f)), y0, y1)

/**
 * Hoy, cada string en su curva: la hora que se mira, con una línea y un punto en cada una. Se distinguen por el tono y por el trazo. Con más de cuatro,
 * solo resalta el [elegido]. Al abrirse, lo que llenaba cada mesa ([partes]) se estira hasta ser el cerro de su curva.
 */
@Composable fun CurvasStrings(s: StringsHoy, partes: List<Float?>, elegido: Int?, cursor: () -> Float, modifier: Modifier = Modifier, abre: Abre = Cerrado) {
    val n = s.curvas.size; val pieza = remember { Path() }; val foco = List(n) { haciaF(if (elegido == null || elegido == it) 1f else 0f) }
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val base = 180 * u; val alto = 82 * u; val m = s.horas.size
        fun x(h: Float) = (17 + 206 * (h - s.desde) / (s.hasta - s.desde)) * u
        fun y(w: Float) = base - alto * w / s.tope
        class Trazo(val linea: Path, val area: Path, val sueltos: List<Offset>, val mesa: Banda?, val cerro: Banda)
        val trazos = s.curvas.mapIndexed { j, c ->
            val linea = Path(); val area = Path(); val sueltos = ArrayList<Offset>(); var i = 0
            while (i < m) { if (c.w[i].isNaN()) { i++; continue }; val p = ArrayList<Offset>(); while (i < m && !c.w[i].isNaN()) { p += Offset(x(s.horas[i] + 0.5f), y(c.w[i])); i++ }
                if (p.size == 1) sueltos += p[0] else { linea.curva(p, true); area.moveTo(p[0].x, base); area.curva(p, false); area.lineTo(p.last().x, base); area.close() } }
            val v = partes.getOrNull(j)?.coerceIn(0f, 1f); val arriba = Techo.ABAJO - (Techo.ABAJO - Techo.ARRIBA) * (v ?: 0f)
            Trazo(linea, area, sueltos, if (v == null || partes.size != n) null else Banda().mesa(Techo.x(n, j, 0f, arriba) * u, Techo.x(n, j, 1f, arriba) * u, arriba * u, Techo.x(n, j, 0f, Techo.ABAJO) * u, Techo.x(n, j, 1f, Techo.ABAJO) * u, Techo.ABAJO * u),
                Banda().cerro(x(s.horas[0] + 0.5f), x(s.horas[m - 1] + 0.5f), base) { k -> val t = k * (m - 1); val a = t.toInt().coerceAtMost(m - 1); val b = (a + 1).coerceAtMost(m - 1); y(mezcla(c.w[a].let { if (it.isNaN()) 0f else it }, c.w[b].let { if (it.isNaN()) 0f else it }, t - a)) - 0.5f })
        }
        val tonos = List(n) { tonoString(it, n) }; val oros = tonos.map { oroDe(it, Techo.ARRIBA * u, base) }; val luces = tonos.map { Brush.verticalGradient(listOf(it.copy(alpha = 0.34f), it.copy(alpha = 0.02f)), base - alto, base) }
        fun trazo(g: Float, vararg d: Float) = Stroke(g * u, cap = StrokeCap.Round, join = StrokeJoin.Round, pathEffect = if (d.isEmpty()) null else PathEffect.dashPathEffect(FloatArray(d.size) { d[it] * u }))
        val formas = if (n !in 2..4) List(n) { trazo(2.8f) } else listOf(trazo(2.8f), trazo(2.8f, 7f, 5.5f), trazo(3.2f, 0.1f, 5.5f), trazo(2.6f, 9f, 5f, 0.1f, 5f)); val sombra = trazo(5f)
        onDrawBehind {
            val o = abre.a().coerceIn(0f, 1f); val k = tramo(o, 0f, 0.8f); val hay = tramo(o, 0.65f, 1f)
            drawLine(C.celda3, Offset(x(s.desde), base + 3 * u), Offset(x(s.hasta), base + 3 * u), 2.4f * u, StrokeCap.Round, alpha = hay)
            // La luz de dentro, todas debajo; las líneas, encima, y la elegida la última.
            for (j in 0 until n) { val t = trazos[j]; val f = foco[j].value.coerceIn(0f, 1f); if (k < 1f && t.mesa != null) { pieza.mezcla(t.mesa, t.cerro, k); drawPath(pieza, oros[j], tramo(o, 0f, 0.15f) * (1 - tramo(o, 0.45f, 0.8f)) * mezcla(1f, 0.7f, k)) }; if (hay > 0f && f > 0f) drawPath(t.area, luces[j], hay * f * (if (n in 3..4) 0.55f else 1f)) }
            if (hay <= 0f) return@onDrawBehind
            for (v in 0..1) for (j in 0 until n) { val t = trazos[j]; val f = foco[j].value.coerceIn(0f, 1f); if ((f > 0.5f) != (v == 1)) continue; val a = hay * mezcla(0.32f, 1f, f)
                if (f > 0.5f) drawPath(t.linea, C.negro, 0.4f * a, sombra); drawPath(t.linea, tonos[j], a, formas[j]); for (q in t.sueltos) drawCircle(tonos[j], 2.2f * u, q, a) }
            val p = (cursor() - 0.5f).coerceIn(0f, m - 1f); val i = p.toInt().coerceAtMost(m - 1); val g = (i + 1).coerceAtMost(m - 1); val xx = x(mezcla(s.horas[i], s.horas[g], p - i) + 0.5f)
            drawLine(Color.White, Offset(xx, base + 3 * u - (alto + 12 * u) * hay), Offset(xx, base + 3 * u), 1.6f * u, StrokeCap.Round, alpha = hay)
            for (j in 0 until n) { val f = foco[j].value; if (f < 0.5f) continue; val a = s.curvas[j].w[i]; val b = s.curvas[j].w[g]; val v = if (p - i < 0.02f || b.isNaN()) (if (p - i < 0.5f) a else b) else if (a.isNaN()) b else mezcla(a, b, p - i); if (v.isNaN()) continue
                val q = Offset(xx, y(v)); drawCircle(C.negro, 6.2f * u, q, hay); drawCircle(Color.White, 4.6f * u, q, hay); drawCircle(tonos[j], 3.1f * u, q, hay) }
        }
    })
}
private val reflejos = listOf(Triple(64f, 104f, 0.8f), Triple(88f, 131f, 1f), Triple(52f, 158f, 0.9f), Triple(110f, 98f, 0.7f), Triple(134f, 160f, 0.9f), Triple(188f, 150f, 0.8f), Triple(101f, 166f, 0.7f))
