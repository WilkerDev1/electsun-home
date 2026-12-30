package net.electsun.home.ui.pantallas

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import net.electsun.home.datos.Casa
import net.electsun.home.datos.Calle
import net.electsun.home.datos.Punto
import net.electsun.home.nucleo.*
import net.electsun.home.ui.*
import net.electsun.home.ui.graficas.*
import java.time.LocalDate
import java.time.ZoneId

/** Los detalles que se recorren con el bisel. */
enum class Grafica(val ruta: String) { Dia("periodo=dia"), Carga("periodo=dia"), Origen("periodo=dia"), Semana("periodo=semana"), Mes("periodo=mes"), Cortes("/calle"), Dias("/pronostico") }
/** Cuántos pasos tiene y en cuál abre. [libre]: al abrir no hay nada elegido y se lee el total. [vuelta]: del último se pasa al primero. */
class Pasos(val n: Int, val abre: Int, val libre: Boolean = false, val vuelta: Boolean = false) {
    /** Dónde se queda al girar `g` pasos. Si no se mueve, es el tope. En las libres, volver atrás del primero suelta la elección. */
    fun mueve(a: Int?, g: Int): Int? {
        if (n < 1) return a
        if (libre && a == null) return if (g > 0) (g - 1).coerceAtMost(n - 1) else (n + g).coerceAtLeast(0)
        val b = (a ?: abre) + g
        return if (vuelta) Math.floorMod(b, n) else if (libre && b !in 0 until n) null else b.coerceIn(0, n - 1)
    }
}
fun pasosDe(g: Grafica, q: Casa): Pasos = when (g) {
    // Abre en lo último que se leyó: el tramo en marcha puede no tener nada todavía.
    Grafica.Dia, Grafica.Carga -> q.dia.let { d -> val v = if (g == Grafica.Dia) d?.sol else d?.soc; val n = d?.hasta ?: 1; Pasos(n, (n - 1 downTo 0).firstOrNull { v != null && !v[it].isNaN() } ?: (n - 1)) }
    Grafica.Origen -> Pasos(3, 0, true)
    Grafica.Semana -> (q.semana?.puntos?.size ?: 1).let { Pasos(it, it - 1) }
    Grafica.Mes -> (q.mes?.puntos?.size ?: 1).let { Pasos(it, it - 1) }
    Grafica.Cortes -> (q.calle?.puntos?.size ?: 1).let { Pasos(it, it - 1, true) }
    Grafica.Dias -> (q.pronostico?.dias?.size ?: 1).let { Pasos(it, 0, vuelta = true) }
}
private fun fechaDe(p: Punto, z: ZoneId): LocalDate? = msDe(p.ts)?.let { diaDe(it, z) }

@Composable private fun BoxScope.Cabeza(y: Number, t: String, color: Color = C.tinta2) = Texto(t, letra(textoU(13), color, FontWeight.SemiBold), Modifier.en(120, y, 130))
@Composable private fun Dice(i: ImageVector, color: Color, t: String, unidad: String, tam: Number = 19) = Row(horizontalArrangement = Arrangement.spacedBy(3.u), verticalAlignment = Alignment.CenterVertically) { Icono(i, color, (tam.toFloat() * 0.78f).u); CifraUnidad(t, unidad, cifraU(tam), C.tinta, tenue = C.tinta2, parte = 0.52f, rueda = false) }

/** De dónde salió lo que gastó la casa hoy. */
@Composable fun OrigenPantalla(q: Casa, sel: Int?) = Esfera {
    val o = q.historia?.origenConsumo; val total = o?.let { it.solar + it.bateria + it.red + it.generador + it.sinOrigen } ?: 0.0
    if (o == null || total < 0.05) { Hueco(q, q.historia != null, "Aún no se sabe de dónde salió", "periodo=dia"); return@Esfera }
    val propia = q.historia?.totales?.autonomia; val casi = q.historia?.totales?.cargaCasi; val P = listOf(Triple("del sol", C.sol, o.solar), Triple("de la batería", C.bateria, o.bateria), Triple("de la calle", C.calle, o.red))
    val que = sel?.let { P[it.coerceIn(0, 2)] }
    Anillos(P.map { it.second to it.third / total }, sel, Modifier.semantics { contentDescription = "Hoy la casa gastó ${kwh(total, casi)} kilovatios hora: " + P.joinToString { "${parte(it.third / total)} por ciento ${it.first}" } })
    for ((i, x) in listOf(Iconos.Sol to C.sobreSol, Iconos.Bateria to C.sobreBateria, Iconos.Calle to C.negro).withIndex()) if (P[i].third / total > 0.03) Icono(x.first, x.second, 13.u, Modifier.en(121.5f, 11f + i * 20.5f))
    Column(Modifier.en(120, 121, 96), Arrangement.spacedBy(1.u), Alignment.CenterHorizontally) {
        if (que == null) { CifraUnidad(parte(propia), "%", cifraU(35), C.tinta, tenue = C.tinta2); Texto("sin la calle", letra(textoU(12), C.tinta2, FontWeight.SemiBold)) }
        else { CifraUnidad(parte(que.third / total), "%", cifraU(31), C.tinta, tenue = C.tinta2); Texto(que.first, letra(textoU(12), que.second, FontWeight.SemiBold)); Texto("${kwh(que.third, casi)} kWh", cifra(cifraU(12.5), C.tinta2)) }
    }
}

/** Siete o treinta días: el sol hacia arriba y la casa hacia abajo, y arriba lo del día elegido. */
@Composable fun DiasAtras(q: Casa, sel: Int?, mes: Boolean, cambia: () -> Unit) = Esfera {
    val g = if (mes) Grafica.Mes else Grafica.Semana; val h = if (mes) q.mes else q.semana
    if (h == null || h.puntos.none { it.pv != null || it.carga != null }) { Hueco(q, h != null, "Sin lecturas estos días", g.ruta); return@Esfera }
    val z = q.zona; val hoy = diaDe(LocalAhora.current, z); val i = (sel ?: h.puntos.lastIndex).coerceIn(0, h.puntos.lastIndex); val p = h.puntos[i]
    val d = remember(h) { h.puntos.map { Par(it.pv, it.carga) } }; val f = remember(h) { h.puntos.map { fechaDe(it, z) } }
    Doble(d, i, Modifier.semantics { contentDescription = "${f[i]?.let { diceDia(it, hoy) }}: el sol dio ${kwh(p.pv, p.pvEstimado)} kilovatios hora y la casa gastó ${kwh(p.carga, p.cargaCasi)}" })
    if (!mes) f.forEachIndexed { k, x -> if (x != null) Texto(letraDia(x), letra(cifraU(11.5), if (k == i) C.tinta else C.tinta2, FontWeight.Bold), Modifier.en(120 + (k - (f.size - 1) / 2f) * 192f / f.size, 141)) }
    Cabeza(22, f[i]?.let { diceDia(it, hoy) } ?: NADA, C.tinta)
    Row(Modifier.en(120, 45, 190), Arrangement.spacedBy(9.u), Alignment.CenterVertically) { Dice(Iconos.Sol, C.sol, kwh(p.pv, p.pvEstimado), "kWh", 20); Dice(Iconos.Casa, C.casa, kwh(p.carga, p.cargaCasi), "", 20) }
    Pildora(if (mes) "7 días" else "30 días", Modifier.en(120, 218), cambia)
}

/** El día en una línea, para recorrerlo. */
@Composable fun DiaPantalla(q: Casa, sel: Int?, cursor: (() -> Float)? = null) = Esfera {
    val d = q.dia; if (d == null || !d.hayAlgo()) { Hueco(q, d != null, "Hoy, sin lecturas", "periodo=dia"); return@Esfera }
    val i = (sel ?: pasosDe(Grafica.Dia, q).abre).coerceIn(0, d.hasta - 1)
    LineaDia(d, cursor ?: { i + 0.5f }, Modifier.semantics { contentDescription = "${reloj((i + 0.5) / 6)}: sol ${kw(d.sol[i].dato())}, casa ${kw(d.casa[i].dato())} kilovatios" })
    Cabeza(24, reloj((i + 0.5) / 6) + if (d.sinLuz[i]) ", sin luz" else "", if (d.sinLuz[i]) C.falla else C.tinta)
    Row(Modifier.en(120, 52, 200), Arrangement.spacedBy(10.u), Alignment.CenterVertically) { Dice(Iconos.Sol, C.sol, kw(d.sol[i].dato()), "", 25); Dice(Iconos.Casa, C.casa, kw(d.casa[i].dato()), "kW", 25) }
}

private fun tramoDe(a: Long, b: Long, dia: LocalDate, z: ZoneId): ClosedFloatingPointRange<Double>? { val m = medianoche(dia, z); val x = ((a - m) / 3.6e6).coerceIn(0.0, 24.0); val y = ((b - m) / 3.6e6).coerceIn(0.0, 24.0); return if (y > x) x..y else null }
/** Cada corte, en todos los días que toca. */
fun diasDeCalle(c: Calle, ahora: Long, z: ZoneId): List<DiaCortes> {
    val cortes = c.cortes.mapNotNull { k -> msDe(k.desde)?.let { it to (msDe(k.hasta) ?: ahora) } }
    return c.puntos.map { p -> val d = fechaDe(p.fecha)!!; DiaCortes(p.leido.orEmpty().mapNotNull { t -> val a = msDe(t.desde); val b = msDe(t.hasta); if (a == null || b == null) null else tramoDe(a, b, d, z) }, cortes.mapNotNull { (a, b) -> tramoDe(a, b, d, z) }) }
}
@Composable fun CallePantalla(q: Casa, sel: Int?) = Esfera {
    val c = q.calle; if (c == null || c.motivo != null || c.puntos.isEmpty()) { Hueco(q, c != null, "Sin conexión a la calle", Grafica.Cortes.ruta); return@Esfera }
    val z = q.zona; val ahora = LocalAhora.current; val d = remember(c) { diasDeCalle(c, ahora, z) }; val i = sel?.coerceIn(0, d.lastIndex); val hoy = diaDe(ahora, z)
    val n = c.apagones.valor?.toInt(); val horas = c.horasSinLuz.valor
    Cortes(d, i, Modifier.semantics { contentDescription = "La calle en ${d.size} días: ${n ?: "no se sabe cuántos"} cortes, ${horas?.let { duracion((it * 60).toInt()) } ?: NADA} sin luz" })
    Texto("12 am", letra(cifraU(10.5), C.tinta2), Modifier.en(120, 78))
    if (i == null) {
        Texto(if (n == 0) "Sin cortes" else "${n ?: NADA} ${if (n == 1) "corte" else "cortes"}", cifra(cifraU(24)), Modifier.en(120, 38)); Texto(if (n == 0) "en ${d.size} días" else "${horas?.let { duracion((it * 60).toInt()) } ?: NADA} en ${d.size} días", letra(textoU(12), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 59, 170))
    } else {
        val min = d[i].cortes.sumOf { ((it.endInclusive - it.start) * 60).toInt() }; Cabeza(27, fechaDe(c.puntos[i].fecha)?.let { diceDia(it, hoy) } ?: NADA, C.tinta)
        Texto(if (d[i].cortes.isNotEmpty()) duracion(min) else if (d[i].leido.isEmpty()) NADA else "Sin cortes", cifra(cifraU(22), if (d[i].cortes.isNotEmpty()) C.falla else C.tinta), Modifier.en(120, 49))
        Texto(if (d[i].cortes.isNotEmpty()) d[i].cortes.maxBy { it.endInclusive - it.start }.let { rango(it.start, it.endInclusive) } + (if (d[i].cortes.size > 1) " +${d[i].cortes.size - 1}" else "") else if (d[i].leido.isEmpty()) "sin lecturas" else "", letra(textoU(12), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 208, 140))
    }
}

@Composable fun DiasPantalla(q: Casa, sel: Int?) = Esfera {
    val p = q.pronostico; val dias = p?.dias.orEmpty(); if (p == null || p.motivo != null || dias.none { it.kwh.valor != null }) { Hueco(q, p != null, "Sin pronóstico", Grafica.Dias.ruta); return@Esfera }
    val hoy = diaDe(LocalAhora.current, q.zona); val i = (sel ?: 0).coerceIn(0, dias.lastIndex); val d = dias[i]
    val v = remember(p) { dias.map { x -> x.kwh.valor?.let { Triple(it, x.bajo ?: it, x.alto ?: it) } } }
    Soles(v, i, Modifier.semantics { contentDescription = "Lo que se espera del sol. " + dias.joinToString(". ") { x -> "${fechaDe(x.fecha)?.let(::diaLargo)}: ${kwh(x.kwh.valor)} kilovatios hora" } })
    Column(Modifier.en(120, 120, 92), Arrangement.spacedBy(1.u), Alignment.CenterHorizontally) {
        Texto(fechaDe(d.fecha)?.let { diceDia(it, hoy) } ?: NADA, letra(textoU(12.5), C.tinta, FontWeight.SemiBold)); CifraUnidad("≈" + kwh(d.kwh.valor), "kWh", cifraU(24), C.tinta, tenue = C.tinta2, parte = 0.45f, rueda = false)
        if (d.bajo != null && d.alto != null) Texto("${numero(d.bajo, 0)} a ${numero(d.alto, 0)}", letra(textoU(12), C.tinta2, FontWeight.SemiBold))
    }
}

/** La batería a lo largo del día. */
@Composable fun CargaPantalla(q: Casa, sel: Int?, cursor: (() -> Float)? = null) = Esfera {
    val d = q.dia; if (d == null || d.soc.all { it.isNaN() }) { Hueco(q, d != null, "Hoy, sin lecturas de la batería", "periodo=dia"); return@Esfera }
    val i = (sel ?: pasosDe(Grafica.Carga, q).abre).coerceIn(0, d.hasta - 1); val w = d.bateria[i].dato()
    CargaDia(d, cursor ?: { i + 0.5f }, Modifier.semantics { contentDescription = "${reloj((i + 0.5) / 6)}: batería ${pct(d.soc[i].dato())} por ciento, ${sentidoBateria(w)}" })
    Cabeza(24, reloj((i + 0.5) / 6), if (d.sinLuz[i]) C.falla else C.tinta)
    CifraUnidad(pct(d.soc[i].dato()), "%", cifraU(37), C.tinta, Modifier.en(120, 51), tenue = C.tinta2, rueda = false)
    Texto(sentidoBateria(w) + if (w != null && kotlin.math.abs(w) > RUIDO_W) " ${kw(w)} kW" else "", letra(textoU(12.5), if ((w ?: 0.0) < -RUIDO_W) C.bateriaTrazo else C.tinta2, FontWeight.SemiBold), Modifier.en(120, 76))
    Row(Modifier.en(120, 215, 110), Arrangement.spacedBy(8.u), Alignment.CenterVertically) { val r = q.bateria?.resumen; Dice(Iconos.Sube, C.bateria, kwhDe(r?.cargadoKwh), "", 14); Dice(Iconos.Baja, C.casa, kwhDe(r?.usadoKwh), "", 14) }
}
