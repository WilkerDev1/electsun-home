/// Las órdenes que las pantallas pueden pedir. La lista escrita está en `docs/app-android.md`.
const ORDENES: &[&str] = &[
    "capa", "listo", "barras", "tema", "vibra", "atras", "bordes",
    "secreto_lee", "secreto_guarda", "secreto_borra",
    "actualiza_mira", "actualiza_instala",
    "archivo_abre", "archivo_comparte",
    "camara_estado", "camara_ajustes", "enlace_toma",
    "subida_pendiente",
    "avisos_estado", "avisos_pide", "avisos_ajustes", "avisos_mira",
    "reloj_estado", "reloj_pon",
];

/// Lo que Play no deja: instalar el propio APK. Solo entra en el manifiesto con la característica `propia`.
const PROPIA: &str = r#"<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
<uses-permission android:name="android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION" />"#;

/// El filtro con el que un enlace de nuestro servidor abre la app. El servidor, como huecos que rellena Gradle con
/// `ELECTSUN_SERVIDOR` (`app/build.gradle.kts`); los caminos, de `apps/movil/enlaces.json`, la misma lista que comprueba
/// lo que llega (`nucleo/src/enlace.rs`). Sin esquema propio: `electsun://` lo podría registrar cualquier otra app.
fn filtro_de_enlaces() -> String {
    println!("cargo:rerun-if-changed=../enlaces.json");
    let lista = std::fs::read_to_string("../enlaces.json").expect("apps/movil/enlaces.json");
    let mut s = String::from(
        r#"<intent-filter android:autoVerify="true">
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="${enlaceEsquema}" />
    <data android:host="${enlaceHost}" />
"#,
    );
    // Una lista de palabras en minúsculas (lo comprueba `nucleo`): no hace falta un lector de JSON aquí.
    for p in lista.split('"').skip(1).step_by(2) {
        s += &format!("    <data android:path=\"/{p}\" />\n");
        if !p.is_empty() {
            s += &format!("    <data android:pathPrefix=\"/{p}/\" />\n");
        }
    }
    s + "</intent-filter>"
}

fn main() {
    tauri_plugin::Builder::new(ORDENES).android_path("android").build();
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("android") {
        let permisos = if std::env::var_os("CARGO_FEATURE_PROPIA").is_some() { PROPIA } else { "" };
        tauri_plugin::mobile::update_android_manifest("ELECTSUN_PROPIA", "manifest", permisos.into()).expect("el manifiesto de Android");
        tauri_plugin::mobile::update_android_manifest("ELECTSUN_ENLACES", "activity", filtro_de_enlaces()).expect("el manifiesto de Android");
    }
}
