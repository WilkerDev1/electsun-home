package net.electsun.home.datos

import java.io.File
import java.security.MessageDigest

/** Lo último que llegó de cada ruta, para abrir con algo a la vista y para cuando no hay red. */
class Guardado(private val carpeta: File) {
    private fun huella(t: String, n: Int) = MessageDigest.getInstance("SHA-256").digest(t.toByteArray()).take(n).joinToString("") { "%02x".format(it) }
    /** Lo de un sistema empieza por su huella, para poder borrarlo entero. */
    private fun de(ruta: String) = File(carpeta, (SISTEMA.find(ruta)?.let { huella(it.groupValues[1], 8) + "-" } ?: "") + huella(ruta, 12))
    fun lee(ruta: String): Pair<String, Long>? = runCatching { de(ruta).takeIf { it.exists() }?.let { it.readText() to it.lastModified() } }.getOrNull()
    fun escribe(ruta: String, texto: String, ms: Long) { runCatching { carpeta.mkdirs(); val f = de(ruta); val t = File(carpeta, f.name + ".tmp"); t.writeText(texto); t.renameTo(f); f.setLastModified(ms) } }
    fun borra(ruta: String) { de(ruta).delete() }
    fun borraSistema(id: String) { val h = huella(id, 8) + "-"; carpeta.listFiles()?.forEach { if (it.name.startsWith(h)) it.delete() } }
    fun borra() { carpeta.deleteRecursively() }
    /** Los días pasados se quedan un tiempo; más viejo no dice nada. */
    fun limpia(ahora: Long) { carpeta.listFiles()?.forEach { if (ahora - it.lastModified() > 40L * 86_400_000) it.delete() } }
    private companion object { val SISTEMA = Regex("^/sistemas/([^/?]+)") }
}
