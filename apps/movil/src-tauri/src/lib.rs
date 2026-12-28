//! La app de Android: las pantallas de `apps/web` y, por debajo, lo que pone `tauri-plugin-electsun`.

use tauri_plugin_electsun::Ajustes;

#[cfg(target_os = "android")]
mod segundo;

/// Una sola vez en el programa: lleva las pantallas dentro.
fn contexto() -> tauri::Context<tauri::Wry> {
    tauri::generate_context!()
}

fn ajustes() -> Ajustes {
    Ajustes {
        clave: env!("DE_CLAVE"),
        canal: env!("DE_CANAL"),
        servidor: env!("DE_SERVIDOR"),
        repuesto: env!("DE_REPUESTO"),
        capa: env!("DE_CAPA").parse().unwrap_or(0),
        numero: env!("DE_NUMERO").parse().unwrap_or(0),
        base: env!("DE_BASE"),
        depurando: cfg!(debug_assertions),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut contexto = contexto();
    let electsun = tauri_plugin_electsun::monta(&mut contexto, ajustes());
    tauri::Builder::default().plugin(electsun).run(contexto).expect("no arrancó la app");
}
