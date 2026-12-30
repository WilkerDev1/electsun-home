package net.electsun.home.ui.graficas

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.lerp
import net.electsun.home.nucleo.Banda
import net.electsun.home.nucleo.Contorno
import net.electsun.home.nucleo.Flujo
import net.electsun.home.nucleo.Nodo
import net.electsun.home.nucleo.giroEsquina
import net.electsun.home.nucleo.mezcla
import net.electsun.home.nucleo.suave
import net.electsun.home.nucleo.tramo
import net.electsun.home.nucleo.xDe
import net.electsun.home.nucleo.yDe
import net.electsun.home.ui.*
import kotlin.math.sqrt

/** A qué altura queda el agua en la pieza de la batería, en doscientos cuarentavos desde arriba. */
fun aguaPieza(parte: Float) = 120f + 82f - 164f * parte

/** Dónde vive cada quien en el anillo. */
fun angNodo(n: Nodo) = when (n) { Nodo.Sol -> 0f; Nodo.Casa -> 90f; Nodo.Calle -> 180f; Nodo.Bateria -> 270f }
fun colorNodo(n: Nodo) = when (n) { Nodo.Sol -> C.sol; Nodo.Casa -> C.casa; Nodo.Calle -> C.calle; Nodo.Bateria -> C.bateria }

/** Un trozo de anillo con las cuatro esquinas redondas: la pieza que abraza el borde del reloj. Se escribe en un trazo que ya existe. */
fun Path.trozo(cx: Float, cy: Float, r0: Float, r1: Float, desde: Float, barre: Float, e1: Float, e0: Float): Path {
    val q = asAndroidPath(); q.rewind(); val h = desde + barre; val d1 = giroEsquina(e1, r1 - e1).coerceAtMost(barre / 2); val d0 = giroEsquina(e0, r0 + e0).coerceAtMost(barre / 2)
    fun x(a: Float, r: Float) = cx + xDe(a, r)
    fun y(a: Float, r: Float) = cy + yDe(a, r)
    q.moveTo(x(desde, r0 + e0), y(desde, r0 + e0)); q.lineTo(x(desde, r1 - e1), y(desde, r1 - e1)); q.quadTo(x(desde, r1), y(desde, r1), x(desde + d1, r1), y(desde + d1, r1))
    q.arcTo(cx - r1, cy - r1, cx + r1, cy + r1, desde + d1 - 90, barre - 2 * d1, false); q.quadTo(x(h, r1), y(h, r1), x(h, r1 - e1), y(h, r1 - e1))
    q.lineTo(x(h, r0 + e0), y(h, r0 + e0)); q.quadTo(x(h, r0), y(h, r0), x(h - d0, r0), y(h - d0, r0)); q.arcTo(cx - r0, cy - r0, cx + r0, cy + r0, h - d0 - 90, -(barre - 2 * d0), false); q.quadTo(x(desde, r0), y(desde, r0), x(desde, r0 + e0), y(desde, r0 + e0)); q.close()
    return this
}
/** Las medidas del anillo del flujo, en doscientos cuarentavos: dentro, fuera, media vuelta de cada pieza y sus esquinas. */
const val ANILLO_0 = 76f; const val ANILLO_1 = 118.5f; const val PIEZA = 43.6f; private const val E1 = 15f; private const val E0 = 9f
/** La pieza de `n`, hecha cinta para salir del anillo. */
fun Banda.pieza(n: Nodo, u: Float) = anillo(120 * u, 120 * u, ANILLO_0 * u, ANILLO_1 * u, angNodo(n), PIEZA, E1 * u, E0 * u)
/** Los anillos del detalle: el radio del centro de cada uno y su grueso. */
fun radioAnillo(i: Int) = 109f - i * 20.5f; const val GRUESO_ANILLO = 17f

private class Cinta(val f: Flujo, val camino: Path, val medida: PathMeasure, val largo: Float, val grueso: Float, val tinte: Brush, val desde: Color, val hasta: Color, val sitios: FloatArray) { val trazo = Stroke(grueso, cap = StrokeCap.Round) }
/** Lo que llega al flujo desde el bloque de arriba: en qué pieza se convierte. [astro]: quién ocupaba la portada. */
class Viene(val nodo: Nodo, val astro: Cual?, /** La insignia del aviso: centro y radio, y su forma. */ val insignia: FloatArray? = null)

/**
 * De dónde a dónde va la energía: cada cinta sale de quien da y llega a quien recibe, tan ancha como lo que lleva, y las gotas corren en su
 * sentido, más deprisa cuanto más pasa. Los cuatro abrazan el borde; la batería, además, llena hasta su carga. Al abrirse, cada fuente se enrosca en el
 * anillo que dice cuánto puso ([origen]: sol, batería y calle, de 0 a 1).
 */
@Composable fun AnilloFlujo(flujos: List<Flujo>, hay: Set<Nodo>, soc: Double?, activos: Set<Nodo>, corte: Boolean, apagada: Boolean, corre: Boolean, modifier: Modifier = Modifier, viene: Viene? = null, arco: Boolean = false, abre: Abre = Cerrado, origen: List<Double>? = null) {
    val k = entrada(); val t = segundos(corre && flujos.isNotEmpty()); val carga by haciaF(((soc ?: 0.0) / 100).toFloat()); val paso = LocalPaso.current; val sitios = LocalSitios.current
    // Cada pieza cambia de color con su muelle: encenderse el sol, irse la luz, apagarse la casa.
    val solVivo by haciaF(if (Nodo.Sol in activos) 1f else 0f); val casaViva by haciaF(if (Nodo.Casa in activos && !apagada) 1f else 0f); val cortada by haciaF(if (corte) 1f else 0f); val calleViva by haciaF(if (corte || Nodo.Calle in activos) 1f else 0f)
    // Si cambia quién le da a quién, las cintas viejas se sueltan y las nuevas salen de quien da.
    val cambia = vira(flujos, Muelle.lento()) { x, y -> x.size == y.size && x.indices.all { x[it].de == y[it].de && x[it].a == y[it].a } }
    val pieza = remember { Path() }; val b0 = remember { Banda() }; val b1 = remember { Banda() }
    Spacer(modifier.fillMaxSize().drawWithCache {
        val u = size.minDimension / 240; val c = Offset(size.width / 2, size.height / 2); val r1 = ANILLO_1 * u; val r0 = ANILLO_0 * u
        // Sin alguno (casa sin batería, sistema aislado), su sitio queda vacío.
        val piezas = Array(4) { i -> Path().trozo(c.x, c.y, r0, r1, angNodo(Nodo.entries[i]) - PIEZA, 2 * PIEZA, E1 * u, E0 * u) }
        fun cintasDe(flujos: List<Flujo>): List<Cinta> {
            val mayor = flujos.maxOfOrNull { it.w } ?: 1.0
            // Cada cinta ocupa su sitio en la orilla de quien la da y de quien la recibe, sin pisar a las demás.
            fun ancho(f: Flujo) = (4f + 19f * (f.w / mayor).toFloat()) * u
            val puesto = HashMap<Pair<Flujo, Nodo>, Float>()
            for (n in Nodo.entries) {
                val suyos = flujos.filter { it.de == n || it.a == n }.sortedBy { f -> val o = if (f.de == n) f.a else f.de; -((angNodo(o) - angNodo(n) + 360) % 360) }
                var x = -(suyos.sumOf { ancho(it).toDouble() }.toFloat() + 3.5f * u * (suyos.size - 1)) / 2
                for (f in suyos) { puesto[f to n] = x + ancho(f) / 2; x += ancho(f) + 3.5f * u }
            }
            fun orilla(f: Flujo, n: Nodo, r: Float): Offset { val g = Math.toDegrees((puesto.getValue(f to n) / r0).toDouble()).toFloat(); return Offset(c.x + xDe(angNodo(n) + g, r), c.y + yDe(angNodo(n) + g, r)) }
            return flujos.map { f ->
                val a = orilla(f, f.de, r0 - 2.5f * u); val b = orilla(f, f.a, r0 - 2.5f * u); val ca = orilla(f, f.de, r0 * 0.36f); val cb = orilla(f, f.a, r0 * 0.36f)
                val p = Path().apply { moveTo(a.x, a.y); cubicTo(ca.x, ca.y, cb.x, cb.y, b.x, b.y) }; val m = PathMeasure().apply { setPath(p, false) }
                val x = colorNodo(f.de); val y = if (f.a == Nodo.Casa || f.a == Nodo.Calle) lerp(x, colorNodo(f.a), 0.55f) else colorNodo(f.a)
                Cinta(f, p, m, m.length, ancho(f), Brush.linearGradient(listOf(x, y), a, b), x, y, floatArrayOf(sqrt((f.w / mayor).toFloat())))
            }
        }
        val nuevas = cintasDe(if (cambia.k.value >= 1f || cambia.de === cambia.a) flujos else cambia.a); val viejas = if (cambia.de === cambia.a) emptyList() else cintasDe(cambia.de)
        val rayas = Path().apply { var x = -size.width; while (x < size.width * 2) { moveTo(x, size.height); lineTo(x + size.height, 0f); x += 7 * u } }; val raya = Stroke(2.4f * u)
        val agua = Brush.linearGradient(listOf(C.bateriaTrazo, Color(0xFF1C86C4)), Offset(0f, 0f), Offset(0f, size.height))
        val oro = Brush.radialGradient(0f to C.solClaro, 1f to C.sol, center = Offset(c.x, 0f), radius = 90 * u)
        val tinte = viene?.astro?.let { tinteAstro(it, u) }; val nervio = Stroke(1.1f * u, cap = StrokeCap.Round); val trozoCinta = Path()

        fun DrawScope.tintar(n: Nodo, p: Path, a: Float, quieta: Boolean) { when (n) {
            Nodo.Sol -> { if (solVivo < 1f) drawPath(p, C.solCaja, 0.6f * a); if (solVivo > 0f) drawPath(p, oro, solVivo.coerceIn(0f, 1f) * a) }
            Nodo.Casa -> { if (casaViva < 1f) drawPath(p, if (apagada) C.celda2 else C.celda3, a); if (casaViva > 0f) drawPath(p, C.casa, casaViva.coerceIn(0f, 1f) * a) }
            Nodo.Calle -> { drawPath(p, C.calleCaja, a); val x = cortada.coerceIn(0f, 1f); if (x > 0f) drawPath(p, C.fallaCaja, x * a); val y = calleViva.coerceIn(0f, 1f); if (y > 0f && a > 0.3f) clipPath(p) { if (x < 1f) drawPath(rayas, C.calle, 0.30f * y * (1 - x) * a, raya); if (x > 0f) drawPath(rayas, C.fallaViva, 0.28f * x * a, raya) } }
            Nodo.Bateria -> { drawPath(p, C.bateriaCaja, a); if (soc != null) clipPath(p) { val alto = 2 * 82f * u; val e = if (quieta) k().coerceIn(0f, 1f) else 1f; drawRect(agua, Offset(0f, c.y + alto / 2 - alto * carga * e), Size(size.width / 2, alto), a) } }
        } }
        fun DrawScope.cintas(l: List<Cinta>, a: Float, sale: Float) {
            for (q in l) {
                val p = if (sale < 1f) { trozoCinta.rewind(); q.medida.getSegment(0f, q.largo * sale, trozoCinta, true); trozoCinta } else q.camino
                drawPath(p, q.tinte, alpha = 0.42f * a, style = q.trazo); drawPath(p, q.tinte, alpha = 0.55f * a, style = nervio)
            }
            val s = t(); if (sale >= 1f) for (q in l) {
                val n = 4; val v = 0.14f + 0.30f * q.sitios[0]
                for (i in 0 until n) {
                    val x = ((s * v + i.toFloat() / n + 0.1f) % 1f); val o = q.medida.getPosition(x * q.largo); val orilla = (minOf(x, 1 - x) * 8).coerceIn(0f, 1f)
                    drawCircle(lerp(q.desde, q.hasta, x), (q.grueso * 0.30f).coerceAtLeast(1.5f * u) * (0.55f + 0.45f * orilla), o, orilla * a)
                }
            }
        }
        onDrawBehind {
            val tt = paso.t; val a = abre.a(); val quieta = tt == 0f && a == 0f; val e = k().coerceIn(0f, 1f); val m = cambia.k.value.coerceIn(0f, 1f)
            // Sin pareja por ese lado, el bloque entero se hunde (`lienzo`): aquí todo se queda en su sitio.
            val llega = if (tt > 0 && paso.entra != null) paso.llega else 1f; val seVa = if (tt < 0 && paso.sale != null) paso.seVa else 0f
            val luz = e * tramo(llega, 0.55f, 1f) * (1 - tramo(seVa, 0f, 0.35f)) * (1 - tramo(a, 0f, 0.3f))
            if (luz > 0f) { if (m < 1f && viejas.isNotEmpty()) cintas(viejas, luz * (1 - m), 1f); cintas(nuevas, luz, if (viejas.isEmpty()) 1f else m) }
            for (i in 0..3) {
                val n = Nodo.entries[i]; if (n !in hay) { if (a < 1f) drawPath(piezas[i], C.celda2, (1 - tramo(a, 0f, 0.4f)) * tramo(llega, 0.5f, 1f) * (1 - tramo(seVa, 0f, 0.5f))); continue }
                if (quieta) { tintar(n, piezas[i], 1f, true); continue }
                if (a > 0f) {
                    // Sol, batería y calle se enroscan, cada una en su anillo; la casa es la suma de los tres y se recoge al centro.
                    val v = suave(a.coerceIn(0f, 1f)); val j = when (n) { Nodo.Sol -> 0; Nodo.Bateria -> 1; Nodo.Calle -> 2; else -> -1 }; val nace = angNodo(n) - PIEZA
                    if (j < 0) { val x = 1 - tramo(v, 0f, 0.7f); if (x > 0f) { pieza.trozo(c.x, c.y, mezcla(r0, 30 * u, v), mezcla(r1, 42 * u, v), nace, 2 * PIEZA, mezcla(E1, 5f, v) * u, mezcla(E0, 5f, v) * u); tintar(n, pieza, x, false) }; continue }
                    val g = GRUESO_ANILLO / 2 * u; val r = radioAnillo(j) * u; val parte = (origen?.getOrNull(j) ?: 0.0).toFloat(); val x = if (parte > 0.004f) 1f else 1 - tramo(v, 0.4f, 0.9f)
                    if (x > 0f && a < 0.999f) { pieza.trozo(c.x, c.y, mezcla(r0, r - g, v), mezcla(r1, r + g, v), mezcla(nace, if (n == Nodo.Sol) -4f else 356f, v), mezcla(2 * PIEZA, (360 * parte + 8f).coerceIn(9f, 358f), v), mezcla(E1 * u, g * 0.96f, v), mezcla(E0 * u, g * 0.96f, v)); val y = x * (1 - tramo(a, 0.8f, 1f)); val z = tramo(v, 0.05f, 0.5f); if (z < 1f) tintar(n, pieza, y, false); if (z > 0f) drawPath(pieza, colorNodo(n), y * z) }
                    continue
                }
                if (tt > 0 && paso.entra != null) {
                    if (viene != null && viene.nodo == n) {
                        // El astro (o la insignia del aviso) se estira hasta ser su pieza.
                        val mira = angNodo(n); val ins = viene.insignia
                        if (ins != null) { if (ins[0].isNaN()) { tintar(n, piezas[i], tramo(llega, 0.4f, 1f), false); continue }; b0.astro(ins[0], ins[1], ins[2] / 2, Contorno.circulo, Contornos.estallido, 1f, 0f, mira) } else b0.desdePortada(viene.astro!!, sitios, u, mira)
                        b1.pieza(n, u); pieza.mezcla(b0, b1, llega); if (ins != null) drawPath(pieza, C.fallaCaja) else drawPath(pieza, tinte!!); tintar(n, pieza, tramo(llega, 0.1f, 0.9f), false)
                    } else if (arco && n == Nodo.Bateria) {
                        // El arco de la portada corre por el borde y engorda. Mientras es fino, lleno por su largo; al ser pieza, por su altura.
                        val mira = mezcla(180f, 270f, llega); val medio = mezcla(ARCO_MEDIO + 1.7f, PIEZA, llega); val x0 = mezcla(ARCO_R - ARCO_GRUESO, ANILLO_0, llega) * u; val x1 = mezcla(ARCO_R, ANILLO_1, llega) * u; val redondo = (x1 - x0) * 0.49f; val x = tramo(llega, 0.15f, 0.55f)
                        pieza.trozo(c.x, c.y, x0, x1, mira - medio, 2 * medio, minOf(redondo, E1 * u), minOf(redondo, E0 * u)); if (x < 1f) drawPath(pieza, C.bateria, 0.22f * (1 - x)); if (x > 0f) tintar(n, pieza, x, false)
                        if (x < 1f && soc != null) { val lleno = 2 * medio * carga.coerceIn(0.04f, 1f); pieza.trozo(c.x, c.y, x0, x1, mira + medio - lleno, lleno, minOf(redondo, E1 * u), minOf(redondo, E0 * u)); drawPath(pieza, C.bateria, 1 - x) }
                    } else { val f = (1 - llega) * 52 * u; pieza.trozo(c.x, c.y, r0 + f, r1 + f, angNodo(n) - PIEZA, 2 * PIEZA, E1 * u, E0 * u); tintar(n, pieza, 1f, false) }
                    continue
                }
                if (tt < 0 && paso.sale != null) {
                    // El sol lo recoge el día. Los demás salen por el borde.
                    if (n == Nodo.Sol) continue; val f = seVa * 52 * u; if (f < 48 * u) { pieza.trozo(c.x, c.y, r0 + f, r1 + f, angNodo(n) - PIEZA, 2 * PIEZA, E1 * u, E0 * u); tintar(n, pieza, 1f, false) }
                    continue
                }
                tintar(n, piezas[i], 1f, true)
            }
        }
    })
}
