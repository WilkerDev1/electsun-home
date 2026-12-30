package net.electsun.home.datos

import java.io.File
import java.security.MessageDigest
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

/**
 * Lo último que llegó, para abrir con algo a la vista y para cuando no hay red. Un archivo comprimido por sistema y otro para la lista: así lo de uno
 * cabe en pocos KB y se va entero. Lo nuevo espera en memoria y pasa al disco cada [CADA] o al llamar a [asienta]. Uno a medias o de una versión de
 * antes cuenta como que no está.
 */
class Guardado(private val carpeta: File, private val reloj: () -> Long = System::currentTimeMillis, private val fijado: () -> String? = { null }) {
    private class Cosa(val ruta: String, val ms: Long, val texto: String)
    /** Lo de un sistema: de cada ruta, solo la última fecha; de los días sueltos, dos. */
    private class Cajon(val cosas: LinkedHashMap<String, Cosa> = LinkedHashMap(), var sucio: Boolean = false)
    private val abiertos = LinkedHashMap<String, Cajon>(8, 0.75f, true)
    private var asentado = reloj()
    /** Sube al borrar: lo que se pidió antes ya no se guarda. */ @Volatile var vez = 0; private set

    private fun archivo(cajon: String) = File(carpeta, cajon + FIN)
    private fun deSistema(id: String) = MessageDigest.getInstance("SHA-256").digest(id.toByteArray()).take(8).joinToString("") { "%02x".format(it) }
    private fun cajonDe(ruta: String) = SISTEMA.find(ruta)?.let { deSistema(it.groupValues[1]) } ?: LISTA
    private fun abre(cajon: String) = abiertos.getOrPut(cajon) {
        val f = archivo(cajon)
        runCatching {
            // De dos en dos: cuándo y qué ruta, y lo que contestó. El JSON no lleva saltos de línea.
            val l = GZIPInputStream(f.inputStream()).bufferedReader().use { it.readText() }.split('\n')
            // Abrirlo cuenta como usarlo, aunque no haya red.
            Cajon().also { c -> for ((a, t) in l.chunked(2)) { val r = a.substringAfter(' '); c.cosas[tipo(r)] = Cosa(r, a.substringBefore(' ').toLong(), t) }; f.setLastModified(reloj()) }
        }.getOrElse { Cajon() }
    }.also { olvidaLimpios() }
    /** En memoria, lo que falta por escribir y los dos últimos. */
    private fun olvidaLimpios() { val i = abiertos.values.iterator(); var sobran = abiertos.size - 2; while (sobran > 0 && i.hasNext()) if (!i.next().sucio) { i.remove(); sobran-- } else sobran-- }

    @Synchronized fun lee(ruta: String): Pair<String, Long>? = abre(cajonDe(ruta)).cosas[tipo(ruta)]?.takeIf { it.ruta == ruta }?.let { it.texto to it.ms }
    /** [vez]: la que había al pedirlo. */
    @Synchronized fun escribe(ruta: String, texto: String, ms: Long, vez: Int = this.vez) {
        if (vez != this.vez) return
        val c = abre(cajonDe(ruta)); val a = c.cosas[tipo(ruta)]; if (!cabe(c, ruta)) return
        // Lo mismo otra vez no se apunta hasta pasado un rato: queda con su hora de antes, nunca con una más nueva.
        if (a == null || a.ruta != ruta || a.texto != texto || ms - a.ms !in 0..IGUAL) { c.cosas[tipo(ruta)] = Cosa(ruta, ms, texto); c.sucio = true }
        if (reloj() - asentado !in 0 until CADA) asienta()
    }
    /** De cada día suelto quedan los [DIAS] últimos: al llegar uno nuevo sale el más viejo, y uno más viejo que todos no entra. */
    private fun cabe(c: Cajon, ruta: String): Boolean {
        if (!deDia(ruta)) return true
        val otros = c.cosas.keys.filter { it != ruta && deDia(it) && it.replace(FECHA, "") == ruta.replace(FECHA, "") }.sortedDescending()
        if (otros.size >= DIAS && otros[DIAS - 1] > ruta) return false
        otros.drop(DIAS - 1).forEach(c.cosas::remove); return true
    }
    /** Pasa al disco lo que falte y deja sitio. */
    @Synchronized fun asienta() {
        asentado = reloj(); if (abiertos.values.none { it.sucio }) return
        carpeta.mkdirs()
        for ((n, c) in abiertos) if (c.sucio) {
            val t = File(carpeta, "$n.tmp")
            // Si no se pudo, sigue pendiente. Uno solo nunca pasa de la mitad de [TOTAL]: la lista y el fijado caben siempre.
            if (runCatching { GZIPOutputStream(t.outputStream()).bufferedWriter().use { it.write(c.cosas.values.joinToString("\n") { x -> "${x.ms} ${x.ruta}\n${x.texto}" }) }; if (enDisco(t) > TOTAL / 2) t.delete() else check(t.renameTo(archivo(n))) }.onFailure { t.delete() }.isSuccess) { c.sucio = false; archivo(n).setLastModified(reloj()) }
        }
        olvidaLimpios(); haceSitio()
    }
    /** El fijado y la lista se quedan; de los demás, los últimos abiertos que quepan. */
    private fun haceSitio() {
        val (mios, otros) = carpeta.listFiles().orEmpty().partition { it.name.endsWith(FIN) }; otros.forEach { it.delete() }
        val mio = fijado()?.let { deSistema(it) + FIN }; val (fijos, demas) = mios.partition { it.name == LISTA + FIN || it.name == mio }
        var queda = TOTAL - fijos.sumOf(::enDisco); var n = if (fijos.any { it.name == mio }) 1 else 0; var lleno = false
        for (f in demas.map { it to it.lastModified() }.sortedByDescending { it.second }.map { it.first }) { queda -= enDisco(f); n++; if (n > SISTEMAS || queda < 0) lleno = true; if (lleno) { f.delete(); abiertos.remove(f.name.removeSuffix(FIN)) } }
    }

    @Synchronized fun borra(ruta: String) { val n = cajonDe(ruta); val c = abre(n); if (c.cosas.remove(tipo(ruta)) == null) return; vez++; if (c.cosas.isEmpty()) tira(n) else { c.sucio = true; asienta() } }
    @Synchronized fun borraSistema(id: String) { vez++; tira(deSistema(id)) }
    @Synchronized fun borra() { vez++; abiertos.clear(); carpeta.deleteRecursively() }
    private fun tira(cajon: String) { abiertos.remove(cajon); archivo(cajon).delete() }

    companion object {
        /** Todo lo guardado, en bloques de disco. */ const val TOTAL = 512 * 1024L
        /** Con el fijado. */ const val SISTEMAS = 20
        /** Lo que espera en memoria lo que va llegando. */ const val CADA = 5 * 60_000L
        private const val IGUAL = 10 * 60_000L
        private const val FIN = ".gz"; private const val LISTA = "lista"; private const val BLOQUE = 4096L
        private val SISTEMA = Regex("^/sistemas/([^/?]+)"); private val FECHA = Regex("&fecha=[0-9-]+")
        /** Hoy y ayer, para ver el día entero de madrugada y sin conexión. */ private const val DIAS = 2
        private fun deDia(ruta: String) = "periodo=dia" in ruta && FECHA in ruta
        /** La ruta sin su fecha: lo de hoy ocupa el sitio de lo de ayer. Los días sueltos la conservan. */
        private fun tipo(ruta: String) = if (deDia(ruta)) ruta else ruta.replace(FECHA, "")
        fun enDisco(f: File) = (f.length() + BLOQUE - 1) / BLOQUE * BLOQUE
    }
}
