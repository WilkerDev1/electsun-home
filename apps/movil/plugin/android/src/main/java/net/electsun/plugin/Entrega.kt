package net.electsun.plugin

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import androidx.core.content.FileProvider
import java.io.File

/** El nuestro, aparte del que trae la app: dos proveedores no pueden llamarse igual. */
class Archivos : FileProvider()

/**
 * Pasa a otra app un archivo que el binario dejó en su carpeta privada: para verlo, o a la hoja de compartir (que incluye
 * guardarlo). El permiso es de lectura, de ese archivo y para esa vez. Sin permiso de almacenamiento.
 */
class Entrega(private val activity: Activity) {
    /** Devuelve por qué no se pudo, o nulo. */
    fun entrega(ruta: String, tipo: String, abrir: Boolean): String? {
        val archivo = File(ruta).canonicalFile
        val cajon = File(activity.cacheDir, "archivos").canonicalPath + File.separator
        require(archivo.path.startsWith(cajon) && archivo.isFile) { "fuera de su carpeta" }
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.archivos", archivo)

        val intento = if (abrir) Intent(Intent.ACTION_VIEW).setDataAndType(uri, tipo)
        else Intent(Intent.ACTION_SEND).setType(tipo).putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_TITLE, archivo.name)
        intento.clipData = ClipData.newRawUri(archivo.name, uri)
        intento.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        return try {
            activity.startActivity(if (abrir) intento else Intent.createChooser(intento, null))
            null
        } catch (_: ActivityNotFoundException) {
            "sin_visor"
        }
    }
}
