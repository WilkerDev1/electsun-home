package net.electsun.home.nucleo

import net.electsun.home.datos.Sistema
import net.electsun.home.datos.SistemaFlota
import java.text.Normalizer

/** Una fila de la lista, venga de `/flota` o, si falta, de `/sistemas`. */
data class Fila(
    val id: String, val nombre: String, val lugar: String, val cliente: String?, val estado: String, val dice: String,
    val solW: Double?, val casaW: Double?, val soc: Double?, val chispa: List<Double?>, val ultima: Long?, val alertas: Int,
    val solCasi: Boolean = false, val casaCasi: Boolean = false, val hoyKwh: Double? = null, val hoyCasi: Boolean = false,
    /** Cómo está la batería y quién alimenta la casa, dicho por el servidor. */ val bateria: String = "sin_dato", val fuentes: List<String> = emptyList(),
)

private val PESO = mapOf("falla" to 0, "sin_conexion" to 1, "aviso" to 2, "sin_datos" to 3, "bien" to 4)
fun peso(estado: String) = PESO[estado] ?: 3

fun filaDe(s: SistemaFlota, campo: Boolean) = Fila(
    s.id, s.nombre, listOfNotNull(s.sector.ifBlank { null }, s.provincia).distinct().joinToString(", "), s.cliente, s.estado,
    if (campo) s.situacion.fraseCampo.ifBlank { s.situacion.frase } else s.situacion.frase,
    s.produccionW.valor, s.consumoW.valor, s.socPct.valor, s.chispa, msDe(s.ultimaLectura), s.alertas,
    s.produccionW.aproximado, s.consumoW.aproximado, s.hoyKwh.valor, s.hoyKwh.aproximado, s.situacion.bateria, s.situacion.fuentes,
)
fun filaDe(s: Sistema, campo: Boolean) = Fila(
    s.id, s.nombre, listOfNotNull(s.sector.ifBlank { null }, s.provincia).distinct().joinToString(", "), s.cliente, estadoDe(s),
    if (campo) s.situacion.fraseCampo.ifBlank { s.situacion.frase } else s.situacion.frase, null, null, null, emptyList(), msDe(s.monitoreo?.ultimaLectura), s.alertasActivas,
)
/** Una cifra del renglón, con su dibujo. Sin cifra, solo dice quién alimenta la casa. */
data class Cifra(val que: Que, val cifra: String = "", val unidad: String = "")
enum class Que { Sol, Casa, Calle, Bateria, Cargando }
/**
 * Lo que más dice de un sistema en este momento. Con sol, lo que dan los paneles. Sin él, lo que gasta la casa y de dónde sale; si no se mide la casa,
 * lo que se produjo hoy. La batería, siempre que se sepa.
 */
fun vistazo(f: Fila): List<Cifra> = buildList {
    if ((f.solW ?: 0.0) > RUIDO_W) add(Cifra(Que.Sol, kw(f.solW, f.solCasi), "kW"))
    else if (f.casaW != null) { if ("calle" in f.fuentes) add(Cifra(Que.Calle)); add(Cifra(Que.Casa, kw(f.casaW, f.casaCasi), "kW")) }
    else if (f.hoyKwh != null) add(Cifra(Que.Sol, kwh(f.hoyKwh, f.hoyCasi), "kWh"))
    else if (f.solW != null) add(Cifra(Que.Sol, kw(f.solW, f.solCasi), "kW"))
    if (f.soc != null) add(Cifra(if (f.bateria == "cargando") Que.Cargando else Que.Bateria, pct(f.soc), "%"))
}

/** Sin `/flota`, el estado sale de lo que el servidor ya decidió. */
fun estadoDe(s: Sistema) = when {
    s.averiado != null || s.situacion.tono == "urgente" -> "falla"
    s.monitoreo != null && !s.monitoreo.enLinea && !s.monitoreo.volviendo -> "sin_conexion"
    s.situacion.tono == "aviso" -> "aviso"
    s.situacion.tono == "sin_datos" -> "sin_datos"
    else -> "bien"
}

/** El mío primero; después, lo que pide ojo y, dentro de cada grupo, por nombre. */
fun ordena(filas: List<Fila>, mio: String?): List<Fila> = filas.sortedWith(compareBy<Fila> { it.id != mio }.thenBy { peso(it.estado) }.thenBy { llano(it.nombre) })

private val TILDES = Regex("\\p{M}+")
fun llano(s: String) = TILDES.replace(Normalizer.normalize(s, Normalizer.Form.NFD), "").lowercase().trim()
/** Todas las palabras, en cualquier orden y sin tildes: el dictado no siempre las pone. */
fun busca(filas: List<Fila>, texto: String): List<Fila> {
    val p = llano(texto).split(' ').filter { it.isNotBlank() }; if (p.isEmpty()) return filas
    return filas.filter { f -> val t = llano("${f.nombre} ${f.lugar} ${f.cliente ?: ""}"); p.all { it in t } }
}
