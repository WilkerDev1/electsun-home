package net.electsun.home.datos

import java.io.File
import java.security.MessageDigest

/** Lo último que llegó de cada ruta, para abrir con algo a la vista y para cuando no hay red. */
class Guardado(private val carpeta: File) {
    private fun de(ruta: String) = File(carpeta, MessageDigest.getInstance("SHA-256").digest(ruta.toByteArray()).take(12).joinToString("") { "%02x".format(it) })
    fun lee(ruta: String): Pair<String, Long>? = runCatching { de(ruta).takeIf { it.exists() }?.let { it.readText() to it.lastModified() } }.getOrNull()
    fun escribe(ruta: String, texto: String, ms: Long) { runCatching { carpeta.mkdirs(); val f = de(ruta); val t = File(carpeta, f.name + ".tmp"); t.writeText(texto); t.renameTo(f); f.setLastModified(ms) } }
    fun borra() { carpeta.deleteRecursively() }
    /** Los días pasados se quedan un tiempo; más viejo no dice nada. */
    fun limpia(ahora: Long) { carpeta.listFiles()?.forEach { if (ahora - it.lastModified() > 40L * 86_400_000) it.delete() } }
}
