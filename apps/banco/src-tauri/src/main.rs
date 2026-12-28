//! La app de los Electsun Link. Abre una ventana, arranca su servidor y enseña sus pantallas. La ventana no puede llamar a nada de Rust ni
//! salir de ese servidor: aquí no hay órdenes.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod servidor;

use std::{path::PathBuf, sync::{Arc, Mutex, atomic::{AtomicBool, AtomicU16, Ordering}}, time::Duration};

use servidor::{Dicho, Servidor, buscar_node};
use tauri::{Manager, RunEvent, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// Lo que tarda en guardar las plantas y soltar los puertos.
const PARAR: Duration = Duration::from_secs(12);

/// El repositorio. Por ahora la app se usa desde él; el paquete con todo dentro está en `docs/banco-link.md`.
fn raiz() -> PathBuf {
    std::env::var_os("ELECTSUN_RAIZ").map_or_else(|| PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/../../..")), PathBuf::from)
}

/// Solo la página de dentro y el servidor propio.
fn permitida(url: &Url, puerto: u16) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" => url.host_str() == Some("tauri.localhost") || (puerto > 0 && url.host_str() == Some("127.0.0.1") && url.port_or_known_default() == Some(puerto)),
        _ => false,
    }
}

fn contar(ventana: &WebviewWindow, inicio: &Url, fallo: &str) {
    let mut url = inicio.clone();
    url.set_fragment(Some(fallo));
    let _ = ventana.navigate(url);
}

fn main() {
    let vivo: Arc<Mutex<Option<Servidor>>> = Arc::default();
    let cerrando = Arc::new(AtomicBool::new(false));
    let (suyo, cierra) = (vivo.clone(), cerrando.clone());
    let app = tauri::Builder::default()
        .setup(move |app| {
            let puerto = Arc::new(AtomicU16::new(0));
            let mira = puerto.clone();
            let ventana = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Electsun Link")
                .inner_size(1280.0, 840.0)
                .min_inner_size(720.0, 560.0)
                .on_navigation(move |url| permitida(url, mira.load(Ordering::Relaxed)))
                .build()?;
            let inicio = ventana.url()?;
            let guion = raiz().join("apps/banco/src/index.ts");
            let datos = std::env::var_os("BANCO_DATOS").map_or_else(|| app.path().app_local_data_dir(), |d| Ok(PathBuf::from(d)))?;
            let (v, i) = (ventana.clone(), inicio.clone());
            let dicho = AtomicBool::new(false);
            let arranque = buscar_node().and_then(|node| {
                Servidor::arrancar(&node, &guion, &datos, move |d| match d {
                    Some(Dicho::Puerto(p)) => {
                        puerto.store(p, Ordering::Relaxed);
                        if let Ok(url) = Url::parse(&format!("http://127.0.0.1:{p}/links.html")) {
                            let _ = v.navigate(url);
                        }
                    }
                    Some(Dicho::Fallo(f)) => {
                        dicho.store(true, Ordering::Relaxed);
                        contar(&v, &i, &f);
                    }
                    None if !cierra.load(Ordering::Relaxed) && !dicho.load(Ordering::Relaxed) => contar(&v, &i, "El servidor de la app se paró. Ciérrala y ábrela otra vez."),
                    None => {}
                })
            });
            match arranque {
                Ok(s) => *suyo.lock().unwrap() = Some(s),
                Err(f) => contar(&ventana, &inicio, &f),
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("no arrancó la app");
    app.run(move |_, evento| {
        if let RunEvent::Exit = evento {
            cerrando.store(true, Ordering::Relaxed);
            if let Some(mut s) = vivo.lock().unwrap().take() {
                s.parar(PARAR);
            }
        }
    });
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn la_ventana_no_sale_de_su_servidor() {
        let va = |u: &str, p| permitida(&Url::parse(u).unwrap(), p);
        assert!(va("tauri://localhost/index.html#x", 0) && va("http://tauri.localhost/", 0) && va("http://127.0.0.1:8471/links.html", 8471));
        for u in ["http://127.0.0.1:8092/estado", "http://localhost:8471/", "https://electsun.net/", "file:///etc/hosts", "http://127.0.0.1.malo.test:8471/"] {
            assert!(!va(u, 8471), "{u}");
        }
        assert!(!va("http://127.0.0.1/", 0));
    }
}
