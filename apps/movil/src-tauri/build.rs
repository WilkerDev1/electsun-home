//! Lo que se fija al compilar, desde el entorno. Sin clave pública no entra ninguna actualización.
use std::{env, path::Path, time::SystemTime};

use sha2::{Digest, Sha256};

fn main() {
    let depurando = env::var("PROFILE").as_deref() != Ok("release");
    let pide = |n: &str, si_no: &str| {
        println!("cargo:rerun-if-env-changed={n}");
        env::var(n).ok().filter(|v| !v.trim().is_empty()).unwrap_or_else(|| si_no.to_owned())
    };
    // La misma variable que usa la construcción de la web (`apps/web/vite.config.ts`), con los mismos de omisión.
    let servidor = pide("ELECTSUN_SERVIDOR", if depurando { "http://10.0.2.2:8150" } else { "https://app.electsun.net" });
    let servidor = servidor.trim().trim_end_matches('/').to_owned();
    assert!(depurando || servidor.starts_with("https://"), "fuera de la depuración, ELECTSUN_SERVIDOR va con https");
    let repuesto = pide("ELECTSUN_REPUESTO", if depurando { "" } else { "https://github.com/WilkerDev1/electsun-home/releases/latest/download" });
    let clave = pide("ELECTSUN_CLAVE_PUBLICA", "");
    let canal = pide("ELECTSUN_CANAL", "pruebas");
    assert!(canal == "pruebas" || canal == "estable", "ELECTSUN_CANAL: pruebas o estable");

    // El número de las pantallas de dentro: un paquete tiene que ser más nuevo que esto.
    println!("cargo:rerun-if-changed=../../web/dist-movil/index.html");
    let ahora = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let numero = pide("ELECTSUN_NUMERO", &ahora.to_string());
    numero.parse::<u64>().expect("ELECTSUN_NUMERO es un número");

    // Qué dibujos van dentro: con eso, una actualización baja solo lo que cambia. Sin la lista, baja entera.
    let lista = Path::new("../../web/dist-movil/escenas.json");
    println!("cargo:rerun-if-changed={}", lista.display());
    let base = std::fs::read(lista).map(|b| Sha256::digest(&b).iter().map(|x| format!("{x:02x}")).collect::<String>()).unwrap_or_default();

    println!("cargo:rerun-if-changed=../capa");
    let capa = std::fs::read_to_string(Path::new("../capa")).expect("apps/movil/capa");
    capa.trim().parse::<u32>().expect("apps/movil/capa es un número");

    for (n, v) in [("SERVIDOR", &servidor), ("REPUESTO", &repuesto), ("CLAVE", &clave), ("CANAL", &canal), ("NUMERO", &numero), ("CAPA", &capa.trim().to_owned()), ("BASE", &base)] {
        println!("cargo:rustc-env=DE_{n}={v}");
    }
    tauri_build::build();
}
