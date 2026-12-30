package net.electsun.home.ui.graficas

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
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
import net.electsun.home.nucleo.Dia
import net.electsun.home.nucleo.TRAMOS
import net.electsun.home.nucleo.tramos
import net.electsun.home.ui.C
import net.electsun.home.ui.entrada
import net.electsun.home.ui.haciaF
import net.electsun.home.ui.segundos
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin

/** Una curva que pasa por sus puntos sin picos: cada media hora, la media de lo leído. */
private fun Path.curva(p: List<Offset>, empieza: Boolean) {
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

/**
 * El día de lado a lado del reloj: el sol, lleno; la casa, una línea. Lo previsto, a puntos, y en rojo sobre el suelo cuando no hubo luz. Un hueco es
 * un hueco. [cursor]: el momento que se mira, en tramos.
 */
@Composable fun LineaDia(d: Dia, cursor: (() -> Float)?, modifier: Modifier = Modifier) {
    val k = entrada()
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val base = 194 * u; val alto = 104 * u; val junta = if (cursor == null) 6 else 3; val x0 = 6 * u; val ancho = 228 * u
        fun x(t: Float) = x0 + ancho * t / TRAMOS
        val pt = { t: Float, v: Float -> Offset(x(t), base - alto * v / d.tope) }
        val area = Path(); val sol = Path(); val casa = Path()
        for (t in tramos(d.sol, d.hasta)) { val p = puntos(d.sol, t, junta, pt); area.moveTo(p.first().x, base); area.curva(p, false); area.lineTo(p.last().x, base); area.close(); sol.curva(p, true) }
        for (t in tramos(d.casa, d.hasta)) casa.curva(puntos(d.casa, t, junta, pt), true)
        val luz = Brush.verticalGradient(0f to C.sol.copy(alpha = 0.88f), 0.55f to C.sol.copy(alpha = 0.42f), 1f to C.sol.copy(alpha = 0.04f), startY = base - alto, endY = base)
        val previstos = (d.hasta + 2 until TRAMOS step 4).mapNotNull { i -> d.previsto[i].takeIf { !it.isNaN() && it > d.tope * 0.02f }?.let { pt(i + 0.5f, it) } }
        val rojas = tramos(d.sinLuz, d.hasta); val huecos = ArrayList<IntRange>(); var a = 0
        while (a < d.hasta) { if (!d.sol[a].isNaN() || !d.casa[a].isNaN()) { a++; continue }; val b = a; while (a < d.hasta && d.sol[a].isNaN() && d.casa[a].isNaN()) a++; huecos += b until a }
        val ultimo = (d.hasta - 1 downTo 0).firstOrNull { !d.sol[it].isNaN() || !d.casa[it].isNaN() } ?: 0
        val fin = floatArrayOf(cola(d.casa, ultimo, junta), cola(d.sol, ultimo, junta)); val corta = PathEffect.dashPathEffect(floatArrayOf(2 * u, 4 * u))
        onDrawBehind {
            val e = k().coerceIn(0f, 1f)
            drawLine(C.celda3, Offset(0f, base + 4 * u), Offset(size.width, base + 4 * u), 2.4f * u, StrokeCap.Round)
            clipRect(right = x0 + ancho * e) {
                drawPath(area, luz); drawPath(sol, C.solClaro, style = Stroke(2.8f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
                drawPath(casa, C.negro, 0.35f, Stroke(4.6f * u, cap = StrokeCap.Round, join = StrokeJoin.Round)); drawPath(casa, C.casa, style = Stroke(2.2f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            for (o in previstos) drawCircle(C.solTrazo, 1.3f * u, o, 0.75f * e)
            for (r in rojas) drawLine(C.fallaViva, Offset(x(r.first.toFloat()), base + 4 * u), Offset(x(r.last + 1f), base + 4 * u), 4.4f * u, StrokeCap.Round)
            for (r in huecos) drawLine(C.tinta2, Offset(x(r.first.toFloat()), base - 5 * u), Offset(x(r.last + 1f), base - 5 * u), 1.3f * u, pathEffect = corta, alpha = 0.7f)
            val t = cursor?.invoke() ?: (ultimo + 1f); val j = t.toInt().coerceIn(0, d.hasta - 1); val xx = x(t); val vc = if (cursor == null) fin[0] else d.casa[j]; val vs = if (cursor == null) fin[1] else d.sol[j]
            if (cursor != null) drawLine(Color.White, Offset(xx, base - alto - 7 * u), Offset(xx, base + 4 * u), 1.6f * u, StrokeCap.Round)
            for (z in 0..1) { val v = if (z == 0) vc else vs; if (v.isNaN()) continue; val q = if (z == 0) C.casa else C.sol; val o = Offset(xx, base - alto * v / d.tope); drawCircle(C.negro, 6.4f * u, o, e); drawCircle(Color.White, 4.7f * u, o, e); drawCircle(q, 3.1f * u, o, e) }
        }
    })
}

/** Una barra gorda por día. Hoy va a rayas: aún no termina. */
@Composable fun Barras(v: List<Double?>, modifier: Modifier = Modifier) {
    val k = entrada()
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val n = v.size.coerceAtLeast(1); val paso = 178 * u / n; val w = paso * 0.74f; val base = 184 * u; val alto = 94 * u; val tope = v.filterNotNull().maxOrNull()?.coerceAtLeast(0.1) ?: 1.0; val rad = CornerRadius(w * 0.42f, w * 0.42f)
        val oro = Brush.verticalGradient(listOf(C.solClaro, C.sol, Color(0xFFE07E12)), base - alto, base); val rayas = Path().apply { var x = -size.width; while (x < size.width) { moveTo(x, size.height); lineTo(x + size.height, 0f); x += 6 * u } }; val forma = Path()
        onDrawBehind {
            val e = k()
            v.forEachIndexed { i, q ->
                val x = 31 * u + paso * i + (paso - w) / 2; val h = ((q ?: 0.0) / tope * alto).toFloat() * (e * 1.5f - i * 0.5f / n).coerceIn(0f, 1.1f)
                if (q == null) { drawCircle(C.tinta2, 2 * u, Offset(x + w / 2, base - 3 * u), 0.6f); return@forEachIndexed }
                val hh = h.coerceAtLeast(w * 0.5f)
                if (i < n - 1) drawRoundRect(oro, Offset(x, base - hh), Size(w, hh), rad)
                else { forma.rewind(); forma.addRoundRect(RoundRect(x, base - hh, x + w, base, rad)); clipPath(forma) { drawRect(C.solCaja); drawPath(rayas, C.sol, style = Stroke(2.8f * u)) }; drawPath(forma, C.solClaro, style = Stroke(1.6f * u)) }
            }
        }
    })
}

/**
 * Los paneles en el techo. Cada columna es una entrada del inversor y se enciende de abajo arriba según lo que da frente a la mejor y frente al
 * tope; con sol, un reflejo los recorre.
 */
@Composable fun Paneles(partes: List<Float?>, corre: Boolean, modifier: Modifier = Modifier) {
    val k = entrada(); val t = segundos(corre && partes.any { (it ?: 0f) > 0.02f }); val n = partes.size.coerceAtLeast(1)
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val filas = 4; val porColumna = if (n <= 2) 3 else if (n <= 4) 2 else 1; val cols = n * porColumna
        val yA = 88 * u; val yB = 180 * u; val mA = 60 * u; val mB = 101 * u
        // Perspectiva: las filas de atrás, más bajas y más juntas.
        fun v(f: Float): Float { val z = 1f / (1.62f - 0.62f * f); return (z - 1 / 1.62f) / (1 - 1 / 1.62f) }
        fun p(x: Float, f: Float): Offset { val q = v(f); val m = mA + (mB - mA) * q; return Offset(size.width / 2 + (x * 2 - 1) * m, yA + (yB - yA) * q) }
        val hueco = 0.045f; val junta = 0.012f
        fun celda(c: Int, f: Int): Path { val s = c / porColumna; val lx = if (c % porColumna == 0 && s > 0) junta else 0f; val a = (c + 0.05f) / cols + lx; val b = (c + 0.95f) / cols; val y = (f + hueco) / filas; val z = (f + 1 - hueco) / filas
            return Path().apply { p(a, y).let { moveTo(it.x, it.y) }; p(b, y).let { lineTo(it.x, it.y) }; p(b, z).let { lineTo(it.x, it.y) }; p(a, z).let { lineTo(it.x, it.y) }; close() } }
        val celdas = List(cols) { c -> List(filas) { f -> celda(c, f) } }; val marco = Path().apply { p(-0.02f, -0.03f).let { moveTo(it.x, it.y) }; p(1.02f, -0.03f).let { lineTo(it.x, it.y) }; p(1.02f, 1.03f).let { lineTo(it.x, it.y) }; p(-0.02f, 1.03f).let { lineTo(it.x, it.y) }; close() }
        val vidrio = Brush.linearGradient(listOf(Color(0xFF2A4F96), Color(0xFF142C63)), Offset(0f, yA), Offset(size.width, yB)); val oro = Brush.verticalGradient(listOf(C.solClaro, C.sol, Color(0xFFE8871A)), yA, yB)
        val todas = Path().apply { for (c in celdas) for (q in c) addPath(q) }; val brillo = Path()
        onDrawBehind {
            val e = k().coerceIn(0f, 1.05f)
            drawPath(marco, Color(0xFF0B1530)); drawPath(marco, Color(0xFF5B76B5), style = Stroke(1.5f * u, join = StrokeJoin.Round))
            for (c in 0 until cols) { val q = partes.getOrNull(c / porColumna)
                for (f in 0 until filas) { val i = filas - 1 - f; val lleno = (((q ?: 0f) * e) * filas - i).coerceIn(0f, 1f); drawPath(celdas[c][f], vidrio, if (q == null) 0.35f else 1f); if (lleno > 0.02f) drawPath(celdas[c][f], oro, 0.25f + 0.75f * lleno) } }
            if (partes.any { (it ?: 0f) > 0.02f }) { val s = ((t() * 0.22f + 0.35f) % 1.6f) * size.width * 1.1f - size.width * 0.3f
                brillo.rewind(); brillo.moveTo(s, yB + 9 * u); brillo.lineTo(s + 26 * u, yB + 9 * u); brillo.lineTo(s + 74 * u, yA - 9 * u); brillo.lineTo(s + 48 * u, yA - 9 * u); brillo.close(); clipPath(todas) { drawPath(brillo, Color.White, 0.30f) } }
            // Las patas, para que se entienda que están inclinados.
            for (x in floatArrayOf(0.1f, 0.9f)) { val a = p(x, 1.03f); drawLine(Color(0xFF5B76B5), a, Offset(a.x, a.y + 9 * u), 2.4f * u, StrokeCap.Round) }
        }
    })
}

/**
 * Lo que hace el inversor: por la izquierda entra corriente continua, una línea recta a golpes; por la derecha sale alterna, una onda tan alta como
 * lo que carga. Parado, las dos se quedan quietas.
 */
@Composable fun Onda(entra: Color, sale: Color, parte: Float, alReves: Boolean, falla: Boolean, corre: Boolean, modifier: Modifier = Modifier) {
    val activo = parte > 0.004f; val t = segundos(corre && activo); val amp by haciaF(if (activo) 0.28f + 0.72f * parte.coerceIn(0f, 1f) else 0f); val k = entrada()
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val y = 116 * u; val onda = Path(); val medio = 34 * u; val alto = 42 * u; val c = size.width / 2
        val cuerpo = Brush.verticalGradient(listOf(Color(0xFFF7FAFF), Color(0xFFCBD7EA)), y - alto, y + alto); val g = 5.2f * u
        val entraT = Brush.horizontalGradient(listOf(entra.copy(alpha = 0f), entra), 0f, 40 * u); val saleT = Brush.horizontalGradient(listOf(sale, sale.copy(alpha = 0f)), size.width - 40 * u, size.width); val sombra = Brush.radialGradient(listOf(entra.copy(alpha = 0.30f), Color.Transparent), Offset(c, y), 92 * u)
        val golpes = floatArrayOf(11 * u, 9 * u)
        fun seno(p: Path, a: Float, b: Float, alt: Float, largo: Float, fase: Float) { p.rewind(); var x = a; while (x <= b) { val q = y + alt * sin((x - a) / largo * 2 * PI.toFloat() - fase); if (x == a) p.moveTo(x, q) else p.lineTo(x, q); x += 1.5f * u } }
        onDrawBehind {
            val e = k().coerceIn(0f, 1f); val s = t() * (if (alReves) -1 else 1)
            if (activo) drawCircle(sombra, 92 * u, Offset(c, y), e)
            drawLine(entra, Offset(0f, y), Offset(c - medio, y), g, alpha = 0.22f)
            if (activo) drawLine(entraT, Offset(0f, y), Offset(c - medio, y), g, StrokeCap.Butt, PathEffect.dashPathEffect(golpes, -s * 34 * u))
            seno(onda, c + medio, size.width, 22 * u * amp * e, 44 * u, s * 5); drawPath(onda, if (activo) saleT else saleT, if (activo) 1f else 0.4f, Stroke(g * 0.9f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            // La caja, con su pantalla.
            for (x in floatArrayOf(-14f, 0f, 14f)) drawLine(Color(0xFF8593AA), Offset(c + x * u, y + alto), Offset(c + x * u, y + alto + 7 * u), 4 * u, StrokeCap.Round)
            drawRoundRect(cuerpo, Offset(c - medio, y - alto), Size(2 * medio, 2 * alto), CornerRadius(14 * u, 14 * u)); drawRoundRect(Color(0xFF0B1628), Offset(c - 25 * u, y - 32 * u), Size(50 * u, 42 * u), CornerRadius(9 * u, 9 * u))
            drawCircle(if (falla) C.fallaViva else if (activo) Color(0xFF35B36B) else Color(0xFF97A6BF), 3 * u, Offset(c, y + 26 * u)); if (activo && !falla) drawCircle(Color(0xFF35B36B), (3 + 3.5f * abs(sin(t() * 1.6f))) * u, Offset(c, y + 26 * u), 0.25f)
        }
    })
}
