package net.electsun.home.nucleo

import net.electsun.home.datos.Sistema
import net.electsun.home.datos.SistemaFlota
import java.text.Normalizer

/** Una fila de la lista, venga de `/flota` o, si falta, de `/sistemas`. */
data class Fila(
    val id: String, val nombre: String, val lugar: String, val cliente: String?, val estado: String, val dice: String,
    val solW: Double?, val casaW: Double?, val soc: Double?, val chispa: List<Double?>, val ultima: Long?, val alertas: Int,
)

private val PESO = mapOf("falla" to 0, "sin_conexion" to 1, "aviso" to 2, "sin_datos" to 3, "bien" to 4)
fun peso(estado: String) = PESO[estado] ?: 3

fun filaDe(s: SistemaFlota, campo: Boolean) = Fila(
    s.id, s.nombre, listOfNotNull(s.sector.ifBlank { null }, s.provincia).distinct().joinToString(", "), s.cliente, s.estado,
    if (campo) s.situacion.fraseCampo.ifBlank { s.situacion.frase } else s.situacion.frase,
    s.produccionW.valor, s.consumoW.valor, s.socPct.valor, s.chispa, msDe(s.ultimaLectura), s.alertas,
)
fun filaDe(s: Sistema, campo: Boolean) = Fila(
    s.id, s.nombre, listOfNotNull(s.sector.ifBlank { null }, s.provincia).distinct().joinToString(", "), s.cliente, estadoDe(s),
    if (campo) s.situacion.fraseCampo.ifBlank { s.situacion.frase } else s.situacion.frase, null, null, null, emptyList(), msDe(s.monitoreo?.ultimaLectura), s.alertasActivas,
)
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
