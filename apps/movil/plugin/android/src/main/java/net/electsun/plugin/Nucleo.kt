package net.electsun.plugin

/** Lo de Rust que corre sin la app abierta (`src-tauri/src/segundo.rs`, `nucleo::avisos`). No arranca Tauri. */
internal object Nucleo {
    init {
        System.loadLibrary("electsun_movil_lib")
    }

    /** Una orden con sus datos en JSON; contesta en JSON. */
    @JvmStatic external fun avisos(orden: String, datos: String): String
}
