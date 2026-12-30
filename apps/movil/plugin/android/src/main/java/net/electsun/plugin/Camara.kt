package net.electsun.plugin

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.provider.Settings
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView

private const val HUBO_UN_NO = "hubo_un_no"

/** Un permiso que se pide al usarlo, nunca al abrir la app: el de la cámara y el de los avisos. */
class Permiso(private val activity: Activity, private val cual: String = Manifest.permission.CAMERA, private val apunta: String = "electsun.camara") {
    fun dado() = activity.checkSelfPermission(cual) == PackageManager.PERMISSION_GRANTED

    /**
     * `dado`; `no`, sin permiso pero Android todavía pregunta; `nunca`, ya no pregunta y solo se cambia en los ajustes.
     *
     * Android no lo dice: antes del primer «no» y después del último contesta lo mismo. Por eso se apunta que hubo uno en medio,
     * mirando al volver de su ventana (`onResume`). Cerrar la ventana sin contestar no cuenta.
     */
    fun estado(): String {
        val notas = activity.getSharedPreferences(apunta, Context.MODE_PRIVATE)
        if (dado()) {
            if (notas.contains(HUBO_UN_NO)) notas.edit().remove(HUBO_UN_NO).apply()
            return "dado"
        }
        if (activity.shouldShowRequestPermissionRationale(cual)) {
            notas.edit().putBoolean(HUBO_UN_NO, true).apply()
            return "no"
        }
        return if (notas.getBoolean(HUBO_UN_NO, false)) "nunca" else "no"
    }

    fun abreAjustes() = activity.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", activity.packageName, null)),
    )
}

/**
 * Lo que la página le pide a Android. Envuelve al de wry (`RustWebChromeClient`), que es quien pide el permiso y abre la
 * cámara o los archivos; aquí solo se le pone portero. Si una versión nueva de wry cambia más métodos, hay que añadirlos.
 */
class Portero(private val de: WebChromeClient, private val permiso: Permiso) : WebChromeClient() {
    /** La cámara, y solo a las pantallas de la app. El micrófono y lo demás, nunca: wry los daría. */
    override fun onPermissionRequest(request: PermissionRequest) {
        val o = request.origin
        val nuestra = o.scheme == "https" && o.host == "tauri.localhost" && o.port == -1
        val soloCamara = request.resources.isNotEmpty() && request.resources.all { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE }
        if (nuestra && soloCamara) de.onPermissionRequest(request) else request.deny()
    }

    /**
     * Con `capture`, wry abre la cámara del teléfono si hay permiso y lo pide si no. Sin él, Android no deja abrirla y wry
     * contesta «nada»: se ofrece entonces elegir una foto ya hecha.
     */
    override fun onShowFileChooser(webView: WebView, filePathCallback: ValueCallback<Array<Uri?>?>, fileChooserParams: FileChooserParams): Boolean {
        if (!fileChooserParams.isCaptureEnabled || permiso.dado()) return de.onShowFileChooser(webView, filePathCallback, fileChooserParams)
        return de.onShowFileChooser(webView, { r ->
            if (r == null && !permiso.dado()) de.onShowFileChooser(webView, filePathCallback, SinCapture(fileChooserParams))
            else filePathCallback.onReceiveValue(r)
        }, fileChooserParams)
    }

    private class SinCapture(private val de: FileChooserParams) : FileChooserParams() {
        override fun getMode() = de.mode
        override fun getAcceptTypes(): Array<String> = de.acceptTypes
        override fun isCaptureEnabled() = false
        override fun getTitle() = de.title
        override fun getFilenameHint() = de.filenameHint
        override fun createIntent(): Intent = de.createIntent()
    }

    override fun onShowCustomView(view: View, callback: CustomViewCallback) = de.onShowCustomView(view, callback)
    override fun onHideCustomView() = de.onHideCustomView()
    override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult) = de.onJsAlert(view, url, message, result)
    override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult) = de.onJsConfirm(view, url, message, result)
    override fun onJsPrompt(view: WebView, url: String, message: String, defaultValue: String, result: JsPromptResult) =
        de.onJsPrompt(view, url, message, defaultValue, result)
    override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) =
        de.onGeolocationPermissionsShowPrompt(origin, callback)
    override fun getDefaultVideoPoster(): Bitmap? = de.defaultVideoPoster
    override fun onConsoleMessage(consoleMessage: ConsoleMessage) = de.onConsoleMessage(consoleMessage)
    override fun onReceivedTitle(view: WebView, title: String) = de.onReceivedTitle(view, title)
}
