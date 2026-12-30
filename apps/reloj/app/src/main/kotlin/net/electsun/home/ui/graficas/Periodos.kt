package net.electsun.home.ui.graficas

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.lerp
import net.electsun.home.nucleo.Dia
import net.electsun.home.nucleo.Banda
import net.electsun.home.nucleo.medioAncho
import net.electsun.home.nucleo.mezcla
import net.electsun.home.nucleo.tramo
import net.electsun.home.nucleo.tramos
import net.electsun.home.ui.*

/** Tres anillos: qué parte de lo que gastó la casa salió del sol, de la batería y de la calle. */
@Composable fun Anillos(partes: List<Pair<Color, Double>>, sel: Int?, modifier: Modifier = Modifier, abre: Abre = Cerrado) {
    val foco by haciaF(sel?.toFloat() ?: -1f, Muelle.normal())
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val g = 17f * u; val c = Offset(size.width / 2, size.height / 2)
        val tintes = partes.map { (q, _) -> Brush.sweepGradient(0f to lerp(q, Color.White, 0.22f), 1f to q, center = c) }
        val sombra = List(partes.size) { i -> val r = (109f - i * 20.5f) * u; r }
        onDrawBehind {
            // Los trae el flujo enroscados; aquí primero sus carriles y al final ellos, encima de los que llegan.
            val o = abre.a(); val carril = tramo(o, 0.35f, 0.9f); val hay = tramo(o, 0.8f, 1f); if (o <= 0f) return@onDrawBehind
            partes.forEachIndexed { i, (q, v) ->
                val r = sombra[i]; val a = hay * if (sel == null || foco < 0) 1f else (1f - (kotlin.math.abs(foco - i)).coerceIn(0f, 1f) * 0.62f); val b = (360 * v).toFloat()
                arco(q, 0f, 360f, r, g, StrokeCap.Butt, 0.16f * carril)
                if (v > 0.004) {
                    withTransform({ rotate(-90f, c) }) { drawArc(tintes[i], 0f, b.coerceAtLeast(0.5f), false, Offset(c.x - r, c.y - r), Size(2 * r, 2 * r), a, Stroke(g, cap = StrokeCap.Round)) }
                    // La punta, con su sombra, se ve aunque el anillo dé casi la vuelta entera.
                    if (b > 300) { val f = punto(b, r); drawCircle(Color.Black, g / 2 + 1.6f * u, f, 0.35f * a); drawCircle(q, g / 2, f, a) }
                }
            }
        }
    })
}

class Par(val sol: Double?, val casa: Double?)
/** Una manera de poner los días: dónde cae cada barra contando desde hoy hacia atrás, qué ancha es y cuánto sube. */
private class Reparto(val x0: Float, val paso: Float, val w: Float, val suelo: Float, val aire: Float, val sol: Float, val casa: Float) { fun x(atras: Int) = x0 - paso * atras }
/**
 * Los días. Cerrado, siete barras del sol. Abierto, el sol hacia arriba y la casa hacia abajo en la misma escala; con el [mes], las siete se juntan y
 * por la izquierda entran las demás. Hoy, a rayas: aún no termina, y es donde acaba el cerro del día.
 */
@Composable fun Dias(semana: List<Par>, mes: List<Par>?, sel: Int?, modifier: Modifier = Modifier, abre: Abre = Cerrado, /** La barra del día que se venía viendo, contando desde hoy hacia atrás. */ cae: Int = 0) {
    val k = entrada(); val paso = LocalPaso.current; val sitios = LocalSitios.current; val d = mes ?: semana; val foco by haciaF((sel?.let { d.lastIndex - it } ?: 0).toFloat(), Muelle.normal())
    val zoom by haciaF(if (mes != null) 1f else 0f, Muelle.normal()); val ultimas = remember { arrayOf<List<Par>?>(null) }; if (mes != null) ultimas[0] = mes
    // El mes que se cerró solo dura lo que tarda en irse: después mandan los siete días de ahora.
    val yendose by remember { derivedStateOf { zoom > 0f } }; val todos = mes ?: ultimas[0]?.takeIf { yendose } ?: semana
    val hoyTrazo = remember { Path() }
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val cx = size.width / 2
        fun barras(): Reparto { val n = semana.size.coerceAtLeast(1); val p = 178 * u / n; val tope = semana.maxOfOrNull { it.sol ?: 0.0 }?.coerceAtLeast(0.1) ?: 1.0; val w = p * 0.74f; return Reparto(31 * u + p * (n - 1) + (p - w) / 2, p, w, 184 * u, 0f, (94 * u / tope).toFloat(), 0f) }
        fun dobles(d: List<Par>): Reparto {
            val n = d.size.coerceAtLeast(1); val p = 192f * u / n; val w = p * (if (n > 10) 0.66f else 0.76f); val y0 = 141f * u; val aire = (if (n > 10) 1.6f else 9.5f) * u; var esc = Float.MAX_VALUE
            // El día más alto llega hasta donde deja el círculo; los de las orillas tienen menos sitio y mandan en la escala.
            d.forEachIndexed { i, q -> val x = (i - (n - 1) / 2f) * p; val m = medioAncho(kotlin.math.abs(x) + w * 0.34f, 114 * u); val arriba = minOf(m + (y0 - 120 * u) - aire, 74 * u); val abajo = minOf(m - (y0 - 120 * u), 60 * u) - aire
                q.sol?.let { if (it > 0) esc = minOf(esc, arriba / it.toFloat()) }; q.casa?.let { if (it > 0) esc = minOf(esc, abajo / it.toFloat()) } }
            if (esc == Float.MAX_VALUE) esc = 60 * u; return Reparto(cx + (n - 1) / 2f * p - w / 2, p, w, y0, aire, esc, esc)
        }
        val g0 = barras(); val g1 = if (abre.monta) dobles(semana) else g0; val g2 = if (todos !== semana) dobles(todos) else g1; val h = Array(todos.size) { todos[todos.lastIndex - it] }
        val oro0 = Brush.verticalGradient(listOf(C.solClaro, C.sol, Color(0xFFE07E12)), 90 * u, 184 * u); val oro1 = Brush.verticalGradient(listOf(C.solClaro, C.sol), 67 * u, 141 * u)
        val luz = Brush.verticalGradient(0f to C.sol.copy(alpha = 0.88f), 0.55f to C.sol.copy(alpha = 0.42f), 1f to C.sol.copy(alpha = 0.04f), startY = 90 * u, endY = 194 * u)
        val rayas = Path().apply { var x = -size.width; while (x < size.width) { moveTo(x, size.height); lineTo(x + size.height, 0f); x += 5.6f * u } }; val raya = Stroke(2.7f * u); val filo = Stroke(1.5f * u)
        val punteado = Stroke(1.1f * u, pathEffect = PathEffect.dashPathEffect(floatArrayOf(2.5f * u, 2.5f * u)))
        val barraCae = Banda().also { b -> val a = ((h.getOrNull(cae)?.sol ?: 0.0) * g0.sol).toFloat().coerceAtLeast(g0.w * 0.5f); b.barra(g0.x(cae), g0.suelo - a, g0.w, a, g0.w * 0.42f) }
        fun DrawScope.aRayas(p: Path, caja: Float, a: Float) { drawPath(p, C.solCaja, caja * a); clipPath(p) { drawPath(rayas, C.sol, caja * a, raya) }; drawPath(p, C.solClaro, caja * a, filo) }
        onDrawBehind {
            val e = k(); val o = abre.a(); val z = zoom.coerceIn(-0.05f, 1.05f); val oo = o.coerceIn(0f, 1f); val tt = paso.t; val viene = tt > 0 && paso.entra != null && sitios.hayCerro; val p = if (viene) paso.llega else 1f; val n = semana.size
            // Hacia la batería, las barras se hunden en el agua que sube.
            val hunde = if (tt < 0 && paso.sale != null) paso.seVa else 0f; val hay = 1 - tramo(hunde, 0.35f, 0.9f)
            fun en(a: Float, b: Float, c: Float) = mezcla(mezcla(a, b, o), c, z)
            val suelo = en(g0.suelo, g1.suelo, g2.suelo) + hunde * 60 * u; val w = en(g0.w, g1.w, g2.w); val aire = en(g0.aire, g1.aire, g2.aire); val es = en(g0.sol, g1.sol, g2.sol); val ec = en(0f, g1.casa, g2.casa); val rad = CornerRadius(w * 0.4f, w * 0.4f)
            for (i in h.indices) {
                val x = en(g0.x(i), g1.x(i), g2.x(i)); if (x + w < 0) break; val q = h[i]
                // Entran de una en una: al llegar girando, desde hoy hacia atrás; si no, de izquierda a derecha.
                val f = if (viene) tramo(p, 0.15f + 0.08f * i, 0.6f + 0.06f * i) else (e * 1.5f - (n - 1 - minOf(i, n - 1)) * 0.5f / n).coerceIn(0f, 1.1f)
                val cerca = (1 - kotlin.math.abs(foco - i)).coerceIn(0f, 1f); val a = hay * mezcla(1f, 0.42f + 0.58f * cerca, oo) * (if (i >= n) z.coerceIn(0f, 1f) else 1f); val menor = w * mezcla(0.5f, 0.4f, oo)
                if (q.sol == null) { if (oo < 1f) drawCircle(C.tinta2, 2 * u, Offset(x + w / 2, suelo - 3 * u), 0.6f * a * (1 - oo)); if (oo > 0f) drawRoundRect(C.tinta2, Offset(x + u, suelo - aire - 12 * u), Size((w - 2 * u).coerceAtLeast(0f), 12 * u), rad, punteado, 0.6f * oo * hay) }
                else if (i == cae && viene && p < 1f) { hoyTrazo.mezcla(sitios.cerro, barraCae, p); drawPath(hoyTrazo, luz, 1 - p); if (i == 0) aRayas(hoyTrazo, p, a) else drawPath(hoyTrazo, oro0, p * a) }
                else if (i == 0) { val s = ((q.sol * es).toFloat() * f).coerceAtLeast(menor); val r = rad.x; hoyTrazo.rewind(); hoyTrazo.asAndroidPath().addRoundRect(x, suelo - aire - s, x + w, suelo - aire, r, r, android.graphics.Path.Direction.CW); aRayas(hoyTrazo, 1f, a) }
                else { val s = ((q.sol * es).toFloat() * f).coerceAtLeast(menor * f.coerceAtMost(1f)); if (oo < 1f) drawRoundRect(oro0, Offset(x, suelo - aire - s), Size(w, s), rad, alpha = a); if (oo > 0f) drawRoundRect(oro1, Offset(x, suelo - aire - s), Size(w, s), rad, alpha = a * oo) }
                if (oo > 0f && q.casa != null) { val s = (q.casa * ec).toFloat().coerceAtLeast(w * 0.4f) * oo; drawRoundRect(C.casa, Offset(x, suelo + aire), Size(w, s), rad, alpha = a * 0.92f * oo) }
            }
        }
    })
}

class DiaCortes(val leido: List<ClosedFloatingPointRange<Double>>, val cortes: List<ClosedFloatingPointRange<Double>>)
/**
 * Los cortes de la calle: una columna por día, 24 horas de alto con la medianoche arriba. Lo gris es lo leído; en rojo, a qué hora faltó. Cerrado, los
 * últimos siete; al abrirse se juntan y entran los del mes.
 */
@Composable fun Cortes(d: List<DiaCortes>, sel: Int?, modifier: Modifier = Modifier, abre: Abre = Cerrado) {
    val k = entrada(); val paso = LocalPaso.current; val foco by haciaF(sel?.toFloat() ?: -9f, Muelle.rapido())
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val n = d.size.coerceAtLeast(1); val m = minOf(7, n); val cx = size.width / 2; val p0 = 150 * u / m; val p1 = 190 * u / n; val w0 = 13 * u; val w1 = if (n > 10) p1 * 0.68f else 13 * u
        // Cada una por su sitio contando desde hoy: así las siete son siempre las mismas siete.
        val x0 = cx + 75 * u - (p0 + w0) / 2; val x1 = cx + 95 * u - (p1 + w1) / 2
        onDrawBehind {
            val o = abre.a(); val oo = o.coerceIn(0f, 1f); val e = k() * (if (paso.t > 0) tramo(1 - paso.t, 0.2f, 1f) else 1f); val w = mezcla(w0, w1, o); val alto = mezcla(92f, 108f, o) * u; val y0 = 86 * u
            for (i in d.indices) {
                val atras = n - 1 - i; val x = mezcla(x0 - p0 * atras, x1 - p1 * atras, o); if (x + w * 1.4f < 0 || (atras >= m && oo <= 0f)) continue; val q = d[i]; val hay = if (atras >= m) tramo(oo, 0f, 0.5f) else 1f
                val f = (e * 1.6f - (m - 1 - minOf(atras, m - 1)).toFloat() / m * 0.6f).coerceIn(0f, 1f); val cerca = (1 - kotlin.math.abs(foco - i)).coerceIn(0f, 1f) * oo; val ww = w * (1 + 0.7f * cerca); val xx = x - (ww - w) / 2; val r = CornerRadius(ww / 2, ww / 2)
                for (t in q.leido) drawRoundRect(lerp(C.celda3, C.calle, 0.75f * cerca), Offset(xx, y0 + (alto * t.start / 24).toFloat()), Size(ww, (alto * (t.endInclusive - t.start) / 24).toFloat() * f), r, alpha = hay)
                for (t in q.cortes) { val l = (alto * (t.endInclusive - t.start) / 24).toFloat().coerceAtLeast(ww); drawRoundRect(C.fallaViva, Offset(xx, y0 + (alto * t.start / 24).toFloat()), Size(ww, l), r, alpha = f * hay) }
            }
        }
    })
}

/** Los próximos días: un sol por día, tan grande como lo que se espera. El borde a puntos es lo más que podría dar. Salen del centro al abrirse. */
@Composable fun Soles(d: List<Triple<Double, Double, Double>?>, sel: Int, modifier: Modifier = Modifier, abre: Abre = Cerrado) {
    val giro by haciaF(sel.toFloat(), Muelle.normal()); val f = remember { Transforma(Formas.circulo, Formas.galleta12) }
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val n = d.size.coerceAtLeast(1); val tope = d.maxOfOrNull { it?.third ?: 0.0 }?.coerceAtLeast(0.1) ?: 1.0
        val oro = Brush.radialGradient(0f to Color(0xFFFFD27F), 0.6f to C.sol, 1f to Color(0xFFF28C1E), center = Offset(-0.25f, -0.3f), radius = 1.5f); val pts = PathEffect.dashPathEffect(floatArrayOf(0.1f, 3.6f * u))
        onDrawBehind {
            val o = abre.a(); val e = tramo(o, 0.15f, 1f); if (o <= 0.15f) return@onDrawBehind
            for (i in 0 until n) {
                val a = i * 360f / n - (1 - e) * 40; val c = punto(a, mezcla(20f, 86f, e) * u); val q = d[i]; val cerca = (1 - minOf(kotlin.math.abs(giro - i), n - kotlin.math.abs(giro - i))).coerceIn(0f, 1f)
                if (q == null) { drawCircle(C.tinta2, 9 * u, c, 0.6f, Stroke(1.4f * u, pathEffect = pts, cap = StrokeCap.Round)); continue }
                fun r(v: Double) = 29f * u * kotlin.math.sqrt(v / tope).toFloat() * (e * 1.5f - i * 0.07f).coerceIn(0f, 1.1f)
                drawCircle(C.solTrazo, r(q.third) + 1.5f * u, c, 0.35f + 0.6f * cerca, Stroke(1.5f * u, pathEffect = pts, cap = StrokeCap.Round))
                withTransform({ translate(c.x, c.y); val s = r(q.first); scale(s, s, Offset.Zero) }) { drawPath(f.en(1f), oro, 0.45f + 0.55f * cerca) }
            }
        }
    })
}

/** El sitio de la curva de la carga, en doscientos cuarentavos: hacia ahí se encoge el agua del tanque. */
const val CARGA_X = 14f; const val CARGA_ANCHO = 212f; const val CARGA_SUELO = 160f; const val CARGA_ALTO = 72f
/** La carga a lo largo del día, de borde a borde del reloj. Debajo, hacia arriba lo que entra y hacia abajo lo que sale. */
@Composable fun CargaDia(d: Dia, i: () -> Float, modifier: Modifier = Modifier, abre: Abre = Cerrado) {
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val x0 = CARGA_X * u; val ancho = CARGA_ANCHO * u; val base = CARGA_SUELO * u; val alto = CARGA_ALTO * u; val eje = 182 * u; val media = 15 * u
        fun x(t: Float) = x0 + ancho * t / 144
        val linea = Path(); val area = Path()
        for (t in tramos(d.soc, d.hasta)) {
            for (j in t) { val y = base - alto * d.soc[j] / 100; if (j == t.first) { linea.moveTo(x(j.toFloat()), y); area.moveTo(x(j.toFloat()), base); area.lineTo(x(j.toFloat()), y) } else linea.lineTo(x(j + 0.5f), y); area.lineTo(x(j + 0.5f), y) }
            area.lineTo(x(t.last + 0.5f), base); area.close()
        }
        val tope = (0 until d.hasta).maxOfOrNull { if (d.bateria[it].isNaN()) 0f else kotlin.math.abs(d.bateria[it]) }?.coerceAtLeast(300f) ?: 300f
        val agua = Brush.verticalGradient(0f to C.bateria.copy(alpha = 0.75f), 1f to C.bateria.copy(alpha = 0.10f), startY = base - alto, endY = base)
        val entra = FloatArray(48); for (b in 0 until 48) { var s = 0f; var n = 0; for (j in b * 3 until b * 3 + 3) if (j < d.hasta && !d.bateria[j].isNaN()) { s += d.bateria[j]; n++ }; entra[b] = if (n > 0) s / n / tope else Float.NaN }
        val rojas = tramos(d.sinLuz, d.hasta)
        onDrawBehind {
            // El agua del tanque ya trae la curva; encima llega lo fino.
            val o = abre.a(); val hay = tramo(o, 0.7f, 1f); val e = tramo(o, 0.4f, 1f); if (hay <= 0f) return@onDrawBehind
            for (r in rojas) drawRect(C.fallaViva, Offset(x(r.first.toFloat()), base - alto), Size(x(r.last + 1f) - x(r.first.toFloat()), alto), 0.16f * hay)
            drawContext.canvas.save(); drawContext.canvas.clipRect(0f, 0f, x0 + ancho * e, size.height)
            drawPath(area, agua, hay); drawPath(linea, C.bateriaTrazo, hay, style = Stroke(2.6f * u, cap = StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round))
            for (b in 0 until 48) { val v = entra[b]; if (v.isNaN()) continue; val l = (media * kotlin.math.abs(v)); if (l < 0.5f * u) drawCircle(C.celda4, 0.9f * u, Offset(x(b * 3 + 1.5f), eje)) else drawLine(if (v < 0) C.bateria else C.casa, Offset(x(b * 3 + 1.5f), eje + (if (v < 0) -1.5f else 1.5f) * u), Offset(x(b * 3 + 1.5f), eje + (if (v < 0) -l - 1.5f * u else l + 1.5f * u)), 2.8f * u, StrokeCap.Round) }
            drawContext.canvas.restore()
            for (r in rojas) drawLine(C.fallaViva, Offset(x(r.first.toFloat()), base), Offset(x(r.last + 1f), base), 2.6f * u, StrokeCap.Round, alpha = hay)
            val p = i(); val j = p.toInt().coerceIn(0, d.hasta - 1); val xx = x(p)
            drawLine(Color.White, Offset(xx, base - alto - 4 * u), Offset(xx, eje + media + 3 * u), 1.6f * u, StrokeCap.Round, alpha = 0.9f * hay)
            if (!d.soc[j].isNaN()) { val y = base - alto * d.soc[j] / 100; drawCircle(C.negro, 6 * u, Offset(xx, y), hay); drawCircle(Color.White, 4.2f * u, Offset(xx, y), hay) }
        }
    })
}
