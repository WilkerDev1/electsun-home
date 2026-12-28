//! Los archivos que salen de la app: un documento del servidor o algo hecho en las pantallas. Se dejan en una carpeta privada,
//! con un nombre limpio y de un tipo que no se ejecuta, solo el rato que hace falta para que otra app lo lea.

use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use crate::red::agente;

/// El servidor no admite subidas de más de 15 MB.
pub const MAX_DOCUMENTO: u64 = 20 * 1024 * 1024;
/// Lo que se acepta de las pantallas (un CSV, el dibujo en PNG).
pub const MAX_COMPARTIR: usize = 8 * 1024 * 1024;
/// Cuánto se queda lo bajado: lo justo para que la otra app lo lea.
pub const DURA: Duration = Duration::from_secs(30 * 60);

/// Por qué no se pudo. El código va tal cual a las pantallas.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Falla {
    /// La dirección, el nombre o el tipo no son de los que se admiten.
    Pedido,
    Sesion,
    NoExiste,
    Grande,
    Red,
    Disco,
}

impl Falla {
    pub fn codigo(self) -> &'static str {
        match self {
            Falla::Pedido => "pedido",
            Falla::Sesion => "sesion",
            Falla::NoExiste => "no_existe",
            Falla::Grande => "grande",
            Falla::Red => "red",
            Falla::Disco => "disco",
        }
    }
}

/// Lo único que se baja: `/api/documentos/…` y `/api/fotos/…`, sin saltos de carpeta ni otro servidor.
pub fn ruta_vale(ruta: &str) -> bool {
    let Some(resto) = ["/api/documentos/", "/api/fotos/"].iter().find_map(|p| ruta.strip_prefix(p)) else {
        return false;
    };
    let (id, consulta) = resto.split_once('?').map_or((resto, ""), |(i, c)| (i, c));
    !id.is_empty()
        && id.len() <= 64
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        && consulta.len() <= 400
        && consulta.bytes().all(|b| b.is_ascii_alphanumeric() || b"=&%._~!*'()+-".contains(&b))
}

/// La extensión de los tipos que se entregan. Ninguno se ejecuta.
pub fn extension(tipo: &str) -> Option<&'static str> {
    match tipo {
        "application/pdf" => Some("pdf"),
        "image/jpeg" => Some("jpg"),
        "image/png" => Some("png"),
        "text/csv" => Some("csv"),
        _ => None,
    }
}

/// Un nombre suelto con la extensión de su tipo: sin carpetas, sin ocultos, sin letras que den la vuelta al texto.
pub fn nombre_limpio(pedido: &str, extension: &str) -> String {
    let suelto: String = pedido
        .chars()
        .map(|c| {
            let raro = c.is_control()
                || "/\\:*?\"<>|".contains(c)
                || matches!(c, '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}');
            if raro { ' ' } else { c }
        })
        .collect();
    let mut base = suelto.split_whitespace().collect::<Vec<_>>().join(" ");
    if let Some((antes, ext)) = base.rsplit_once('.')
        && ["pdf", "jpg", "jpeg", "png", "webp", "csv"].iter().any(|e| ext.eq_ignore_ascii_case(e))
    {
        base = antes.to_owned();
    }
    let base = base.trim_matches(|c| c == '.' || c == ' ');
    // El sistema de archivos cuenta bytes.
    let mut corto = String::new();
    for c in base.chars() {
        if corto.len() + c.len_utf8() > 120 {
            break;
        }
        corto.push(c);
    }
    let corto = corto.trim_matches(|c| c == '.' || c == ' ');
    format!("{}.{extension}", if corto.is_empty() { "documento" } else { corto })
}

/// El nombre que da el servidor (`filename*=UTF-8''…`), sin descifrarlo de más.
fn nombre_de(cabecera: &str) -> Option<String> {
    let cifrado = cabecera.split(';').find_map(|p| p.trim().strip_prefix("filename*=UTF-8''"))?;
    let (mut b, mut i, dados) = (Vec::with_capacity(cifrado.len()), 0, cifrado.as_bytes());
    while i < dados.len() {
        let par = (dados[i] == b'%').then(|| cifrado.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok())).flatten();
        match par {
            Some(v) => {
                b.push(v);
                i += 3;
            }
            None => {
                b.push(dados[i]);
                i += 1;
            }
        }
    }
    String::from_utf8(b).ok()
}

/// La carpeta de lo que se entrega. Cada archivo va en la suya, para que se llame como tiene que llamarse.
pub struct Cajon {
    raiz: PathBuf,
}

impl Cajon {
    pub fn en(raiz: PathBuf) -> Self {
        Self { raiz }
    }

    /// Todo fuera: al abrir la app y al cambiar de cuenta.
    pub fn vacia(&self) {
        let _ = fs::remove_dir_all(&self.raiz);
    }

    /// Fuera lo que lleve más de `edad`.
    pub fn purga(&self, edad: Duration) {
        let Ok(dentro) = fs::read_dir(&self.raiz) else { return };
        for e in dentro.flatten() {
            let vieja = e.metadata().and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|d| d >= edad));
            if vieja {
                let _ = fs::remove_dir_all(e.path());
            }
        }
    }

    fn hueco(&self) -> Result<PathBuf, Falla> {
        static VAN: AtomicU64 = AtomicU64::new(0);
        let ahora = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
        let c = self.raiz.join(format!("{ahora:x}-{:x}", VAN.fetch_add(1, Ordering::Relaxed)));
        fs::create_dir_all(&c).map_err(|_| Falla::Disco)?;
        Ok(c)
    }

    /// Lo que hicieron las pantallas, tal cual.
    pub fn guarda(&self, nombre: &str, tipo: &str, datos: &[u8]) -> Result<PathBuf, Falla> {
        let ext = extension(tipo).ok_or(Falla::Pedido)?;
        if datos.len() > MAX_COMPARTIR {
            return Err(Falla::Grande);
        }
        let destino = self.hueco()?.join(nombre_limpio(nombre, ext));
        fs::write(&destino, datos).map_err(|_| Falla::Disco)?;
        Ok(destino)
    }

    /// Baja un documento de **nuestro** servidor con la sesión. No sigue desvíos: la sesión no sale a ningún otro sitio.
    /// `solo_https`: fuera de la depuración, nada en claro.
    pub fn baja(&self, servidor: &str, ruta: &str, sesion: &str, solo_https: bool) -> Result<(PathBuf, &'static str), Falla> {
        if !ruta_vale(ruta) {
            return Err(Falla::Pedido);
        }
        let r = agente(solo_https)
            .max_redirects(0)
            .http_status_as_error(false)
            .proxy(None)
            .timeout_global(Some(Duration::from_secs(5 * 60)))
            .build()
            .new_agent()
            .get(format!("{}{ruta}", servidor.trim_end_matches('/')))
            .header("authorization", format!("Bearer {sesion}"))
            .call()
            .map_err(|_| Falla::Red)?;
        match r.status().as_u16() {
            200 => {}
            401 => return Err(Falla::Sesion),
            403 | 404 => return Err(Falla::NoExiste),
            _ => return Err(Falla::Red),
        }
        let dice = |n: &str| r.headers().get(n).and_then(|v| v.to_str().ok()).map(str::to_owned);
        let tipo = dice("content-type").unwrap_or_default();
        let tipo = tipo.split(';').next().unwrap_or_default().trim().to_ascii_lowercase();
        // Una página en vez del documento (un portal cautivo, por ejemplo) no se entrega.
        let (tipo, ext) = ["application/pdf", "image/jpeg", "image/png"]
            .iter()
            .find_map(|t| (*t == tipo).then(|| (*t, extension(t).unwrap_or_default())))
            .ok_or(Falla::Pedido)?;
        if dice("content-length").and_then(|n| n.parse::<u64>().ok()).is_some_and(|n| n > MAX_DOCUMENTO) {
            return Err(Falla::Grande);
        }
        let nombre = nombre_limpio(dice("content-disposition").and_then(|c| nombre_de(&c)).as_deref().unwrap_or(""), ext);
        let carpeta = self.hueco()?;
        let destino = carpeta.join(nombre);
        let escribe = || -> Result<(), Falla> {
            // Uno de más: así se nota si es más largo de lo admitido.
            let mut de = r.into_body().into_with_config().limit(MAX_DOCUMENTO + 1).reader();
            let (mut f, mut n, mut b) = (fs::File::create(&destino).map_err(|_| Falla::Disco)?, 0u64, [0u8; 64 * 1024]);
            loop {
                let l = de.read(&mut b).map_err(|_| Falla::Red)?;
                if l == 0 {
                    return Ok(());
                }
                n += l as u64;
                if n > MAX_DOCUMENTO {
                    return Err(Falla::Grande);
                }
                f.write_all(&b[..l]).map_err(|_| Falla::Disco)?;
            }
        };
        if let Err(e) = escribe() {
            let _ = fs::remove_dir_all(&carpeta);
            return Err(e);
        }
        Ok((destino, tipo))
    }

    /// Quita uno que ya no se va a entregar.
    pub fn quita(&self, archivo: &Path) {
        if let Some(c) = archivo.parent().filter(|c| c.parent() == Some(&self.raiz)) {
            let _ = fs::remove_dir_all(c);
        }
    }
}

#[cfg(test)]
mod pruebas {
    use std::{
        net::TcpListener,
        sync::{Arc, Mutex},
        thread,
    };

    use super::*;

    fn carpeta(nombre: &str) -> PathBuf {
        let c = std::env::temp_dir().join(format!("electsun-archivos-{}-{nombre}", std::process::id()));
        let _ = fs::remove_dir_all(&c);
        c
    }

    /// Un servidor que contesta lo mismo a todo y apunta lo que le piden.
    fn servidor(respuesta: Vec<u8>) -> (String, Arc<Mutex<Vec<String>>>) {
        let escucha = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", escucha.local_addr().unwrap());
        let pedidas = Arc::new(Mutex::new(Vec::new()));
        let apunta = pedidas.clone();
        thread::spawn(move || {
            for c in escucha.incoming() {
                let mut c = c.unwrap();
                let mut b = [0; 4096];
                let n = c.read(&mut b).unwrap();
                apunta.lock().unwrap().push(String::from_utf8_lossy(&b[..n]).into_owned());
                let _ = c.write_all(&respuesta);
            }
        });
        (url, pedidas)
    }

    fn responde(estado: &str, cabeceras: &str, cuerpo: &[u8]) -> Vec<u8> {
        let mut r = format!("HTTP/1.1 {estado}\r\n{cabeceras}content-length: {}\r\nconnection: close\r\n\r\n", cuerpo.len()).into_bytes();
        r.extend_from_slice(cuerpo);
        r
    }

    #[test]
    fn solo_documentos_y_fotos_de_la_api() {
        for bien in ["/api/documentos/d-1", "/api/documentos/9b1f0c3a-1111?ver=1", "/api/fotos/f_1?ver-como=cliente%3As1"] {
            assert!(ruta_vale(bien), "{bien}");
        }
        for mal in [
            "https://otro.example/api/documentos/1", "//otro.example/api/fotos/1", "@otro.example/api/fotos/1", "/api/documentos/", "/api/documentos",
            "/api/documentos/../sesion", "/api/documentos/1/../../yo", "/api/documentos/%2e%2e", "/api/yo", "/api/problemas/1/foto",
            "/movil/x.apk", "/api/fotos/1#x", "/api/fotos/1 HTTP/1.1", "/api/fotos/1?a=b\r\nHost: otro", "api/fotos/1", "file:///data/x",
        ] {
            assert!(!ruta_vale(mal), "{mal}");
        }
    }

    #[test]
    fn el_nombre_queda_suelto_y_con_la_extension_de_su_tipo() {
        assert_eq!(nombre_limpio("Plano de la azotea", "pdf"), "Plano de la azotea.pdf");
        assert_eq!(nombre_limpio("Plano.PDF", "pdf"), "Plano.pdf");
        assert_eq!(nombre_limpio("../../shared_prefs/x", "csv"), "shared_prefs x.csv");
        assert_eq!(nombre_limpio("virus.apk", "pdf"), "virus.apk.pdf");
        assert_eq!(nombre_limpio("factura\u{202e}fdp.exe", "png"), "factura fdp.exe.png");
        assert_eq!(nombre_limpio("  ...  ", "csv"), "documento.csv");
        assert_eq!(nombre_limpio("a\0b\nc", "jpg"), "a b c.jpg");
        let largo = nombre_limpio(&"ñ".repeat(300), "pdf");
        assert!(largo.len() <= 124 && largo.ends_with("ñ.pdf"), "{largo}");
        assert_eq!(nombre_de("inline; filename=\"documento.pdf\"; filename*=UTF-8''Plano%20el%C3%A9ctrico.pdf").as_deref(), Some("Plano eléctrico.pdf"));
        assert_eq!(nombre_de("attachment"), None);
    }

    #[test]
    fn baja_con_la_sesion_y_el_nombre_del_servidor() {
        let (url, pedidas) = servidor(responde("200 OK", "content-type: application/pdf\r\ncontent-disposition: attachment; filename*=UTF-8''Plano%20%2F%20x.pdf\r\n", b"%PDF-1.4"));
        let c = Cajon::en(carpeta("baja"));
        let (archivo, tipo) = c.baja(&url, "/api/documentos/d1?ver=1", "t-ana", false).unwrap();
        assert_eq!(tipo, "application/pdf");
        assert_eq!(archivo.file_name().unwrap(), "Plano x.pdf");
        assert_eq!(archivo.parent().unwrap().parent().unwrap(), c.raiz);
        assert_eq!(fs::read(&archivo).unwrap(), b"%PDF-1.4");
        let p = pedidas.lock().unwrap()[0].to_lowercase();
        assert!(p.starts_with("get /api/documentos/d1?ver=1 "), "{p}");
        assert!(p.contains("authorization: bearer t-ana"), "{p}");
        c.vacia();
        assert!(!archivo.exists());
    }

    #[test]
    fn no_sigue_desvios_ni_entrega_lo_que_no_es() {
        let (otro, alli) = servidor(responde("200 OK", "content-type: application/pdf\r\n", b"%PDF"));
        for (estado, cabeceras, falla) in [
            ("308 Permanent Redirect", format!("location: {otro}/api/documentos/d1\r\n"), Falla::Red),
            ("302 Found", format!("location: {otro}/x\r\n"), Falla::Red),
            ("401 Unauthorized", String::new(), Falla::Sesion),
            ("404 Not Found", String::new(), Falla::NoExiste),
            ("403 Forbidden", String::new(), Falla::NoExiste),
            ("500 Error", String::new(), Falla::Red),
            ("200 OK", "content-type: text/html\r\n".into(), Falla::Pedido),
            ("200 OK", "content-type: application/vnd.android.package-archive\r\n".into(), Falla::Pedido),
        ] {
            let (url, _) = servidor(responde(estado, &cabeceras, b"x"));
            let c = Cajon::en(carpeta("no"));
            assert_eq!(c.baja(&url, "/api/documentos/d1", "t", false).unwrap_err(), falla, "{estado} {cabeceras}");
        }
        assert!(alli.lock().unwrap().is_empty(), "la sesión salió a otro servidor");
        // En claro, solo en depuración.
        assert_eq!(Cajon::en(carpeta("claro")).baja(&otro, "/api/documentos/d1", "t", true).unwrap_err(), Falla::Red);
        assert!(alli.lock().unwrap().is_empty());
    }

    #[test]
    fn lo_demasiado_grande_no_se_queda() {
        // Lo dice la cabecera.
        let (url, _) = servidor(format!("HTTP/1.1 200 OK\r\ncontent-type: application/pdf\r\ncontent-length: {}\r\nconnection: close\r\n\r\nx", MAX_DOCUMENTO + 1).into_bytes());
        let c = Cajon::en(carpeta("grande"));
        assert_eq!(c.baja(&url, "/api/documentos/d1", "t", false).unwrap_err(), Falla::Grande);
        // No lo dice: se corta al pasar.
        let mut r = b"HTTP/1.1 200 OK\r\ncontent-type: application/pdf\r\nconnection: close\r\n\r\n".to_vec();
        r.resize(r.len() + MAX_DOCUMENTO as usize + 2, 0);
        let (url, _) = servidor(r);
        let e = c.baja(&url, "/api/documentos/d1", "t", false).unwrap_err();
        assert!(matches!(e, Falla::Grande | Falla::Red), "{e:?}");
        assert_eq!(fs::read_dir(&c.raiz).map_or(0, |d| d.count()), 0, "quedó algo en el teléfono");
        c.vacia();
    }

    #[test]
    fn lo_de_las_pantallas_solo_de_tipos_que_no_se_ejecutan_y_se_borra_solo() {
        let c = Cajon::en(carpeta("guarda"));
        assert_eq!(c.guarda("x.apk", "application/vnd.android.package-archive", b"x").unwrap_err(), Falla::Pedido);
        assert_eq!(c.guarda("x.html", "text/html", b"x").unwrap_err(), Falla::Pedido);
        assert_eq!(c.guarda("x.csv", "text/csv", &vec![0; MAX_COMPARTIR + 1]).unwrap_err(), Falla::Grande);
        let a = c.guarda("sistemas.csv", "text/csv", b"a,b").unwrap();
        let b = c.guarda("sistemas.csv", "text/csv", b"c,d").unwrap();
        assert_ne!(a, b);
        assert_eq!(a.file_name().unwrap(), "sistemas.csv");
        c.purga(DURA);
        assert!(a.exists() && b.exists());
        c.quita(&a);
        assert!(!a.exists() && b.exists());
        // Algo de fuera del cajón no se toca.
        let fuera = carpeta("fuera");
        fs::create_dir_all(&fuera).unwrap();
        fs::write(fuera.join("x"), "x").unwrap();
        c.quita(&fuera.join("x"));
        assert!(fuera.join("x").exists());
        c.purga(Duration::ZERO);
        assert!(!b.exists());
        c.vacia();
        let _ = fs::remove_dir_all(fuera);
    }
}
