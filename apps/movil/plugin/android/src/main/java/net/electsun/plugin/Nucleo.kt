package net.electsun.plugin

/** Lo de Rust que corre sin la app abierta (`src-tauri/src/segundo.rs`, `nucleo::avisos`). No arranca Tauri. */
internal object Nucleo {
    init {
        System.loadLibrary("electsun_movil_lib")
    }

    /** Una orden con sus datos en JSON; contesta en JSON. */
    @JvmStatic external fun avisos(orden: String, datos: String): String

    /** El sobre comprimido para el reloj (`nucleo::reloj`). `sesion` nula: nadie dentro; vacía: no se pudo leer. */
    @JvmStatic external fun reloj(pedido: ByteArray, sesion: String?): ByteArray

    /** Confirma el código de un reloj con la sesión del teléfono; el sobre dice cómo fue. */
    @JvmStatic external fun relojVincula(pedido: ByteArray, sesion: String?): ByteArray

    /** El JSON de `/electsun/sesion`, o vacío si lo que el reloj ya tiene sigue valiendo. */
    @JvmStatic external fun relojSesion(carpeta: String, sesion: String?): String
}
