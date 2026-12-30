package net.electsun.home.ui.pantallas

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.runtime.key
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
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import net.electsun.home.Bloque
import net.electsun.home.datos.Casa
import net.electsun.home.datos.Falla
import net.electsun.home.datos.Porque
import net.electsun.home.nucleo.*
import net.electsun.home.ui.*
import net.electsun.home.ui.graficas.*
import kotlin.math.abs

/** El flujo: quién da, quién recibe y cuánto, ahora mismo. */
@Composable fun Flujo(q: Casa, seVe: Boolean, abre: Abre = Cerrado, viene: Viene? = null) = Esfera {
    val s = q.sistema; val a = q.ahora; val sit = s?.situacion; val corte = sit?.calle == "sin_luz"; val apagada = sit?.casa == "apagada"
    val f = if (a.vieja) emptyList() else flujos(a); val hay = buildSet { add(Nodo.Sol); add(Nodo.Casa); if (s?.tieneCalle != false) add(Nodo.Calle); if (s?.tieneBateria != false) add(Nodo.Bateria) }
    val activos = buildSet { for (x in f) { add(x.de); add(x.a) }; if ((a.sol ?: 0.0) > RUIDO_W) add(Nodo.Sol); if ((a.casa ?: 0.0) > RUIDO_W) add(Nodo.Casa) }
    val habla = "Flujo de energía. Sol ${kw(a.sol, a.solCasi)} kilovatios. Casa ${kw(a.casa, a.casaCasi)}. " + (if (Nodo.Bateria in hay) "Batería ${pct(a.soc)} por ciento, ${sentidoBateria(a.bateria)}. " else "") + if (Nodo.Calle in hay) "Calle ${if (corte) "sin luz" else sentidoCalle(a.calle)}." else ""
    val o = q.historia?.origenConsumo; val total = o?.let { it.solar + it.bateria + it.red + it.generador + it.sinOrigen }?.takeIf { it > 0.05 }
    AnilloFlujo(f, hay, a.soc, activos, corte, apagada, seVe, Modifier.lienzo().semantics { contentDescription = habla }, viene, viene?.astro != null && viene.nodo != Nodo.Bateria, abre, if (o == null || total == null) null else listOf(o.solar / total, o.bateria / total, o.red / total))
    if (abre.monta) DetalleOrigen(q, abre)
    Box(Modifier.fillMaxSize().seCierra(abre)) {
    val sol = Nodo.Sol in activos; val casa = Nodo.Casa in activos && !apagada
    Tumbado(Nodo.Sol, viene?.nodo == Nodo.Sol && sol, 120, 21.5f, Iconos.Sol, kw(a.sol, a.solCasi), "kW", if (sol) C.sobreSol else C.sobreSolCaja)
    if (Nodo.Calle in hay) Tumbado(Nodo.Calle, false, 120, 218.5f, if (corte) Iconos.SinLuz else Iconos.Calle, if (corte) "sin luz" else kw(a.calle), if (corte) "" else "kW", if (corte) C.sobreFalla else C.sobreCalle)
    DePie(Nodo.Casa, 218.2f, if (apagada) Iconos.SinLuz else Iconos.Casa, if (apagada) NADA else kw(a.casa, a.casaCasi), "kW", if (casa) C.sobreCasa else C.tinta2, viene?.nodo == Nodo.Casa && casa)
    if (Nodo.Bateria in hay) {
        // Cada mitad en el color que se lee sobre el agua o fuera de ella.
        val paso = LocalPaso.current; val corta = aguaPieza(((a.soc ?: 0.0) / 100).toFloat()) / 240; val i = if (sit?.bateria == "cargando") Iconos.Rayo else Iconos.Bateria
        Box(Modifier.fillMaxSize().drawWithContent { val e = paso.t; clipRect(bottom = size.height * corta * (1 - tramo(e, 0.06f, 0.2f))) { this@drawWithContent.drawContent() } }) { DePie(Nodo.Bateria, 21.8f, i, pct(a.soc), "%", C.sobreBateriaCaja) }
        Box(Modifier.fillMaxSize().drawWithContent { val e = paso.t; clipRect(top = size.height * corta * (1 - tramo(e, 0.06f, 0.2f))) { this@drawWithContent.drawContent() } }) { DePie(Nodo.Bateria, 21.8f, i, pct(a.soc), "%", C.sobreBateria) }
    }
    // En medio, lo que mueve ahora la batería, que en su pieza lleva la carga.
    if (f.isEmpty()) Texto(if (a.vieja) (a.ms?.let { "Leído: ${horaODia(it, LocalAhora.current, q.zona)}" } ?: "Sin lecturas") else if (apagada) "Sin energía" else "Nada en marcha", letra(textoU(13), C.tinta2), Modifier.en(120, 120, 130).then(Modifier.hondo()), 2)
    }
}
@Composable private fun BoxScope.Tumbado(n: Nodo, igual: Boolean, x: Number, y: Number, i: ImageVector, t: String, unidad: String, color: Color) = Row(Modifier.en(x, y, 130), Arrangement.spacedBy(4.u), Alignment.CenterVertically) { Icono(i, color, 19.u, Modifier.hondo()); if (unidad.isEmpty()) Texto(t, cifra(cifraU(18), color), Modifier.hondo()) else CifraUnidad(t, unidad, cifraU(23), color, sola = Modifier.viaja(n.name, igual), resto = Modifier.hondo()) }
@Composable private fun BoxScope.DePie(n: Nodo, x: Number, i: ImageVector, t: String, unidad: String, color: Color, igual: Boolean = false) = Column(Modifier.en(x, 120, 44), Arrangement.spacedBy(1.u), Alignment.CenterHorizontally) { Icono(i, color, 19.u, Modifier.hondo()); Rueda(t, cifra(cifraU(if (t.length > 3) 15 else if (t.length > 2 && '.' !in t) 18 else 21), color), Modifier.viaja(n.name, igual)); Texto(unidad, cifra(cifraU(10.5), color.copy(alpha = 0.8f)), Modifier.hondo()) }

fun Float.dato(): Double? = if (isNaN()) null else toDouble()

/** La batería: la esfera es el tanque. */
@Composable fun BateriaTanque(q: Casa, seVe: Boolean, abre: Abre = Cerrado) = Esfera {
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
    Tanque(a.soc, a.bateria, reserva?.pct ?: q.sistema?.reservaPct, seVe, Modifier.lienzo().semantics { contentDescription = "Batería al ${pct(a.soc)} por ciento, ${sentidoBateria(a.bateria)}. $grande $chico. Hoy cargó ${kwhDe(cargo)} y dio ${kwhDe(uso)} kilovatios hora" }, q.diaAbre, abre) { mojado ->
        Esfera(Modifier.seCierra(abre), fondo = Color.Transparent) {
            val t = if (mojado) C.sobreBateria else C.tinta; val t2 = if (mojado) Color(0xFF06364F) else C.sobreBateriaCaja
            Row(Modifier.en(120, 200, 140).then(Modifier.hondo()), Arrangement.spacedBy(3.u), Alignment.CenterVertically) { val w = a.bateria; Icono(if ((w ?: 0.0) < -RUIDO_W) Iconos.Rayo else Iconos.Bateria, t2, 16.u); Texto(sentidoBateria(w, sit?.bateria) + if (w != null && abs(w) > RUIDO_W) " ${kw(w)} kW" else "", letra(textoU(13), t2, FontWeight.SemiBold)) }
            CifraUnidad(pct(a.soc), "%", cifraU(78), t, Modifier.en(120, 88).then(Modifier.hondo(20f, 0.3f)), tenue = t2, parte = 0.42f)
            Column(Modifier.en(120, 148, 190).then(Modifier.hondo()), Arrangement.spacedBy(1.u), Alignment.CenterHorizontally) { if (grande.isNotEmpty()) Texto(grande, cifra(cifraU(25), t)); if (chico.isNotEmpty()) Texto(chico, letra(textoU(12.5), t2, FontWeight.SemiBold)) }
        }
    }
    if (abre.monta) DetalleCarga(q, abre)
}

/** Lo que falta para tener datos nuevos. */
fun sinQue(f: Falla?) = when (f?.porque) { Porque.SinTelefono -> "Sin el teléfono cerca"; Porque.SinApp -> "Falta la app en tu teléfono"; Porque.No -> "No se pudo leer"; else -> "Sin internet" }

/** Una gráfica sin nada que dibujar todavía, dicho: cargando, sin red o sin datos. */
@Composable fun BoxScope.Hueco(q: Casa, llego: Boolean, sinDatos: String, ruta: String? = null) {
    val roto = ruta != null && q.perdidas.any { ruta in it }
    if (llego || roto || q.falla != null) Column(Modifier.en(120, 120, 170).then(Modifier.hondo()), Arrangement.spacedBy(8.u), Alignment.CenterHorizontally) { Icono(Iconos.SinDatos, C.tinta2, 34.u); Texto(if (llego) sinDatos else if (q.falla != null) sinQue(q.falla) else "No se pudo leer", letra(textoU(14), C.tinta2, FontWeight.SemiBold), lineas = 2) }
    else Carga(Modifier.en(120, 120).then(Modifier.hondo()))
}

/** El nombre de lo que se mira, arriba, y la única cifra que importa. */
@Composable fun BoxScope.Titular(t: String, cifra: String, unidad: String, i: ImageVector? = null, color: Color = C.tinta2, abre: Abre = Cerrado) = Column(Modifier.en(120, 45, 170).then(Modifier.seCierra(abre)), Arrangement.spacedBy(1.u), Alignment.CenterHorizontally) {
    Row(horizontalArrangement = Arrangement.spacedBy(3.u), verticalAlignment = Alignment.CenterVertically) { if (i != null) Icono(i, color, 14.u, Modifier.viaja("icono", true)); Texto(t, letra(textoU(12.5), C.tinta2, FontWeight.SemiBold), Modifier.hondo(16f, 0f)) }
    CifraUnidad(cifra, unidad, cifraU(35), C.tinta, Modifier.hondo(30f, 0f), tenue = C.tinta2, parte = 0.42f)
}
/** Un botón chico, con su zona de toque entera. */
@Composable fun Pildora(t: String, modifier: Modifier, toca: () -> Unit) { val s = remember { MutableInteractionSource() }; Box(modifier.clickable(s, null, role = Role.Button, onClick = toca).sizeIn(minWidth = 64.dp, minHeight = 44.dp), Alignment.Center) { Box(Modifier.cede(s).fondoBoton(s, C.celda3).padding(horizontal = 11.u, vertical = 4.u)) { Texto(t, letra(textoU(12), C.tinta, FontWeight.SemiBold)) } } }

@Composable fun PaginaDia(q: Casa, abre: Abre = Cerrado) = Esfera {
    val d = q.diaAbre; val f = q.abreEn; val dice = diceDia(f, q.hoy); if (d == null || !d.hayAlgo()) { Hueco(q, d != null, "Hoy, sin lecturas", "periodo=dia"); return@Esfera }
    LineaDia(d, Modifier.lienzo().enCarril(abre.carril, f, 228f).semantics { contentDescription = "$dice el sol dio ${kwh(d.solKwh, d.solCasi)} kilovatios hora y la casa gastó ${kwh(d.casaKwh, d.casaCasi)}" }, abre.para(f, TRAMOS), (q.ahora.sol ?: 0.0) > RUIDO_W); Titular(dice, kwh(d.solKwh, d.solCasi), "kWh", Iconos.Sol, C.sol, abre)
    if (abre.monta) { OtrosDias(abre, f, 228f) { o -> q.diaEn(o)?.takeIf { it.hayAlgo() }?.let { LineaDia(it, abre = abre.para(o, TRAMOS)) } ?: SinDia(q, o, false) }; DetalleDia(q, abre) }
}
@Composable fun PaginaSemana(q: Casa, abre: Abre = Cerrado) = Esfera {
    val h = q.semana; if (h == null || h.puntos.all { it.pv == null }) { Hueco(q, h != null, "Sin lecturas estos días", "periodo=semana"); return@Esfera }
    // El mes entra cuando ha llegado; mientras, las siete siguen ahí.
    val mes = q.mes?.takeIf { abre.monta && abre.mes && it.puntos.any { p -> p.pv != null || p.carga != null } }; val n = h.puntos.size
    val d = remember(h) { h.puntos.map { Par(it.pv, it.carga) } }; val m = remember(mes) { mes?.puntos?.map { Par(it.pv, it.carga) } }; val f = remember(h) { h.puntos.map { msDe(it.ts)?.let { t -> diaDe(t, q.zona) } } }
    Dias(d, m, abre.sel, Modifier.lienzo().semantics { contentDescription = "En siete días el sol dio ${kwh(h.totales.pv, h.totales.pvEstimado)} kilovatios hora" }, abre, f.indexOf(q.abreEn).let { if (it < 0) 0 else n - 1 - it }); Titular(f.lastOrNull()?.takeIf { it < diaDe(LocalAhora.current, q.zona) }?.let { "7 días, hasta ${diceDia(it, diaDe(LocalAhora.current, q.zona)).lowercase()}" } ?: "7 días", kwh(h.totales.pv, h.totales.pvEstimado), "kWh", Iconos.Sol, C.sol, abre)
    // Las letras van con sus barras, del pie al medio.
    val u = uPx(); val quedan = haciaF(if (abre.mes) 0f else 1f, Muelle.efecto()); val elegido = if (abre.monta) abre.sel ?: (n - 1) else n - 1
    f.forEachIndexed { i, x -> if (x != null) { val x0 = 31 + 178f / n * (i + 0.5f); val x1 = 120 + (i - (n - 1) / 2f) * 192f / n
        Texto(letraDia(x), letra(cifraU(12), if (i == elegido) C.tinta else C.tinta2, FontWeight.Bold), Modifier.en(x0, 196).graphicsLayer { val o = abre.a(); translationX = (x1 - x0) * u * o; translationY = -55 * u * o; alpha = mezcla(1f, quedan.value.coerceIn(0f, 1f), o.coerceIn(0f, 1f)) }.then(Modifier.hondo(14f))) } }
    if (abre.monta) DetalleDias(q, h, abre)
}
/** Viniendo de la batería, solo se ve lo que ya asoma por encima del agua. */
@Composable private fun Modifier.asoma(): Modifier { val p = LocalPaso.current; val s = LocalSitios.current; val hasta = remember { Path() }; return if (p.entra != Bloque.Bateria) this else drawWithContent { val agua = s.agua; if (p.t > 0f && agua != null) { agua(hasta, size.width, size.height); clipPath(hasta, ClipOp.Difference) { this@drawWithContent.drawContent() } } else drawContent() } }
@Composable fun PaginaPaneles(q: Casa, seVe: Boolean, abre: Abre = Cerrado) = Esfera(Modifier.asoma()) {
    val a = q.ahora; val e = entradasDe(q.lectura.takeIf { !a.vieja }, q.sistema); val mejor = e.maxOfOrNull { it.w ?: 0.0 } ?: 0.0; val total = ((a.sol ?: 0.0) / q.topeSolW).toFloat().coerceIn(0f, 1f); val n = e.size
    // Cada string, frente a lo que dan sus paneles; si no se sabe cuáles son, frente al que más da.
    val conPlaca = e.all { it.placaW != null }; val partes = if (n > 1) e.map { x -> if (conPlaca) x.parte?.toFloat() else x.w?.let { if (mejor > RUIDO_W) (it / mejor).toFloat() * total.coerceAtLeast(0.25f) else 0f } } else listOf(if (a.sol == null) null else total)
    val h = horaDe(LocalAhora.current, q.zona); val sale = if (a.sol != null && a.sol < RUIDO_W && !a.vieja) q.dia?.takeIf { h > it.pone || h < it.sale }?.sale else null
    Paneles(partes, seVe, Modifier.lienzo().semantics { contentDescription = "Paneles: ${kw(a.sol, a.solCasi)} kilovatios. " + e.joinToString { "${it.nombre}, ${kw(it.w, it.calculada)}" } }, abre, sale != null, abre.monta && !abre.mes && diaDeStrings(q) != null)
    Titular("Paneles", kw(a.sol, a.solCasi), "kW", abre = abre)
    if (abre.monta) DetallePaneles(q, partes, abre)
    val pie = Modifier.hondo().seCierra(abre)
    if (sale != null) Texto("El sol sale a las ${reloj(sale)}", letra(textoU(12.5), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 205).then(pie))
    else if (n in 2..4) e.forEachIndexed { i, x ->
        // Su número arriba, en la mesa; su cifra, al pie.
        val y = Techo.ARRIBA + 14; Box(Modifier.en(Techo.x(n, i, 0.5f, y), y, 30).then(pie), Alignment.Center) { Texto(numeroDe(x.nombre, i), cifra(cifraU(11), if (x.w == null) C.tinta2 else tonoString(i, n)), Modifier.background(Color(0xE60B1530), CircleShape).padding(horizontal = 5.u, vertical = 1.u)) }
        CifraUnidad(kw(x.w, x.calculada), if (n == 2) "kW" else "", cifraU(if (n == 2) 20 else if (n == 3) 18 else 16), if (x.w == null) C.tinta2 else C.tinta, Modifier.en(120 + ((i + 0.5f) / n * 2 - 1) * (if (n == 4) 74 else if (n == 3) 82 else 86), 201).then(pie), tenue = C.tinta2, parte = 0.5f)
    }
    else if (n > 4) Texto("${e.count { (it.w ?: 0.0) > RUIDO_W }} de $n strings", letra(textoU(12.5), C.tinta2, FontWeight.SemiBold), Modifier.en(120, 205).then(pie))
}
/** La máquina por dentro: qué le entra, qué saca y cuánto se esfuerza. Lo demás que mide, en su detalle. */
@Composable fun PaginaInversor(q: Casa, seVe: Boolean) = Esfera {
    val a = q.ahora; val v = inversorDe(q.lectura, q.sistema, a.vieja); val t = trabajoDe(a, q.sistema, v.estado); val pulso = if (a.vieja) Pulso.Mudo else if (v.estado == "falla") Pulso.Falla else if (t.trabaja) Pulso.Trabaja else Pulso.Reposa
    val dice = if (a.vieja) "Sin lecturas" else t.dice ?: if (pulso == Pulso.Reposa) "En reposo" else NADA; val tope = (q.sistema?.potenciaInversorKw?.takeIf { it > 0 }?.times(1000) ?: t.w ?: 1.0).coerceAtLeast(1.0)
    val entran = cables(listOf(Nodo.Sol, Nodo.Bateria, Nodo.Calle), tope, t::de); val salen = cables(listOf(Nodo.Casa, Nodo.Bateria, Nodo.Calle), tope, t::a)
    fun dicho(l: List<Cable>, w: (Nodo) -> Double) = l.filter { w(it.n) > 0 }.joinToString { "${nombreNodo(it.n)} ${kw(w(it.n))}" }.ifEmpty { "nada" }
    Maquina(t, pulso, entran, salen, seVe, Modifier.lienzo().semantics { contentDescription = "Inversor: $dice. " + (if (t.w == null) "" else "Pasan ${kw(t.w, t.casi)} kilovatios. Entra: ${dicho(entran, t::de)}. Sale: ${dicho(salen, t::a)}. ") + (v.grados?.let { "${numero(it, 0)} grados" } ?: "") })
    TextoJusto(dice, cifra(cifraU(19), if (pulso == Pulso.Falla) C.falla else C.tinta), Modifier.en(120, 38, 170).then(Modifier.hondo()))
    // Quién da, a la izquierda; quién recibe, a la derecha.
    for (l in 0..1) for (x in if (l == 0) entran else salen) key(l, x.n) { val u = uPx(); Icono(iconoNodo(x.n), colorNodo(x.n), 19.u, Modifier.en(120 + (if (l == 0) -PUNTA else PUNTA), MAQUINA_Y, 22).graphicsLayer { val h = x.hay.value; alpha = h.coerceIn(0f, 1f); translationY = (x.y.value - MAQUINA_Y) * u; val e = 0.6f + 0.4f * h; scaleX = e; scaleY = e }.then(Modifier.hondo())) }
    val w = kw(t.w, t.casi); Column(Modifier.en(120, MAQUINA_PANTALLA, 66).then(Modifier.hondo(0f, 0.6f)), Arrangement.Center, Alignment.CenterHorizontally) { Rueda(w, cifra(cifraU(if (w.length > 5) 17 else if (w.length > 4) 20 else 25), if (t.w == null) C.tinta2 else C.tinta)); Texto("kW", cifra(cifraU(11), C.tinta2)) }
    val pie = Modifier.en(120, 197, 160).then(Modifier.hondo())
    if (a.vieja) a.ms?.let { Texto("Leído: ${horaODia(it, LocalAhora.current, q.zona)}", letra(textoU(12.5), C.tinta2, FontWeight.SemiBold), pie) }
    else if (v.grados != null || t.parte != null) Row(pie, Arrangement.spacedBy(12.u, Alignment.CenterHorizontally), Alignment.CenterVertically) { if (v.grados != null) DatoChico(Iconos.Termometro, if (v.grados > 70) C.aviso else C.tinta2, numero(v.grados, 0), "°C"); if (t.parte != null && t.parte >= 0.005 && pulso == Pulso.Trabaja) DatoChico(Iconos.Rayo, if (t.parte > 0.9) C.aviso else C.tinta2, (if (t.casi) "≈" else "") + parte(t.parte), "%") }
}
fun iconoNodo(n: Nodo) = when (n) { Nodo.Sol -> Iconos.Sol; Nodo.Casa -> Iconos.Casa; Nodo.Calle -> Iconos.Calle; Nodo.Bateria -> Iconos.Bateria }
fun nombreNodo(n: Nodo) = when (n) { Nodo.Sol -> "sol"; Nodo.Casa -> "casa"; Nodo.Calle -> "calle"; Nodo.Bateria -> "batería" }
@Composable private fun DatoChico(i: ImageVector, color: Color, t: String, unidad: String) = Row(horizontalArrangement = Arrangement.spacedBy(3.u), verticalAlignment = Alignment.CenterVertically) { Icono(i, color, 17.u); CifraUnidad(t, unidad, cifraU(22), C.tinta, tenue = C.tinta2, parte = 0.52f) }
/** La calle: cómo está y la última semana, una columna por día con la medianoche arriba. */
@Composable fun PaginaCalle(q: Casa, abre: Abre = Cerrado) = Esfera {
    val c = q.calle; if (c == null || c.motivo != null || c.puntos.isEmpty()) { Hueco(q, c != null, "Sin conexión a la calle", "/calle"); return@Esfera }
    val z = q.zona; val ahora = LocalAhora.current; val todos = remember(c) { diasDeCalle(c, ahora, z) }; val d = todos.takeLast(7); val sit = q.sistema?.situacion; val corte = sit?.calle == "sin_luz"; val min = d.sumOf { x -> x.cortes.sumOf { (it.endInclusive - it.start) * 60 } }.toInt(); val desde = c.cortes.firstOrNull { it.hasta == null }?.let { msDe(it.desde) }
    val chico = if (corte) desde?.let { "desde las ${relojMs(it, z)}" } ?: "" else sinCortes(d.size, c.puntos.takeLast(7).count { it.seSabe }, d.sumOf { it.cortes.size }, min)
    val grande = when (sit?.calle) { "sin_luz" -> "Sin luz"; "con_luz" -> "Con luz"; else -> NADA }
    Cortes(todos, abre.sel, Modifier.lienzo().semantics { contentDescription = "La calle: $grande. $chico" }, abre)
    if (abre.monta) DetalleCalle(c, todos, q, abre)
    Column(Modifier.en(120, 47, 180).then(Modifier.hondo()).seCierra(abre), Arrangement.spacedBy(2.u), Alignment.CenterHorizontally) { Row(horizontalArrangement = Arrangement.spacedBy(5.u), verticalAlignment = Alignment.CenterVertically) { Icono(if (corte) Iconos.SinLuz else Iconos.Calle, if (corte) C.fallaViva else C.calle, 22.u); Texto(grande, cifra(cifraU(27), if (corte) C.falla else C.tinta)) }; TextoJusto(chico, letra(textoU(12.5), C.tinta2, FontWeight.SemiBold)) }
    c.puntos.takeLast(7).forEachIndexed { i, p -> fechaDe(p.fecha)?.let { Texto(letraDia(it), letra(cifraU(12), if (i == 6) C.tinta else C.tinta2, FontWeight.Bold), Modifier.en(45 + 150f / 7 * (i + 0.5f), 191).then(Modifier.hondo(14f)).seCierra(abre)) } }
}
