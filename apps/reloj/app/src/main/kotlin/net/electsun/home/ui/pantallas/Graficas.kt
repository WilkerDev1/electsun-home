package net.electsun.home.ui.pantallas

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import net.electsun.home.datos.Casa
import net.electsun.home.datos.Calle
import net.electsun.home.datos.Falla
import net.electsun.home.datos.Historia
import net.electsun.home.datos.Punto
import net.electsun.home.nucleo.*
import net.electsun.home.ui.*
import net.electsun.home.ui.graficas.*
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.abs

/** Los detalles que se recorren con el bisel. */
enum class Grafica(val ruta: String) { Dia("periodo=dia"), Carga("periodo=dia"), Origen("periodo=dia"), Semana("periodo=semana"), Mes("periodo=mes"), Cortes("/calle"), Dias("/pronostico"), Strings("/strings") }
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
/** Las que siguen en el día de al lado al pasar de la medianoche. */
val Grafica.porDias get() = this == Grafica.Dia || this == Grafica.Carga || this == Grafica.Strings
/** Cuántos pasos tiene ese día: 0, no hay lecturas; nulo, aún no ha llegado. */
fun cuantosDe(g: Grafica, q: Casa, f: LocalDate): Int? {
    val strings = g == Grafica.Strings; if ((if (strings) q.stringsEn(f) else q.diaEn(f)) == null) return if (f == q.hoy || q.perdido(f, strings)) 0 else null
    if (strings) return stringsDe(q, f)?.horas?.size ?: 0
    val d = q.diaEn(f)!!; return if (if (g == Grafica.Dia) d.hayAlgo() else d.soc.any { !it.isNaN() }) d.hasta else 0
}
fun pasosDe(g: Grafica, q: Casa, f: LocalDate = q.hoy): Pasos = when (g) {
    // Abre en lo último que se leyó: el tramo en marcha puede no tener nada todavía.
    Grafica.Dia, Grafica.Carga -> q.diaEn(f).let { d -> val v = if (g == Grafica.Dia) d?.sol else d?.soc; val n = (cuantosDe(g, q, f) ?: 1).coerceAtLeast(1); Pasos(n, (n - 1 downTo 0).firstOrNull { v != null && !v[it].isNaN() } ?: (n - 1)) }
    Grafica.Origen -> Pasos(3, 0, true)
    Grafica.Semana -> (q.semana?.puntos?.size ?: 1).let { Pasos(it, it - 1) }
    Grafica.Mes -> (q.mes?.puntos?.size ?: 1).let { Pasos(it, it - 1) }
    Grafica.Cortes -> (q.calle?.puntos?.size ?: 1).let { Pasos(it, it - 1, true) }
    Grafica.Strings -> stringsDe(q, f)?.let { Pasos(it.horas.size, it.abre) } ?: Pasos(1, 0)
    Grafica.Dias -> (q.pronostico?.dias?.size ?: 1).let { Pasos(it, 0, vuelta = true) }
}
private fun fechaDe(p: Punto, z: ZoneId): LocalDate? = msDe(p.ts)?.let { diaDe(it, z) }

@Composable private fun BoxScope.Cabeza(y: Number, t: String, color: Color = C.tinta2, modifier: Modifier = Modifier) = Texto(t, letra(textoU(13), color, FontWeight.SemiBold), Modifier.en(120, y, 130).then(modifier))
@Composable private fun Dice(i: ImageVector, color: Color, t: String, unidad: String, tam: Number = 19) = Row(horizontalArrangement = Arrangement.spacedBy(3.u), verticalAlignment = Alignment.CenterVertically) { Icono(i, color, (tam.toFloat() * 0.78f).u); CifraUnidad(t, unidad, cifraU(tam), C.tinta, tenue = C.tinta2, parte = 0.52f, rueda = false) }

/** De dónde salió lo que gastó la casa hoy. */
@Composable fun BoxScope.DetalleOrigen(q: Casa, x: Abre) {
    val sel = x.sel; val o = q.historia?.origenConsumo; val total = o?.let { it.solar + it.bateria + it.red + it.generador + it.sinOrigen } ?: 0.0; if (o == null || total < 0.05) return
    val propia = q.historia?.totales?.autonomia; val casi = q.historia?.totales?.cargaCasi; val P = listOf(Triple("del sol", C.sol, o.solar), Triple("de la batería", C.bateria, o.bateria), Triple("de la calle", C.calle, o.red))
    val que = sel?.let { P[it.coerceIn(0, 2)] }
    Anillos(P.map { it.second to it.third / total }, sel, Modifier.semantics { contentDescription = "Hoy la casa gastó ${kwh(total, casi)} kilovatios hora: " + P.joinToString { "${parte(it.third / total)} por ciento ${it.first}" } }, x)
    val llega = Modifier.seAbre(x)
    for ((i, x) in listOf(Iconos.Sol to C.sobreSol, Iconos.Bateria to C.sobreBateria, Iconos.Calle to C.negro).withIndex()) if (P[i].third / total > 0.03) Icono(x.first, x.second, 13.u, Modifier.en(121.5f, 11f + i * 20.5f).then(llega))
    Column(Modifier.en(120, 121, 96).then(llega), Arrangement.spacedBy(1.u), Alignment.CenterHorizontally) {
        if (que == null) { CifraUnidad(parte(propia), "%", cifraU(35), C.tinta, tenue = C.tinta2); Texto("sin la calle", letra(textoU(12), C.tinta2, FontWeight.SemiBold)) }
        else { CifraUnidad(parte(que.third / total), "%", cifraU(31), C.tinta, tenue = C.tinta2); Texto(que.first, letra(textoU(12), que.second, FontWeight.SemiBold)); Texto("${kwh(que.third, casi)} kWh", cifra(cifraU(12.5), C.tinta2)) }
    }
}

/** Siete o treinta días: arriba, lo del día elegido; abajo, el cambio de una cuenta a la otra. */
@Composable fun BoxScope.DetalleDias(q: Casa, semana: Historia, x: Abre) {
    val z = q.zona; val hoy = diaDe(LocalAhora.current, z); val h = if (x.mes) q.mes else semana; val llega = Modifier.seAbre(x)
    if (h == null || h.puntos.none { it.pv != null || it.carga != null }) {
        val roto = h == null && q.perdidas.any { Grafica.Mes.ruta in it }
        Box(Modifier.en(120, 40, 170).then(llega), Alignment.Center) { if (h != null || roto || q.falla != null) Texto(if (h != null) "Sin lecturas estos días" else if (q.falla != null) sinQue(q.falla) else "No se pudo leer", letra(textoU(13), C.tinta2, FontWeight.SemiBold), lineas = 2) else Carga(Modifier.graphicsLayer { scaleX = 0.6f; scaleY = 0.6f }) }
    } else {
        val i = (x.sel ?: h.puntos.lastIndex).coerceIn(0, h.puntos.lastIndex); val p = h.puntos[i]; val f = fechaDe(p, z)
        Cabeza(22, f?.let { diceDia(it, hoy) } ?: NADA, C.tinta, llega)
        Row(Modifier.en(120, 45, 190).then(llega).semantics(true) { contentDescription = "${f?.let { diceDia(it, hoy) }}: el sol dio ${kwh(p.pv, p.pvEstimado)} kilovatios hora y la casa gastó ${kwh(p.carga, p.cargaCasi)}" }, Arrangement.spacedBy(9.u), Alignment.CenterVertically) { Dice(Iconos.Sol, C.sol, kwh(p.pv, p.pvEstimado), "kWh", 20); Dice(Iconos.Casa, C.casa, kwh(p.carga, p.cargaCasi), "", 20) }
    }
    Pildora(if (x.mes) "7 días" else "30 días", Modifier.en(120, 218).then(llega), x.cambia)
}

/** Un día sin nada que dibujar: aún llega, no se pudo o no hubo lecturas. */
@Composable fun BoxScope.SinDia(q: Casa, f: LocalDate, strings: Boolean) {
    val espera = f != q.hoy && (if (strings) q.stringsEn(f) else q.diaEn(f)) == null && !q.perdido(f, strings)
    Box(Modifier.en(120, 130, 170), Alignment.Center) { if (espera) Carga(Modifier.graphicsLayer { scaleX = 0.6f; scaleY = 0.6f }) else Texto(if (q.perdido(f, strings)) sinQue(q.falla ?: Falla(net.electsun.home.datos.Porque.SinRed)) else "Sin lecturas", letra(textoU(14), C.tinta2, FontWeight.SemiBold)) }
}
/** Qué día se mira y, a los lados, el de antes y el de después. */
@Composable private fun BoxScope.QueDia(q: Casa, f: LocalDate, c: Carril?, modifier: Modifier) {
    Texto(diceDia(f, q.hoy), letra(textoU(13), C.tinta, FontWeight.SemiBold), Modifier.en(120, 216, 70).then(modifier))
    if (c == null) return
    @Composable fun flecha(i: ImageVector, x: Number, dice: String, n: Int) { val s = remember { MutableInteractionSource() }; Box(Modifier.en(x, 216, 54).then(modifier).size(48.dp).clickable(s, null, onClickLabel = dice, role = Role.Button) { c.salta(n) }, Alignment.Center) { Box(Modifier.cede(s, 0.2f)) { Icono(i, C.tinta2, 19.u) } } }
    if (f > q.hoy.minusDays(DIAS_ATRAS)) flecha(Iconos.Atras, 74, "El día antes", -1); if (c.hayMas) flecha(Iconos.Adelante, 166, "El día después", 1)
}
/** La hora y, si puede no ser hoy, de qué día. */
private fun conDia(q: Casa, f: LocalDate, t: String) = if (f == q.hoy && q.abreEn == q.hoy) t else "${diceDia(f, q.hoy)}, $t"

/** El día en una línea, para recorrerlo. */
@Composable fun BoxScope.DetalleDia(q: Casa, x: Abre) {
    val f = x.carril?.ve ?: q.abreEn; val d = q.diaEn(f)?.takeIf { it.hayAlgo() }; val llega = Modifier.seAbre(x); QueDia(q, f, x.carril, llega); if (d == null) return
    val i = (x.sel ?: pasosDe(Grafica.Dia, q, f).abre).coerceIn(0, d.hasta - 1)
    Cabeza(24, reloj((i + 0.5) / 6) + if (d.sinLuz[i]) ", sin luz" else "", if (d.sinLuz[i]) C.falla else C.tinta, llega)
    // La batería sale en los momentos en que daba o se cargaba. Si ese día hizo algo, las otras dos ya le guardan el sitio con su tamaño.
    val b = d.bateria[i].dato()?.takeIf { abs(it) > RUIDO_W }; val tres = remember(d) { (0 until d.hasta).any { abs(d.bateria[it]) > RUIDO_W } }; val t = if (!tres) 25 else if ((d.tope) < 9_950) 20 else 17
    Row(Modifier.en(120, 52, 200).then(llega).semantics(true) { contentDescription = "${diceDia(f, q.hoy)}, ${reloj((i + 0.5) / 6)}: sol ${kw(d.sol[i].dato())}, casa ${kw(d.casa[i].dato())} kilovatios" + if (b == null) "" else ", batería ${sentidoBateria(b)} ${kw(b)}" }, Arrangement.spacedBy(if (tres) 8.u else 10.u), Alignment.CenterVertically) {
        Dice(Iconos.Sol, C.sol, kw(d.sol[i].dato()), "", t); if (b != null) Dice(if (b < 0) Iconos.Rayo else Iconos.Bateria, C.bateriaTrazo, kw(b), "", t); Dice(Iconos.Casa, C.casa, kw(d.casa[i].dato()), "kW", t) }
}

private fun tramoDe(a: Long, b: Long, dia: LocalDate, z: ZoneId): ClosedFloatingPointRange<Double>? { val m = medianoche(dia, z); val x = ((a - m) / 3.6e6).coerceIn(0.0, 24.0); val y = ((b - m) / 3.6e6).coerceIn(0.0, 24.0); return if (y > x) x..y else null }
/** Cada corte, en todos los días que toca. */
fun diasDeCalle(c: Calle, ahora: Long, z: ZoneId): List<DiaCortes> {
    val cortes = c.cortes.mapNotNull { k -> msDe(k.desde)?.let { it to (msDe(k.hasta) ?: ahora) } }
    return c.puntos.map { p -> val d = fechaDe(p.fecha)!!; DiaCortes(p.leido.orEmpty().mapNotNull { t -> val a = msDe(t.desde); val b = msDe(t.hasta); if (a == null || b == null) null else tramoDe(a, b, d, z) }, cortes.mapNotNull { (a, b) -> tramoDe(a, b, d, z) }) }
}
@Composable fun BoxScope.DetalleCalle(c: Calle, d: List<DiaCortes>, q: Casa, x: Abre) = Box(Modifier.fillMaxSize().seAbre(x)) {
    val z = q.zona; val i = x.sel?.coerceIn(0, d.lastIndex); val hoy = diaDe(LocalAhora.current, z)
    val n = c.apagones.valor?.toInt(); val horas = c.horasSinLuz.valor
    Spacer(Modifier.fillMaxSize().semantics { contentDescription = "La calle en ${d.size} días: ${n ?: "no se sabe cuántos"} cortes, ${horas?.let { duracion((it * 60).toInt()) } ?: NADA} sin luz" })
    Texto("12 am", letra(cifraU(10.5), C.tinta2), Modifier.en(120, 78))
    if (i == null) {
        Texto(if (n == 0) "Sin cortes" else "${n ?: NADA} ${if (n == 1) "corte" else "cortes"}", cifra(cifraU(24)), Modifier.en(120, 38)); Texto(if (n == 0) "en ${d.size} días" else "${horas?.let { duracion((it * 60).toInt()) } ?: NADA} en ${d.size} días", letra(textoU(12), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 59, 170))
    } else {
        val min = d[i].cortes.sumOf { ((it.endInclusive - it.start) * 60).toInt() }; Cabeza(27, fechaDe(c.puntos[i].fecha)?.let { diceDia(it, hoy) } ?: NADA, C.tinta)
        Texto(if (d[i].cortes.isNotEmpty()) duracion(min) else if (d[i].leido.isEmpty()) NADA else "Sin cortes", cifra(cifraU(22), if (d[i].cortes.isNotEmpty()) C.falla else C.tinta), Modifier.en(120, 49))
        Texto(if (d[i].cortes.isNotEmpty()) d[i].cortes.maxBy { it.endInclusive - it.start }.let { rango(it.start, it.endInclusive) } + (if (d[i].cortes.size > 1) " +${d[i].cortes.size - 1}" else "") else if (d[i].leido.isEmpty()) "sin lecturas" else "", letra(textoU(12), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 208, 140))
    }
}

/** ¿Se puede decir lo que se espera del sol? */
fun hayEspera(q: Casa) = q.pronostico?.motivo == null && q.pronostico?.dias?.any { it.kwh.valor != null } == true
/** Los paneles: el día, string a string, y detrás de la píldora lo que se espera del sol. Sin lo de los strings, solo lo segundo. */
@Composable fun BoxScope.DetallePaneles(q: Casa, partes: List<Float?>, x: Abre) {
    val suyo = diaDeStrings(q); val s = suyo?.let { stringsDe(q, it) }; val espera = hayEspera(q); val otra = haciaF(if (s == null || x.mes) 1f else 0f, Muelle.normal()); val quedan by remember { derivedStateOf { otra.value < 0.99f } }
    if (s != null && (!x.mes || quedan)) Box(Modifier.fillMaxSize().graphicsLayer { alpha = 1 - tramo(otra.value, 0f, 0.5f) }) {
        val f = x.carril?.ve ?: suyo; DetalleStrings(q, suyo, s, partes, x, f == suyo)
        OtrosDias(x, suyo, 240f) { o -> stringsDe(q, o)?.let { DetalleStrings(q, o, it, emptyList(), x, f == o) } ?: SinDia(q, o, true) }
        if (stringsDe(q, f) == null) Cabeza(22, diceDia(f, q.hoy), C.tinta, Modifier.seAbre(x))
    }
    if (espera && (s == null || x.mes || otra.value > 0.01f)) DetalleEspera(q, Abre({ minOf(x.a(), otra.value) }, true, if (x.mes) x.sel else null), if (s == null) null else x.cambia)
    if (s != null && espera && !x.mes) Pildora("Previsto", Modifier.en(120, 218).then(Modifier.seAbre(x)), x.cambia)
}
/** Un día de los strings. [seMira]: es el que se recorre; el que se va solo lleva sus curvas. */
@Composable private fun BoxScope.DetalleStrings(q: Casa, f: LocalDate, s: StringsHoy, partes: List<Float?>, x: Abre, seMira: Boolean) {
    val n = s.curvas.size; val i = (x.sel?.takeIf { !x.mes && seMira } ?: s.abre).coerceIn(0, s.horas.lastIndex); val llega = Modifier.seAbre(x); val h = s.horas[i].toDouble(); fun w(c: CurvaString) = c.w[i].dato()
    // Con más de cuatro se mira uno: al tocar la gráfica, el siguiente.
    var elegido by remember(n) { mutableIntStateOf(s.peor) }; val uno = if (n > 4) elegido.coerceAtMost(n - 1) else null; val hora = if (f == q.hoy && q.abreEn == q.hoy) rango(h, h + 1) else conDia(q, f, rango(h, h + 1, false))
    CurvasStrings(s, partes, uno, if (x.mes) ({ i + 0.5f }) else x.para(f, s.horas.size).cursor ?: { i + 0.5f }, Modifier.enCarril(x.carril.takeIf { partes.isNotEmpty() }, f, 240f).semantics { contentDescription = "$hora. " + s.curvas.joinToString(". ") { "${it.nombre}: ${kw(w(it))} kilovatios" + if (it.flojo(i)) ", ${parte(-it.aparta[i].toDouble())} por ciento menos que sus iguales" else "" } }.then(if (uno == null) Modifier else Modifier.clickable(remember { MutableInteractionSource() }, null, onClickLabel = "Otro string") { elegido = (uno + 1) % n }), x)
    if (!seMira) return
    Cabeza(22, hora, C.tinta, llega)
    Row(Modifier.en(120, 47, 204).then(llega), Arrangement.spacedBy(if (n == 4) 5.u else 10.u), Alignment.CenterVertically) { for (j in s.curvas.indices) if (uno == null || uno == j) { val c = s.curvas[j]; val t = if (uno != null || n < 3) 24 else if (n == 3) 19 else 14.5f
        Row(horizontalArrangement = Arrangement.spacedBy(3.u), verticalAlignment = Alignment.CenterVertically) { Numero(c.numero, tonoString(j, n), if (n < 3 || uno != null) 12.5f else if (n == 3) 10.5f else 9f); CifraUnidad(kw(w(c)), if (n < 3 && j == s.curvas.lastIndex || uno != null) "kW" else "", cifraU(t), if (w(c) == null) C.tinta2 else if (c.flojo(i)) C.aviso else C.tinta, tenue = C.tinta2, parte = 0.5f, rueda = false) } } }
    // Si uno va muy por debajo de su igual a esa hora, se dice cuánto.
    s.curvas.indices.filter { (uno == null || uno == it) && s.curvas[it].flojo(i) }.minByOrNull { s.curvas[it].aparta[i] }?.let { j -> Texto("El ${s.curvas[j].numero}, ${parte(-s.curvas[j].aparta[i].toDouble())} % menos", letra(textoU(12.5), C.aviso, FontWeight.SemiBold), Modifier.en(120, 71, 180).then(llega)) }
}
/** El número de un string, sobre su tono. */
@Composable private fun Numero(t: String, tono: Color, tam: Number) = Box(Modifier.defaultMinSize(minWidth = (tam.toFloat() * 1.45f).u).background(tono, CircleShape).padding(horizontal = 4.u, vertical = 1.u), Alignment.Center) { Texto(t, cifra(cifraU(tam), C.sobreSol)) }

@Composable fun BoxScope.DetalleEspera(q: Casa, x: Abre, /** Volver a lo de hoy, si lo hay. */ vuelve: (() -> Unit)? = null) {
    val sel = x.sel; val p = q.pronostico; val dias = p?.dias.orEmpty(); if (p == null || p.motivo != null || dias.none { it.kwh.valor != null }) return
    val hoy = diaDe(LocalAhora.current, q.zona); val i = (sel ?: 0).coerceIn(0, dias.lastIndex); val d = dias[i]
    val v = remember(p) { dias.map { x -> x.kwh.valor?.let { Triple(it, x.bajo ?: it, x.alto ?: it) } } }
    Soles(v, i, Modifier.semantics { contentDescription = "Lo que se espera del sol. " + dias.joinToString(". ") { x -> "${fechaDe(x.fecha)?.let(::diaLargo)}: ${kwh(x.kwh.valor)} kilovatios hora" } }, x)
    if (vuelve != null) Pildora("Strings", Modifier.en(120, 158).then(Modifier.seAbre(x)), vuelve)
    Column(Modifier.en(120, if (vuelve == null) 120 else 112, 92).then(Modifier.seAbre(x)), Arrangement.spacedBy(1.u), Alignment.CenterHorizontally) {
        Texto(fechaDe(d.fecha)?.let { diceDia(it, hoy) } ?: NADA, letra(textoU(12.5), C.tinta, FontWeight.SemiBold)); CifraUnidad("≈" + kwh(d.kwh.valor), "kWh", cifraU(24), C.tinta, tenue = C.tinta2, parte = 0.45f, rueda = false)
        if (d.bajo != null && d.alto != null) Texto("${numero(d.bajo, 0)} a ${numero(d.alto, 0)}", letra(textoU(12), C.tinta2, FontWeight.SemiBold))
    }
}

/** La batería a lo largo del día. */
@Composable fun BoxScope.DetalleCarga(q: Casa, x: Abre) {
    val suyo = q.abreEn; val f = x.carril?.ve ?: suyo; val llega = Modifier.seAbre(x); fun de(o: LocalDate) = q.diaEn(o)?.takeIf { d -> d.soc.any { !it.isNaN() } }
    val i = (x.sel ?: pasosDe(Grafica.Carga, q, f).abre).coerceIn(0, (de(f)?.hasta ?: 1) - 1); fun cursor(o: LocalDate) = x.para(o, TRAMOS).cursor ?: { i + 0.5f }
    de(suyo)?.let { CargaDia(it, cursor(suyo), Modifier.enCarril(x.carril, suyo, CARGA_ANCHO), x) }
    OtrosDias(x, suyo, CARGA_ANCHO) { o -> de(o)?.let { CargaDia(it, cursor(o), abre = x) } ?: SinDia(q, o, false) }
    val d = de(f); if (d == null) { Cabeza(24, diceDia(f, q.hoy), C.tinta, llega); return }; val w = d.bateria[i].dato()
    Cabeza(24, conDia(q, f, reloj((i + 0.5) / 6)), if (d.sinLuz[i]) C.falla else C.tinta, llega.semantics { contentDescription = "${diceDia(f, q.hoy)}, ${reloj((i + 0.5) / 6)}: batería ${pct(d.soc[i].dato())} por ciento, ${sentidoBateria(w)}" })
    CifraUnidad(pct(d.soc[i].dato()), "%", cifraU(37), C.tinta, Modifier.en(120, 51).then(llega), tenue = C.tinta2, rueda = false)
    Texto(sentidoBateria(w) + if (w != null && kotlin.math.abs(w) > RUIDO_W) " ${kw(w)} kW" else "", letra(textoU(12.5), if ((w ?: 0.0) < -RUIDO_W) C.bateriaTrazo else C.tinta2, FontWeight.SemiBold), Modifier.en(120, 76).then(llega))
    Row(Modifier.en(120, 215, 110).then(llega), Arrangement.spacedBy(8.u), Alignment.CenterVertically) { val r = q.bateria?.resumen.takeIf { f == q.hoy }; Dice(Iconos.Sube, C.bateria, if (r != null) kwhDe(r.cargadoKwh) else kwh(d.cargoKwh, d.bateriaCasi), "", 14); Dice(Iconos.Baja, C.casa, if (r != null) kwhDe(r.usadoKwh) else kwh(d.dioKwh, d.bateriaCasi), "", 14) }
}
