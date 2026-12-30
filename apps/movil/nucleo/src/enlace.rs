//! Un enlace que llega de fuera (la cámara del teléfono, WhatsApp) es un dato, no una orden: solo mueve de pantalla, y solo
//! si es de nuestro servidor y de una pantalla de la lista.
//!
//! La lista es `apps/movil/enlaces.json`, la misma de la que sale el filtro del manifiesto (`plugin/build.rs`): en Android 14
//! y anteriores solo cuentan los caminos escritos ahí. Una prueba de la web la compara con las direcciones que ella entiende.

use url::Url;

const LISTA: &str = include_str!("../../enlaces.json");
/// Más largo que esto no es un enlace de la app.
const MAX: usize = 2048;

/// Las pantallas, por el primer trozo de su dirección. La vacía es el inicio.
pub fn pantallas() -> Vec<String> {
    serde_json::from_str(LISTA).expect("apps/movil/enlaces.json")
}

/// La ruta dentro de la app, o nada. Solo `/vincular`, `/acceso` y `/reloj` conservan lo que va detrás: es lo que leen.
pub fn ruta(enlace: &str, servidor: &str) -> Option<String> {
    if enlace.len() > MAX {
        return None;
    }
    let (u, s) = (Url::parse(enlace).ok()?, Url::parse(servidor).ok()?);
    if u.scheme() != s.scheme() || u.host_str() != s.host_str() || u.port_or_known_default() != s.port_or_known_default() {
        return None;
    }
    if !u.username().is_empty() || u.password().is_some() {
        return None;
    }
    // `Url` ya resolvió los `..`, escritos o codificados.
    let camino = u.path().trim_end_matches('/');
    let mut trozos = camino.split('/').skip(1);
    let primero = trozos.next().unwrap_or("");
    if !pantallas().iter().any(|p| p == primero) {
        return None;
    }
    // Ni archivos ni barras seguidas: eso no es una pantalla.
    let resto: Vec<&str> = trozos.collect();
    if (primero.is_empty() && !resto.is_empty()) || resto.iter().any(|t| t.is_empty()) || resto.last().is_some_and(|t| es_archivo(t)) {
        return None;
    }
    let mut ruta = if camino.is_empty() { "/".to_owned() } else { camino.to_owned() };
    if ["vincular", "acceso", "reloj"].contains(&primero) {
        if !resto.is_empty() {
            return None;
        }
        for (marca, v) in [('?', u.query()), ('#', u.fragment())] {
            if let Some(v) = v {
                ruta.push(marca);
                ruta.push_str(v);
            }
        }
    }
    Some(ruta)
}

fn es_archivo(t: &str) -> bool {
    t.rsplit_once('.').is_some_and(|(_, e)| !e.is_empty() && e.chars().all(|c| c.is_ascii_alphanumeric()))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    const S: &str = "https://app.electsun.net";

    #[test]
    fn las_pantallas_entran_y_sin_nada_detras() {
        for (de, a) in [
            ("https://app.electsun.net", "/"),
            ("https://app.electsun.net/", "/"),
            ("https://app.electsun.net:443/sistemas", "/sistemas"),
            ("https://APP.electsun.net/sistemas/abc/def?x=1#y", "/sistemas/abc/def"),
            ("https://app.electsun.net/visita/123/", "/visita/123"),
            ("https://app.electsun.net/?c=123", "/"),
        ] {
            assert_eq!(ruta(de, S).as_deref(), Some(a), "{de}");
        }
    }

    #[test]
    fn vincular_y_acceso_conservan_su_codigo() {
        assert_eq!(ruta("https://app.electsun.net/vincular?l=EL-AAAA-BBBB#c=123456", S).as_deref(), Some("/vincular?l=EL-AAAA-BBBB#c=123456"));
        assert_eq!(ruta("https://app.electsun.net/acceso?c=abc", S).as_deref(), Some("/acceso?c=abc"));
        assert_eq!(ruta("https://app.electsun.net/reloj?c=123456", S).as_deref(), Some("/reloj?c=123456"));
        assert_eq!(ruta("https://app.electsun.net/acceso/otra", S), None);
    }

    #[test]
    fn lo_de_otro_sitio_o_que_no_es_pantalla_no_entra() {
        for de in [
            "http://app.electsun.net/sistemas",
            "https://app.electsun.net:8443/sistemas",
            "https://otro.net/sistemas",
            "https://app.electsun.net.otro.net/sistemas",
            "https://app.electsun.net@otro.net/sistemas",
            "https://alguien@app.electsun.net/sistemas",
            "electsun://sistemas",
            "javascript:alert(1)",
            "https://app.electsun.net/api/sistemas",
            "https://app.electsun.net/movil/pruebas-apk.json",
            "https://app.electsun.net/mapa/rd.pmtiles",
            "https://app.electsun.net/.well-known/assetlinks.json",
            "https://app.electsun.net/escenas/casa.webp",
            "https://app.electsun.net/sistemas/foto.png",
            "https://app.electsun.net/sistemas/../api/yo",
            "https://app.electsun.net/sistemas/%2e%2e/api/yo",
            "https://app.electsun.net//otro.net/x",
            "https://app.electsun.net/sistemas//x",
            "https://app.electsun.net/como/cliente/0",
            "no es un enlace",
        ] {
            assert_eq!(ruta(de, S), None, "{de}");
        }
        assert_eq!(ruta(&format!("{S}/sistemas/{}", "a".repeat(3000)), S), None);
    }

    #[test]
    fn la_demo_local_va_en_claro_y_con_su_puerto() {
        let s = "http://10.0.2.2:8474";
        assert_eq!(ruta("http://10.0.2.2:8474/sistemas", s).as_deref(), Some("/sistemas"));
        assert_eq!(ruta("http://10.0.2.2:8150/sistemas", s), None);
        assert_eq!(ruta("https://10.0.2.2:8474/sistemas", s), None);
    }

    #[test]
    fn la_lista_no_deja_pasar_la_api_ni_los_archivos() {
        let l = pantallas();
        assert!(l.iter().all(|p| p.chars().all(|c| c.is_ascii_lowercase())), "{l:?}");
        for no in ["api", "movil", "mapa", "escenas", "assets", "como"] {
            assert!(!l.iter().any(|p| p == no), "{no}");
        }
    }
}
