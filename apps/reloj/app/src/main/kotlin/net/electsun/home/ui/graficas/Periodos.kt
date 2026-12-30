package net.electsun.home.ui.graficas

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.lerp
import net.electsun.home.nucleo.Dia
import net.electsun.home.nucleo.medioAncho
import net.electsun.home.nucleo.tramos
import net.electsun.home.ui.C
import net.electsun.home.ui.Formas
import net.electsun.home.ui.Muelle
import net.electsun.home.ui.Transforma
import net.electsun.home.ui.entrada
import net.electsun.home.ui.haciaF

/** Tres anillos: qué parte de lo que gastó la casa salió del sol, de la batería y de la calle. */
@Composable fun Anillos(partes: List<Pair<Color, Double>>, sel: Int?, modifier: Modifier = Modifier) {
    val k = entrada(); val foco by haciaF(sel?.toFloat() ?: -1f, Muelle.normal())
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val g = 17f * u; val c = Offset(size.width / 2, size.height / 2)
        val tintes = partes.map { (q, _) -> Brush.sweepGradient(0f to lerp(q, Color.White, 0.22f), 1f to q, center = c) }
        val sombra = List(partes.size) { i -> val r = (109f - i * 20.5f) * u; r }
        onDrawBehind {
            val e = k()
            partes.forEachIndexed { i, (q, v) ->
                val r = sombra[i]; val a = if (sel == null || foco < 0) 1f else (1f - (kotlin.math.abs(foco - i)).coerceIn(0f, 1f) * 0.62f); val b = (360 * v).toFloat() * e
                arco(q, 0f, 360f, r, g, StrokeCap.Butt, 0.16f)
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
/** Los días: hacia arriba lo que dio el sol y hacia abajo lo que gastó la casa, en la misma escala. Hoy, a rayas: aún no termina. */
@Composable fun Doble(d: List<Par>, sel: Int, modifier: Modifier = Modifier) {
    val k = entrada(); val foco by haciaF(sel.toFloat(), Muelle.normal())
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val n = d.size.coerceAtLeast(1); val paso = 192f * u / n; val w = paso * (if (n > 10) 0.66f else 0.76f); val y0 = 141f * u; val aire = (if (n > 10) 1.6f else 9.5f) * u
        val tope = d.maxOfOrNull { maxOf(it.sol ?: 0.0, it.casa ?: 0.0) }?.coerceAtLeast(0.5) ?: 1.0
        // El día más alto llega hasta donde deja el círculo; los de las orillas tienen menos sitio y mandan en la escala.
        var esc = Float.MAX_VALUE
        d.forEachIndexed { i, p -> val x = (i - (n - 1) / 2f) * paso; val m = medioAncho(kotlin.math.abs(x) + w * 0.34f, 114 * u)
            val arriba = minOf(m + (y0 - 120 * u) - aire, 74 * u); val abajo = minOf(m - (y0 - 120 * u), 60 * u) - aire
            p.sol?.let { if (it > 0) esc = minOf(esc, arriba / it.toFloat()) }; p.casa?.let { if (it > 0) esc = minOf(esc, abajo / it.toFloat()) } }
        if (esc == Float.MAX_VALUE) esc = (60 * u / tope).toFloat()
        val oro = Brush.verticalGradient(listOf(C.solClaro, C.sol), y0 - 74 * u, y0); val rayas = Path().apply { var x = -size.width; while (x < size.width) { moveTo(x, size.height); lineTo(x + size.height, 0f); x += 5.2f * u } }
        val recorte = Path(); val rad = (w * 0.38f).let { CornerRadius(it, it) }
        onDrawBehind {
            val e = k()
            d.forEachIndexed { i, p ->
                val x = size.width / 2 + (i - (n - 1) / 2f) * paso - w / 2; val cerca = (1 - kotlin.math.abs(foco - i)).coerceIn(0f, 1f); val a = 0.42f + 0.58f * cerca; val f = (e * 1.5f - i * 0.5f / n).coerceIn(0f, 1.1f); val hoy = i == n - 1
                val hs = ((p.sol ?: 0.0) * esc * f).toFloat().coerceAtLeast(w * 0.4f); val hc = ((p.casa ?: 0.0) * esc * f).toFloat().coerceAtLeast(w * 0.4f)
                if (p.sol == null) drawRoundRect(C.tinta2, Offset(x + u, y0 - aire - 12 * u), Size(w - 2 * u, 12 * u), rad, Stroke(1.1f * u, pathEffect = PathEffect.dashPathEffect(floatArrayOf(2.5f * u, 2.5f * u))), 0.6f)
                else if (hoy) { recorte.rewind(); recorte.addRoundRect(androidx.compose.ui.geometry.RoundRect(x, y0 - aire - hs, x + w, y0 - aire, rad)); clipPath(recorte) { drawRect(C.solCaja, alpha = a); drawPath(rayas, C.sol, a, Stroke(2.6f * u)) }; drawPath(recorte, C.sol, a, Stroke(1.4f * u)) }
                else drawRoundRect(oro, Offset(x, y0 - aire - hs), Size(w, hs), rad, alpha = a)
                if (p.casa != null) drawRoundRect(C.casa, Offset(x, y0 + aire), Size(w, hc), rad, alpha = a * 0.92f)
            }
        }
    })
}

class DiaCortes(val leido: List<ClosedFloatingPointRange<Double>>, val cortes: List<ClosedFloatingPointRange<Double>>)
/** Los cortes de la calle: una columna por día, 24 horas de alto con la medianoche arriba. Lo gris es lo leído; en rojo, a qué hora faltó. */
@Composable fun Cortes(d: List<DiaCortes>, sel: Int?, modifier: Modifier = Modifier) {
    val k = entrada(); val foco by haciaF(sel?.toFloat() ?: -9f, Muelle.rapido())
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val n = d.size.coerceAtLeast(1); val ancho = (if (n > 10) 190 else 150) * u; val paso = ancho / n; val x0 = size.width / 2 - ancho / 2; val w = if (n > 10) paso * 0.68f else 13 * u; val y0 = 86 * u; val alto = (if (n > 10) 108 else 92) * u
        onDrawBehind {
            val e = k()
            d.forEachIndexed { i, q ->
                val x = x0 + paso * i + (paso - w) / 2; val f = (e * 1.6f - i.toFloat() / n * 0.6f).coerceIn(0f, 1f); val cerca = (1 - kotlin.math.abs(foco - i)).coerceIn(0f, 1f); val m = 1 + 0.7f * cerca; val ww = w * m; val xx = x - (ww - w) / 2
                for (t in q.leido) drawRoundRect(lerp(C.celda3, C.calle, 0.75f * cerca), Offset(xx, y0 + (alto * t.start / 24).toFloat()), Size(ww, (alto * (t.endInclusive - t.start) / 24).toFloat() * f), CornerRadius(ww / 2, ww / 2))
                for (t in q.cortes) { val l = (alto * (t.endInclusive - t.start) / 24).toFloat().coerceAtLeast(ww); drawRoundRect(C.fallaViva, Offset(xx, y0 + (alto * t.start / 24).toFloat()), Size(ww, l), CornerRadius(ww / 2, ww / 2), alpha = f) }
            }
        }
    })
}

/** Los próximos días: un sol por día, tan grande como lo que se espera. El borde a puntos es lo más que podría dar. */
@Composable fun Soles(d: List<Triple<Double, Double, Double>?>, sel: Int, modifier: Modifier = Modifier) {
    val k = entrada(); val foco = remember { d.indices.map { Animatable(0f) } }; val giro by haciaF(sel.toFloat(), Muelle.normal()); val f = remember { Transforma(Formas.circulo, Formas.galleta12) }
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val n = d.size.coerceAtLeast(1); val tope = d.maxOfOrNull { it?.third ?: 0.0 }?.coerceAtLeast(0.1) ?: 1.0
        val oro = Brush.radialGradient(0f to Color(0xFFFFD27F), 0.6f to C.sol, 1f to Color(0xFFF28C1E), center = Offset(-0.25f, -0.3f), radius = 1.5f); val pts = PathEffect.dashPathEffect(floatArrayOf(0.1f, 3.6f * u))
        onDrawBehind {
            val e = k(); if (foco.isEmpty()) return@onDrawBehind
            for (i in 0 until n) {
                val a = i * 360f / n; val c = punto(a, 86 * u); val q = d[i]; val cerca = (1 - minOf(kotlin.math.abs(giro - i), n - kotlin.math.abs(giro - i))).coerceIn(0f, 1f)
                if (q == null) { drawCircle(C.tinta2, 9 * u, c, 0.6f, Stroke(1.4f * u, pathEffect = pts, cap = StrokeCap.Round)); continue }
                fun r(v: Double) = 29f * u * kotlin.math.sqrt(v / tope).toFloat() * (e * 1.5f - i * 0.07f).coerceIn(0f, 1.1f)
                drawCircle(C.solTrazo, r(q.third) + 1.5f * u, c, 0.35f + 0.6f * cerca, Stroke(1.5f * u, pathEffect = pts, cap = StrokeCap.Round))
                withTransform({ translate(c.x, c.y); val s = r(q.first); scale(s, s, Offset.Zero) }) { drawPath(f.en(1f), oro, 0.45f + 0.55f * cerca) }
            }
        }
    })
}

/** La carga a lo largo del día, de borde a borde del reloj. Debajo, hacia arriba lo que entra y hacia abajo lo que sale. */
@Composable fun CargaDia(d: Dia, i: () -> Float, modifier: Modifier = Modifier) {
    val k = entrada()
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val x0 = 14 * u; val ancho = 212 * u; val base = 160 * u; val alto = 72 * u; val eje = 182 * u; val media = 15 * u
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
            val e = k().coerceIn(0f, 1f)
            for (r in rojas) drawRect(C.fallaViva, Offset(x(r.first.toFloat()), base - alto), Size(x(r.last + 1f) - x(r.first.toFloat()), alto), 0.16f)
            drawContext.canvas.save(); drawContext.canvas.clipRect(0f, 0f, x0 + ancho * e, size.height)
            drawPath(area, agua); drawPath(linea, C.bateriaTrazo, style = Stroke(2.6f * u, cap = StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round))
            for (b in 0 until 48) { val v = entra[b]; if (v.isNaN()) continue; val l = (media * kotlin.math.abs(v)); if (l < 0.5f * u) drawCircle(C.celda4, 0.9f * u, Offset(x(b * 3 + 1.5f), eje)) else drawLine(if (v < 0) C.bateria else C.casa, Offset(x(b * 3 + 1.5f), eje + (if (v < 0) -1.5f else 1.5f) * u), Offset(x(b * 3 + 1.5f), eje + (if (v < 0) -l - 1.5f * u else l + 1.5f * u)), 2.8f * u, StrokeCap.Round) }
            drawContext.canvas.restore()
            for (r in rojas) drawLine(C.fallaViva, Offset(x(r.first.toFloat()), base), Offset(x(r.last + 1f), base), 2.6f * u, StrokeCap.Round)
            val p = i(); val j = p.toInt().coerceIn(0, d.hasta - 1); val xx = x(p)
            drawLine(Color.White, Offset(xx, base - alto - 4 * u), Offset(xx, eje + media + 3 * u), 1.6f * u, StrokeCap.Round, alpha = 0.9f)
            if (!d.soc[j].isNaN()) { val y = base - alto * d.soc[j] / 100; drawCircle(C.negro, 6 * u, Offset(xx, y)); drawCircle(Color.White, 4.2f * u, Offset(xx, y)) }
        }
    })
}
