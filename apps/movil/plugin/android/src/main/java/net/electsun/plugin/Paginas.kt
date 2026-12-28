package net.electsun.plugin

/** De qué paquete sale la página de subir, y sus archivos (`src-tauri/src/segundo.rs`). No arranca Tauri. */
internal object Paginas {
    init {
        System.loadLibrary("electsun_movil_lib")
    }

    /** `datos`: la carpeta de datos de la app. Cero: las pantallas puestas no traen la página. */
    @JvmStatic external fun abre(datos: String): Long
    @JvmStatic external fun lee(cual: Long, ruta: String): ByteArray?
    /** Dos líneas: la dirección del servidor y la política de la página. */
    @JvmStatic external fun reglas(cual: Long): String
    @JvmStatic external fun suelta(cual: Long)
}
