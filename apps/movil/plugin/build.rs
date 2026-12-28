/// Las órdenes que las pantallas pueden pedir. La lista escrita está en `docs/app-android.md`.
const ORDENES: &[&str] = &[
    "capa", "listo", "barras", "tema", "vibra", "atras", "bordes",
    "secreto_lee", "secreto_guarda", "secreto_borra",
    "actualiza_mira", "actualiza_instala",
    "archivo_abre", "archivo_comparte",
];

/// Lo que Play no deja: instalar el propio APK. Solo entra en el manifiesto con la característica `propia`.
const PROPIA: &str = r#"<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
<uses-permission android:name="android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION" />"#;

fn main() {
    tauri_plugin::Builder::new(ORDENES).android_path("android").build();
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android") {
        let permisos = if std::env::var_os("CARGO_FEATURE_PROPIA").is_some() { PROPIA } else { "" };
        tauri_plugin::mobile::update_android_manifest("ELECTSUN_PROPIA", "manifest", permisos.into()).expect("el manifiesto de Android");
    }
}
