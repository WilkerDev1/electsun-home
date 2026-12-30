package net.electsun.home.ui.pantallas

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.remember
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import net.electsun.home.datos.Casa
import net.electsun.home.datos.Falla
import net.electsun.home.datos.Porque
import net.electsun.home.nucleo.*
import net.electsun.home.ui.*
import net.electsun.home.ui.graficas.*
import kotlin.math.abs

/** El flujo: quién da, quién recibe y cuánto, ahora mismo. */
@Composable fun Flujo(q: Casa, seVe: Boolean) = Esfera {
    val s = q.sistema; val a = q.ahora; val sit = s?.situacion; val corte = sit?.calle == "sin_luz"; val apagada = sit?.casa == "apagada"
    val f = if (a.vieja) emptyList() else flujos(a); val hay = buildSet { add(Nodo.Sol); add(Nodo.Casa); if (s?.tieneCalle != false) add(Nodo.Calle); if (s?.tieneBateria != false) add(Nodo.Bateria) }
    val activos = buildSet { for (x in f) { add(x.de); add(x.a) }; if ((a.sol ?: 0.0) > RUIDO_W) add(Nodo.Sol); if ((a.casa ?: 0.0) > RUIDO_W) add(Nodo.Casa) }
    val habla = "Flujo de energía. Sol ${kw(a.sol, a.solCasi)} kilovatios. Casa ${kw(a.casa, a.casaCasi)}. " + (if (Nodo.Bateria in hay) "Batería ${pct(a.soc)} por ciento, ${sentidoBateria(a.bateria)}. " else "") + if (Nodo.Calle in hay) "Calle ${if (corte) "sin luz" else sentidoCalle(a.calle)}." else ""
    AnilloFlujo(f, hay, a.soc, activos, corte, apagada, seVe, Modifier.semantics { contentDescription = habla })
    val sol = Nodo.Sol in activos; val casa = Nodo.Casa in activos && !apagada
    Tumbado(120, 21.5f, Iconos.Sol, kw(a.sol, a.solCasi), "kW", if (sol) C.sobreSol else C.sobreSolCaja)
    if (Nodo.Calle in hay) Tumbado(120, 218.5f, if (corte) Iconos.SinLuz else Iconos.Calle, if (corte) "sin luz" else kw(a.calle), if (corte) "" else "kW", if (corte) C.sobreFalla else C.sobreCalle)
    DePie(218.2f, if (apagada) Iconos.SinLuz else Iconos.Casa, if (apagada) NADA else kw(a.casa, a.casaCasi), "kW", if (casa) C.sobreCasa else C.tinta2)
    if (Nodo.Bateria in hay) {
        // Cada mitad en el color que se lee sobre el agua o fuera de ella.
        val corta = aguaPieza(((a.soc ?: 0.0) / 100).toFloat()) / 240; val i = if (sit?.bateria == "cargando") Iconos.Rayo else Iconos.Bateria
        Box(Modifier.fillMaxSize().drawWithContent { clipRect(bottom = size.height * corta) { this@drawWithContent.drawContent() } }) { DePie(21.8f, i, pct(a.soc), "%", C.sobreBateriaCaja) }
        Box(Modifier.fillMaxSize().drawWithContent { clipRect(top = size.height * corta) { this@drawWithContent.drawContent() } }) { DePie(21.8f, i, pct(a.soc), "%", C.sobreBateria) }
    }
    // En medio, lo que mueve ahora la batería, que en su pieza lleva la carga.
    if (f.isEmpty()) Texto(if (a.vieja) (a.ms?.let { "Leído: ${horaODia(it, LocalAhora.current, q.zona)}" } ?: "Sin lecturas") else if (apagada) "Sin energía" else "Nada en marcha", letra(textoU(13), C.tinta2), Modifier.en(120, 120, 130), 2)
}
@Composable private fun BoxScope.Tumbado(x: Number, y: Number, i: ImageVector, t: String, unidad: String, color: Color) = Row(Modifier.en(x, y, 130), Arrangement.spacedBy(4.u), Alignment.CenterVertically) { Icono(i, color, 19.u); if (unidad.isEmpty()) Texto(t, cifra(cifraU(18), color)) else CifraUnidad(t, unidad, cifraU(23), color) }
@Composable private fun BoxScope.DePie(x: Number, i: ImageVector, t: String, unidad: String, color: Color) = Column(Modifier.en(x, 120, 44), Arrangement.spacedBy(1.u), Alignment.CenterHorizontally) { Icono(i, color, 19.u); Rueda(t, cifra(cifraU(if (t.length > 3) 15 else if (t.length > 2 && '.' !in t) 18 else 21), color)); Texto(unidad, cifra(cifraU(10.5), color.copy(alpha = 0.8f))) }

fun Float.dato(): Double? = if (isNaN()) null else toDouble()

/** La batería: la esfera es el tanque. */
@Composable fun BateriaTanque(q: Casa, seVe: Boolean) = Esfera {
    val a = q.ahora; val b = q.bateria; val sit = q.sistema?.situacion; val aguanta = sit?.autonomiaMin; val ahora = LocalAhora.current; val z = q.zona
    val reserva = b?.ahora?.reserva; val llena = b?.ahora?.estimacion?.takeIf { it.tipo == "llena" }?.let { msDe(it.ts) }; val siSeVa = b?.ahora?.siSeVaLaLuz?.horas?.valor
    // Lo que más importa de cada momento, en una línea.
    val (grande, chico) = when {
        a.vieja -> "" to (a.ms?.let { "Leído: ${horaODia(it, ahora, z)}" } ?: "Sin lecturas")
        aguanta != null -> "≈ ${autonomia(aguanta)}" to (if (sit.reservaSupuesta) "reserva supuesta" else "le quedan así")
        llena != null && (a.bateria ?: 0.0) < -RUIDO_W -> "≈ ${relojMs(llena, z)}" to "estará llena"
        siSeVa != null -> "≈ ${autonomia((siSeVa * 60).toInt())}" to "si se va la luz"
        else -> "" to ""
    }
    val cargo = b?.resumen?.cargadoKwh; val uso = b?.resumen?.usadoKwh
    Tanque(a.soc, a.bateria, reserva?.pct ?: q.sistema?.reservaPct, seVe, Modifier.semantics { contentDescription = "Batería al ${pct(a.soc)} por ciento, ${sentidoBateria(a.bateria)}. $grande $chico. Hoy cargó ${kwhDe(cargo)} y dio ${kwhDe(uso)} kilovatios hora" }) { mojado ->
        Esfera(fondo = Color.Transparent) {
            val t = if (mojado) C.sobreBateria else C.tinta; val t2 = if (mojado) Color(0xFF06364F) else C.sobreBateriaCaja
            Row(Modifier.en(120, 200, 140), Arrangement.spacedBy(3.u), Alignment.CenterVertically) { val w = a.bateria; Icono(if ((w ?: 0.0) < -RUIDO_W) Iconos.Rayo else Iconos.Bateria, t2, 16.u); Texto(sentidoBateria(w, sit?.bateria) + if (w != null && abs(w) > RUIDO_W) " ${kw(w)} kW" else "", letra(textoU(13), t2, FontWeight.SemiBold)) }
            CifraUnidad(pct(a.soc), "%", cifraU(78), t, Modifier.en(120, 88), tenue = t2, parte = 0.42f)
            Column(Modifier.en(120, 148, 190), Arrangement.spacedBy(1.u), Alignment.CenterHorizontally) { if (grande.isNotEmpty()) Texto(grande, cifra(cifraU(25), t)); if (chico.isNotEmpty()) Texto(chico, letra(textoU(12.5), t2, FontWeight.SemiBold)) }
        }
    }
}

/** Lo que falta para tener datos nuevos. */
fun sinQue(f: Falla?) = when (f?.porque) { Porque.SinTelefono -> "Sin el teléfono cerca"; Porque.SinApp -> "Falta la app en tu teléfono"; Porque.No -> "No se pudo leer"; else -> "Sin internet" }

/** Una gráfica sin nada que dibujar todavía, dicho: cargando, sin red o sin datos. */
@Composable fun BoxScope.Hueco(q: Casa, llego: Boolean, sinDatos: String, ruta: String? = null) {
    val roto = ruta != null && q.perdidas.any { ruta in it }
    if (llego || roto || q.falla != null) Column(Modifier.en(120, 120, 170), Arrangement.spacedBy(8.u), Alignment.CenterHorizontally) { Icono(Iconos.SinDatos, C.tinta2, 34.u); Texto(if (llego) sinDatos else if (q.falla != null) sinQue(q.falla) else "No se pudo leer", letra(textoU(14), C.tinta2, FontWeight.SemiBold), lineas = 2) }
    else Carga(Modifier.en(120, 120))
}

/** El nombre de lo que se mira, arriba, y la única cifra que importa. */
@Composable fun BoxScope.Titular(t: String, cifra: String, unidad: String, i: ImageVector? = null, color: Color = C.tinta2) = Column(Modifier.en(120, 45, 170), Arrangement.spacedBy(1.u), Alignment.CenterHorizontally) {
    Row(horizontalArrangement = Arrangement.spacedBy(3.u), verticalAlignment = Alignment.CenterVertically) { if (i != null) Icono(i, color, 14.u); Texto(t, letra(textoU(12.5), C.tinta2, FontWeight.SemiBold)) }
    CifraUnidad(cifra, unidad, cifraU(35), C.tinta, tenue = C.tinta2, parte = 0.42f)
}
/** Un botón chico, con su zona de toque entera. */
@Composable fun Pildora(t: String, modifier: Modifier, toca: () -> Unit) = Box(modifier.clickable(remember { MutableInteractionSource() }, null, role = Role.Button, onClick = toca).sizeIn(minWidth = 64.dp, minHeight = 44.dp), Alignment.Center) { Box(Modifier.background(C.celda3, CircleShape).padding(horizontal = 11.u, vertical = 4.u)) { Texto(t, letra(textoU(12), C.tinta, FontWeight.SemiBold)) } }

@Composable fun PaginaDia(q: Casa) = Esfera {
    val d = q.dia; if (d == null || !d.hayAlgo()) { Hueco(q, d != null, "Hoy, sin lecturas", "periodo=dia"); return@Esfera }
    LineaDia(d, null, Modifier.semantics { contentDescription = "Hoy el sol dio ${kwh(d.solKwh, d.solCasi)} kilovatios hora y la casa gastó ${kwh(d.casaKwh, d.casaCasi)}" }); Titular("Hoy", kwh(d.solKwh, d.solCasi), "kWh", Iconos.Sol, C.sol)
}
@Composable fun PaginaSemana(q: Casa) = Esfera {
    val h = q.semana; if (h == null || h.puntos.all { it.pv == null }) { Hueco(q, h != null, "Sin lecturas estos días", "periodo=semana"); return@Esfera }
    Barras(h.puntos.map { it.pv }, Modifier.semantics { contentDescription = "En siete días el sol dio ${kwh(h.totales.pv, h.totales.pvEstimado)} kilovatios hora" }); Titular("7 días", kwh(h.totales.pv, h.totales.pvEstimado), "kWh", Iconos.Sol, C.sol)
    h.puntos.forEachIndexed { i, p -> msDe(p.ts)?.let { Texto(letraDia(diaDe(it, q.zona)), letra(cifraU(12), if (i == h.puntos.lastIndex) C.tinta else C.tinta2, FontWeight.Bold), Modifier.en(31 + 178f / h.puntos.size * (i + 0.5f), 196)) } }
}
@Composable fun PaginaPaneles(q: Casa, seVe: Boolean) = Esfera {
    val a = q.ahora; val e = entradasDe(q.lectura.takeIf { !a.vieja }, q.sistema); val mejor = e.maxOfOrNull { it.w ?: 0.0 } ?: 0.0; val total = ((a.sol ?: 0.0) / q.topeSolW).toFloat().coerceIn(0f, 1f)
    // Cada string, frente a lo que dan sus paneles; si no se sabe cuáles son, frente al que más da.
    val partes = if (e.size > 1) e.map { x -> x.parte?.toFloat() ?: x.w?.let { if (mejor > RUIDO_W) (it / mejor).toFloat() * total.coerceAtLeast(0.25f) else 0f } } else listOf(if (a.sol == null) null else total)
    Paneles(partes, seVe, Modifier.semantics { contentDescription = "Paneles: ${kw(a.sol, a.solCasi)} kilovatios. " + e.joinToString { "${it.nombre}, ${kw(it.w, it.calculada)}" } })
    Titular("Paneles", kw(a.sol, a.solCasi), "kW")
    if ((a.sol ?: 0.0) < RUIDO_W && !a.vieja) { val h = horaDe(LocalAhora.current, q.zona); q.dia?.let { d -> if (h > d.pone || h < d.sale) Texto("El sol sale a las ${reloj(d.sale)}", letra(textoU(12.5), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 205)) } }
    else if (e.size in 2..4) e.forEachIndexed { i, x -> Texto(kw(x.w, x.calculada), cifra(cifraU(17), C.tinta), Modifier.en(120 + ((i + 0.5f) / e.size * 2 - 1) * (if (e.size > 3) 76 else 88), 203)) }
    else if (e.size > 4) Texto("${e.count { (it.w ?: 0.0) > RUIDO_W }} de ${e.size} strings", letra(textoU(12.5), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 205))
}
@Composable fun PaginaInversor(q: Casa, seVe: Boolean) = Esfera {
    val a = q.ahora; val v = inversorDe(q.lectura, q.sistema, a.vieja); val cargaDeCalle = (a.bateria ?: 0.0) < -RUIDO_W && (a.calle ?: 0.0) > RUIDO_W && (a.sol ?: 0.0) < RUIDO_W
    val deSol = (a.sol ?: 0.0) > RUIDO_W; val dice = diceInversor(v.estado) ?: if (a.vieja) "Sin lecturas" else NADA; val parte = (v.parte ?: 0.0).toFloat()
    Onda(if (deSol) C.sol else if ((a.bateria ?: 0.0) > RUIDO_W || cargaDeCalle) C.bateria else C.calle, C.casa, if (a.vieja) 0f else parte, cargaDeCalle, v.estado == "falla", seVe, Modifier.semantics { contentDescription = "Inversor: $dice. ${kw(v.w)} kilovatios, ${numero(v.grados, 0)} grados" })
    TextoJusto(dice, cifra(cifraU(20), if (v.estado == "falla") C.falla else C.tinta), Modifier.en(120, 42, 168))
    Column(Modifier.en(120, 105, 46), Arrangement.Center, Alignment.CenterHorizontally) { Texto(kw(v.w), cifra(cifraU(20), C.tinta)); Texto("kW", cifra(cifraU(10.5), C.tinta2)) }
    if (v.grados != null || v.parte != null) Row(Modifier.en(120, 199, 160), Arrangement.spacedBy(12.u), Alignment.CenterVertically) { DatoChico(Iconos.Termometro, if ((v.grados ?: 0.0) > 70) C.aviso else C.tinta2, numero(v.grados, 0), "°C"); if (v.parte != null) DatoChico(Iconos.Rayo, C.tinta2, parte(v.parte), "%") }
}
@Composable private fun DatoChico(i: ImageVector, color: Color, t: String, unidad: String) = Row(horizontalArrangement = Arrangement.spacedBy(3.u), verticalAlignment = Alignment.CenterVertically) { Icono(i, color, 17.u); CifraUnidad(t, unidad, cifraU(22), C.tinta, tenue = C.tinta2, parte = 0.52f) }
/** La calle: cómo está y la última semana, una columna por día con la medianoche arriba. */
@Composable fun PaginaCalle(q: Casa) = Esfera {
    val c = q.calle; if (c == null || c.motivo != null || c.puntos.isEmpty()) { Hueco(q, c != null, "Sin conexión a la calle", "/calle"); return@Esfera }
    val z = q.zona; val ahora = LocalAhora.current; val d = remember(c) { diasDeCalle(c, ahora, z).takeLast(7) }; val sit = q.sistema?.situacion; val corte = sit?.calle == "sin_luz"; val min = d.sumOf { x -> x.cortes.sumOf { (it.endInclusive - it.start) * 60 } }.toInt(); val desde = c.cortes.firstOrNull { it.hasta == null }?.let { msDe(it.desde) }
    val chico = if (corte) desde?.let { "desde las ${relojMs(it, z)}" } ?: "" else sinCortes(d.size, c.puntos.takeLast(7).count { it.seSabe }, d.sumOf { it.cortes.size }, min)
    val grande = when (sit?.calle) { "sin_luz" -> "Sin luz"; "con_luz" -> "Con luz"; else -> NADA }
    Cortes(d, null, Modifier.semantics { contentDescription = "La calle: $grande. $chico" })
    Column(Modifier.en(120, 47, 180), Arrangement.spacedBy(2.u), Alignment.CenterHorizontally) { Row(horizontalArrangement = Arrangement.spacedBy(5.u), verticalAlignment = Alignment.CenterVertically) { Icono(if (corte) Iconos.SinLuz else Iconos.Calle, if (corte) C.fallaViva else C.calle, 22.u); Texto(grande, cifra(cifraU(27), if (corte) C.falla else C.tinta)) }; TextoJusto(chico, letra(textoU(12.5), C.tinta2, FontWeight.SemiBold)) }
    c.puntos.takeLast(7).forEachIndexed { i, p -> fechaDe(p.fecha)?.let { Texto(letraDia(it), letra(cifraU(12), if (i == 6) C.tinta else C.tinta2, FontWeight.Bold), Modifier.en(45 + 150f / 7 * (i + 0.5f), 191)) } }
}
