package net.electsun.home.ui.graficas

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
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
import net.electsun.home.nucleo.Dia
import net.electsun.home.nucleo.medioAncho
import net.electsun.home.nucleo.mezcla
import net.electsun.home.nucleo.nivelCirculo
import net.electsun.home.nucleo.tramo
import net.electsun.home.ui.*
import kotlin.math.PI
import kotlin.math.sin
import kotlin.random.Random

/**
 * La esfera entera es la batería: el agua llega a la altura que llena ese tanto por ciento del círculo. Al cargar suben burbujas; en uso, la ola
 * es más viva. Las marcas de los lados son la reserva. Lo que se escribe encima cambia de color justo donde lo cubre el agua. Al llegar desde la semana
 * el agua sube y la cubre; al seguir, baja y deja ver los paneles. Al abrirse, la superficie se vuelve la curva de la carga del [dia].
 */
@Composable fun Tanque(soc: Double?, w: Double?, reserva: Double?, corre: Boolean, modifier: Modifier = Modifier, dia: Dia? = null, abre: Abre = Cerrado, contenido: @Composable (mojado: Boolean) -> Unit) {
    val nivel by haciaF(((soc ?: 0.0) / 100).toFloat(), Muelle.calmo()); val k = entrada(soc != null); val t = segundos(corre && soc != null && !abre.monta); val agua = remember { Path() }; val detras = remember { Path() }
    val paso = LocalPaso.current; val sitios = LocalSitios.current; val cargando = (w ?: 0.0) < -50; val usando = (w ?: 0.0) > 50; val memoria = remember { floatArrayOf(-1f, 0f) }
    // La curva del día en los mismos puntos que la ola.
    val curva = remember(dia, abre.monta) { if (!abre.monta || dia == null) null else FloatArray(OLA + 1).also { c -> var v = Float.NaN; for (i in 0..OLA) { val j = (i * dia.hasta / OLA).coerceIn(0, dia.hasta - 1); if (!dia.soc[j].isNaN()) v = dia.soc[j]; c[i] = v }; val p = c.firstOrNull { !it.isNaN() } ?: 0f; for (i in 0..OLA) if (c[i].isNaN()) c[i] = p } }
    // Qué parte del agua hay: sube al llegar y baja al irse.
    fun lleno(): Float { val x = paso.t; return if (x > 0) paso.llega else if (x < 0) 1 - paso.seVa else 1f }
    fun altura(p: Float): Float { if (memoria[0] != p) { memoria[0] = p; memoria[1] = nivelCirculo(p) }; return memoria[1] }
    // La ola se calcula una vez por cuadro y la usan el dibujo y el recorte del texto.
    fun ola(p: Path, ancho: Float, alto: Float, desfase: Float, mas: Float) {
        val r = ancho / 2; val h = lleno(); val o = abre.a().coerceIn(0f, 1f); val u = ancho / 240; val c = curva
        val y0 = alto / 2 - altura(nivel * k().coerceIn(0f, 1f)) * r; val y1 = mezcla(alto + 8 * u, y0, h); val amp = (if (nivel <= 0.005f || nivel > 0.985f) (if (h < 1f) 0.011f else 0f) else if (usando) 0.016f else 0.011f) * ancho * (1 + 1.6f * sin(h * PI.toFloat())) * (1 - o); val s = t()
        val fin = if (dia != null && c != null) mezcla(ancho, (CARGA_X + CARGA_ANCHO * dia.hasta / 144f) * u, o) else ancho; val ini = if (c != null) mezcla(0f, CARGA_X * u, o) else 0f; val suelo = if (c != null) mezcla(alto, CARGA_SUELO * u, o) else alto
        p.rewind(); p.moveTo(ini, suelo)
        for (i in 0..OLA) { val x = ancho * i / OLA; val y = y1 + mas + amp * (sin(x / ancho * 2.6f * PI.toFloat() + s * 1.6f + desfase + h * 3) + 0.45f * sin(x / ancho * 5.2f * PI.toFloat() - s * 2.1f + desfase)); p.lineTo(mezcla(ini, fin, i / OLA.toFloat()), if (c != null) mezcla(y, (CARGA_SUELO - CARGA_ALTO * c[i] / 100) * u, o) else y) }
        p.lineTo(fin, suelo); p.close()
    }
    // Cada capa se redibuja cuando le toca, no en orden: quien se asoma sobre el agua la pide, en vez de usar la que quedó dibujada.
    SideEffect { sitios.agua = if (soc == null) null else { p, x, y -> ola(p, x, y, 0f, 0f) } }
    Box(modifier.fillMaxSize()) {
        Spacer(Modifier.fillMaxSize().drawWithCache {
            val u = size.minDimension / 240; val aire = Brush.radialGradient(0f to Color(0xFF0B2A3B), 0.75f to Color(0xFF061722), 1f to Color(0xFF020A10))
            val hondo = Brush.verticalGradient(0f to Color(0xFF6FD0FB), 0.35f to C.bateria, 1f to Color(0xFF0D6FA6)); val fino = Brush.verticalGradient(0f to C.bateria.copy(alpha = 0.75f), 1f to C.bateria.copy(alpha = 0.10f), startY = (CARGA_SUELO - CARGA_ALTO) * u, endY = CARGA_SUELO * u)
            val az = Random(3); val burbujas = List(11) { floatArrayOf(0.18f + az.nextFloat() * 0.64f, az.nextFloat(), 1.2f + az.nextFloat() * 2.6f, 0.10f + az.nextFloat() * 0.13f) }
            val trazos = PathEffect.dashPathEffect(floatArrayOf(4 * u, 4 * u)); val yr = reserva?.let { size.height / 2 - nivelCirculo((it / 100).toFloat()) * size.width / 2 }
            onDrawBehind {
                val h = lleno(); val o = abre.a().coerceIn(0f, 1f); val junto = paso.t == 0f || (if (paso.t > 0) paso.entra else paso.sale) != null; val cierra = 1 - tramo(o, 0f, 0.8f)
                drawRect(aire, alpha = (if (junto) tramo(h, 0.45f, 1f) else 1f) * cierra)
                if (soc != null) {
                    if (cierra > 0f) { ola(detras, size.width, size.height, 2.1f, -3.5f * u); drawPath(detras, C.bateriaTrazo, 0.32f * cierra) }
                    ola(agua, size.width, size.height, 0f, 0f); if (o < 1f) drawPath(agua, hondo, 1 - tramo(o, 0.05f, 0.6f)); if (o > 0f) drawPath(agua, fino, tramo(o, 0f, 0.4f) * (1 - tramo(o, 0.85f, 1f)))
                    if (cargando && cierra > 0f) clipPath(agua) { val s = t(); for (b in burbujas) { val y = 1 - ((b[1] + s * b[3]) % 1f); drawCircle(Color.White, b[2] * u, Offset((b[0] + 0.012f * sin(s * 2 + b[1] * 9)) * size.width, y * size.height), 0.30f * y * cierra) } }
                }
                if (yr != null) { val m = medioAncho(yr - size.height / 2, size.width / 2 - 5 * u); val q = if (soc != null && soc > reserva) C.sobreBateria else C.bateriaTrazo; val a = 0.6f * cierra * tramo(h, 0.7f, 1f); for (i in 0..1) { val s = i * 2 - 1; drawLine(q, Offset(size.width / 2 + s * m, yr), Offset(size.width / 2 + s * (m - 24 * u), yr), 1.8f * u, pathEffect = trazos, alpha = a) } }
            }
        })
        if (soc != null) {
            Box(Modifier.fillMaxSize().drawWithContent { t(); paso.t; abre.a(); nivel; k(); clipPath(agua, ClipOp.Difference) { this@drawWithContent.drawContent() } }) { contenido(false) }
            Box(Modifier.fillMaxSize().drawWithContent { t(); paso.t; abre.a(); nivel; k(); clipPath(agua) { this@drawWithContent.drawContent() } }) { contenido(true) }
        } else contenido(false)
    }
}
private const val OLA = 48
