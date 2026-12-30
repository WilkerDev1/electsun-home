use std::{
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    thread,
    time::Duration,
};

use flate2::read::GzDecoder;
use serde_json::{Value, json};

use super::*;

const ID: &str = "0b8f6c1e-5a2d-4e7b-9c31-7f4a2d9e1b05";

/// Un servidor de mentira: contesta siempre lo que diga la prueba y apunta lo que le piden.
struct Mentira {
    contesta: Mutex<(u16, String)>,
    pedido: Mutex<Vec<(String, String)>>,
    tarda: Mutex<Duration>,
    direccion: String,
}

impl Mentira {
    fn arranca() -> Arc<Self> {
        let oye = TcpListener::bind("127.0.0.1:0").unwrap();
        let m = Arc::new(Self {
            contesta: Mutex::new((200, "{}".into())),
            pedido: Default::default(),
            tarda: Default::default(),
            direccion: format!("http://{}", oye.local_addr().unwrap()),
        });
        let suyo = m.clone();
        thread::spawn(move || {
            for c in oye.incoming() {
                let (mut c, suyo) = (c.unwrap(), suyo.clone());
                thread::spawn(move || {
                    let mut lee = BufReader::new(c.try_clone().unwrap());
                    let mut primera = String::new();
                    lee.read_line(&mut primera).unwrap();
                    let mut que = primera.split(' ').take(2).collect::<Vec<_>>().join(" ");
                    let (mut pase, mut marcada) = (String::new(), false);
                    loop {
                        let mut l = String::new();
                        lee.read_line(&mut l).unwrap();
                        if l.trim().is_empty() {
                            break;
                        }
                        marcada |= l.trim().eq_ignore_ascii_case("para-reloj: 1");
                        if let Some((n, v)) = l.split_once(':')
                            && n.eq_ignore_ascii_case("authorization")
                        {
                            pase = v.trim().to_owned();
                        }
                    }
                    // Sin decir para quién es, el servidor daría por entregado lo que el reloj no enseña.
                    if !marcada {
                        que.push_str(" sin marca");
                    }
                    suyo.pedido.lock().unwrap().push((que, pase));
                    thread::sleep(*suyo.tarda.lock().unwrap());
                    let (codigo, dice) = suyo.contesta.lock().unwrap().clone();
                    let _ = write!(c, "HTTP/1.1 {codigo} x\r\nlocation: /otro\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{dice}", dice.len());
                });
            }
        });
        m
    }

    fn dice(&self, codigo: u16, cuerpo: impl ToString) {
        *self.contesta.lock().unwrap() = (codigo, cuerpo.to_string());
    }

    fn pidio(&self) -> Vec<(String, String)> {
        std::mem::take(&mut *self.pedido.lock().unwrap())
    }

    fn servidor(&self) -> Servidor<'_> {
        Servidor { direccion: &self.direccion, solo_https: false }
    }

    fn pide(&self, sesion: Option<&str>, ruta: &str) -> Value {
        abre(&contesta(self.servidor(), sesion, json!({ "v": 1, "ruta": ruta }).to_string().as_bytes()))
    }
}

fn abre(sobre: &[u8]) -> Value {
    let mut t = String::new();
    GzDecoder::new(sobre).read_to_string(&mut t).unwrap();
    serde_json::from_str(&t).unwrap()
}

fn carpeta() -> PathBuf {
    static VAN: AtomicUsize = AtomicUsize::new(0);
    let c = std::env::temp_dir().join(format!("electsun-reloj-{}-{}", std::process::id(), VAN.fetch_add(1, Ordering::Relaxed)));
    let _ = fs::remove_dir_all(&c);
    fs::create_dir_all(&c).unwrap();
    c
}

#[test]
fn solo_las_rutas_de_la_lista() {
    for r in RUTAS {
        let r = r.replace(":id", ID);
        assert!(ruta_vale(&r), "{r}");
    }
    assert!(ruta_vale(&format!("/sistemas/{ID}/historia?periodo=dia&fecha=2026-12-29")));
    assert!(ruta_vale(&format!("/sistemas/{}/ahora", ID.to_uppercase())));
    for r in [
        "",
        "/",
        "yo",
        "/api/yo",
        "/yo/",
        "/yo/relojes",
        "//yo",
        "/YO",
        "/yo#x",
        "/yo?a=b?c",
        "/yo?a=%2e",
        "/yo?a=../x",
        "/yo?a=b c",
        "/yo?a=b\r\nx",
        "/sistemas/",
        "/sistemas/123",
        "/sistemas/..",
        "/flota/rendimiento",
        "/documentos/x",
        "/sistemas/0b8f6c1e-5a2d-4e7b-9c31-7f4a2d9e1b0g",
        "/sistemas/0b8f6c1e05a2d-4e7b-9c31-7f4a2d9e1b05",
    ] {
        assert!(!ruta_vale(r), "{r:?}");
    }
    for r in [
        format!("/sistemas/{ID}/vivo"),
        format!("/sistemas/{ID}/series"),
        format!("/sistemas/{ID}//ahora"),
        format!("/sistemas/{ID}/ahora/"),
        format!("/sistemas/{ID}/../yo"),
        format!("/sistemas/{ID}/%61hora"),
        format!("/sistemas/{ID}/ahora;x"),
        format!("/sistemas/{ID}\\ahora"),
        format!("/yo?a={}", "1".repeat(300)),
    ] {
        assert!(!ruta_vale(&r), "{r}");
    }
}

#[test]
fn lo_que_no_se_permite_ni_sale_del_telefono() {
    let m = Mentira::arranca();
    for pedido in [
        r#"{"v":1,"ruta":"/yo/relojes"}"#,
        r#"{"v":2,"ruta":"/yo"}"#,
        r#"{"ruta":"/yo"}"#,
        "no es json",
        "",
    ] {
        assert_eq!(abre(&contesta(m.servidor(), Some("pase"), pedido.as_bytes())), json!({ "v": 1, "estado": 403, "cuerpo": null }), "{pedido}");
    }
    let largo = format!(r#"{{"v":1,"ruta":"/yo","x":"{}"}}"#, "a".repeat(2000));
    assert_eq!(abre(&contesta(m.servidor(), Some("pase"), largo.as_bytes()))["estado"], 403);
    assert!(m.pidio().is_empty());
}

#[test]
fn el_cuerpo_va_tal_cual_y_la_sesion_solo_al_servidor() {
    let m = Mentira::arranca();
    m.dice(200, r#"{"z":1,"a":null,"n":1.50}"#);
    let s = contesta(m.servidor(), Some("pase-uno"), format!(r#"{{"v":1,"ruta":"/sistemas/{ID}/historia?periodo=dia"}}"#).as_bytes());
    let mut t = String::new();
    GzDecoder::new(s.as_slice()).read_to_string(&mut t).unwrap();
    assert_eq!(t, r#"{"v":1,"estado":200,"cuerpo":{"z":1,"a":null,"n":1.50}}"#);
    assert_eq!(m.pidio(), vec![(format!("GET /api/sistemas/{ID}/historia?periodo=dia"), "Bearer pase-uno".into())]);
}

#[test]
fn los_estados_pasan_y_sin_servidor_es_cero() {
    let m = Mentira::arranca();
    assert_eq!(m.pide(None, "/yo"), json!({ "v": 1, "estado": 401, "cuerpo": null }));
    assert_eq!(m.pide(Some(""), "/yo")["estado"], 0);
    assert!(m.pidio().is_empty());
    for (codigo, ruta) in [(401, "/yo"), (404, "/sistemas"), (500, "/flota")] {
        m.dice(codigo, json!({ "codigo": "algo" }));
        assert_eq!(m.pide(Some("pase-estados"), ruta), json!({ "v": 1, "estado": codigo, "cuerpo": { "codigo": "algo" } }));
    }
    m.dice(502, "<html>mal</html>");
    assert_eq!(m.pide(Some("pase-estados"), "/yo"), json!({ "v": 1, "estado": 502, "cuerpo": null }));
    m.dice(200, "<html>portal</html>");
    assert_eq!(m.pide(Some("pase-estados"), "/yo"), json!({ "v": 1, "estado": 0, "cuerpo": null }));
    let nadie = Servidor { direccion: "http://127.0.0.1:1", solo_https: false };
    assert_eq!(abre(&contesta(nadie, Some("pase-estados"), br#"{"v":1,"ruta":"/yo"}"#))["estado"], 0);
    // Fuera de la depuración, nada en claro.
    let claro = Servidor { direccion: &m.direccion, solo_https: true };
    m.pidio();
    assert_eq!(abre(&contesta(claro, Some("pase-claro"), br#"{"v":1,"ruta":"/yo"}"#))["estado"], 0);
    assert!(m.pidio().is_empty());
}

#[test]
fn no_sigue_desvios() {
    let m = Mentira::arranca();
    m.dice(302, "");
    assert_eq!(m.pide(Some("pase-desvio"), "/yo"), json!({ "v": 1, "estado": 302, "cuerpo": null }));
    assert_eq!(m.pidio().len(), 1);
}

#[test]
fn lo_que_no_cabe_es_413() {
    let m = Mentira::arranca();
    // Cifras al azar: comprimen poco.
    let mut x = 1u64;
    let ruido: String = (0..300_000)
        .map(|_| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            char::from(b'0' + (x % 10) as u8)
        })
        .collect();
    m.dice(200, json!({ "x": ruido }));
    assert_eq!(m.pide(Some("pase-grande"), "/flota"), json!({ "v": 1, "estado": 413, "cuerpo": null }));
    // Mucho pero muy repetido: comprimido cabe.
    m.dice(200, json!({ "x": "a".repeat(300_000) }));
    assert_eq!(m.pide(Some("pase-grande"), "/sistemas")["estado"], 200);
    m.dice(200, json!({ "x": "a".repeat(MAX_CUERPO as usize) }));
    assert_eq!(m.pide(Some("pase-grande"), "/yo")["estado"], 413);
}

#[test]
fn lo_bueno_se_repite_unos_segundos_y_solo_a_la_misma_sesion() {
    let m = Mentira::arranca();
    m.dice(200, json!({ "n": 1 }));
    assert_eq!(m.pide(Some("pase-memoria"), "/yo")["cuerpo"]["n"], 1);
    m.dice(200, json!({ "n": 2 }));
    assert_eq!(m.pide(Some("pase-memoria"), "/yo")["cuerpo"]["n"], 1);
    assert_eq!(m.pidio().len(), 1);
    assert_eq!(m.pide(Some("pase-de-otro"), "/yo")["cuerpo"]["n"], 2);
    // Lo que fue mal se vuelve a pedir.
    m.dice(500, "{}");
    m.pide(Some("pase-memoria"), "/flota");
    m.pide(Some("pase-memoria"), "/flota");
    assert_eq!(m.pidio().len(), 3);
}

#[test]
fn la_misma_peticion_a_la_vez_va_una_sola_vez() {
    let m = Mentira::arranca();
    m.dice(503, "{}");
    *m.tarda.lock().unwrap() = Duration::from_millis(400);
    let hilos: Vec<_> = (0..6)
        .map(|_| {
            let m = m.clone();
            thread::spawn(move || m.pide(Some("pase-a-la-vez"), "/sistemas")["estado"].clone())
        })
        .collect();
    for h in hilos {
        assert_eq!(h.join().unwrap(), 503);
    }
    assert_eq!(m.pidio().len(), 1);
}

fn dicho(m: &Mentira, carpeta: &Path, t: Option<&str>) -> Option<Value> {
    sesion(m.servidor(), carpeta, t).map(|d| {
        let mut v: Value = serde_json::from_str(&d).unwrap();
        assert!(v["cuando"].as_u64().is_some_and(|c| c > 1_700_000_000_000), "{d}");
        v.as_object_mut().unwrap().remove("cuando");
        v
    })
}

#[test]
fn dice_quien_esta_dentro() {
    let (m, c) = (Mentira::arranca(), carpeta());
    let ana = json!({ "v": 1, "dentro": true, "usuario": { "id": "u-1", "nombre": "Prueba", "rol": "cliente" } });
    let nadie = json!({ "v": 1, "dentro": false, "usuario": null });
    let alguien = json!({ "v": 1, "dentro": true, "usuario": null });
    m.dice(200, json!({ "id": "u-1", "nombre": "Prueba", "rol": "cliente", "correo": "a@demo.electsun.test" }));

    assert_eq!(dicho(&m, &c, Some("pase-a")), Some(ana.clone()));
    assert_eq!(m.pidio(), vec![("GET /api/yo".into(), "Bearer pase-a".into())]);
    // Ni la sesión ni el nombre quedan escritos.
    let escrito = fs::read_to_string(c.join("reloj-sesion")).unwrap();
    assert!(!escrito.contains("pase-a") && !escrito.contains("Prueba"), "{escrito}");

    // Sin servidor y con la misma sesión, lo dicho sigue valiendo. Con otra, hay alguien y no se sabe quién.
    m.dice(500, "{}");
    assert_eq!(dicho(&m, &c, Some("pase-a")), None);
    assert_eq!(dicho(&m, &c, Some("pase-b")), Some(alguien.clone()));
    assert_eq!(dicho(&m, &c, Some("pase-a")), Some(alguien));

    m.dice(200, json!({ "id": "u-1", "nombre": "Prueba", "rol": "cliente" }));
    assert_eq!(dicho(&m, &c, Some("pase-a")), Some(ana));
    m.dice(401, "{}");
    assert_eq!(dicho(&m, &c, Some("pase-a")), Some(nadie.clone()));
    m.pidio();
    assert_eq!(dicho(&m, &c, None), Some(nadie));
    assert!(m.pidio().is_empty() && !c.join("reloj-sesion").exists());
    let _ = fs::remove_dir_all(c);
}

#[test]
fn el_reloj_entra_con_la_sesion_del_telefono() {
    let m = Mentira::arranca();
    m.dice(200, json!({ "id": ID, "nombre": "Reloj de prueba", "desde": "2026-12-29T12:00:00.000Z", "visto": null }));
    let pide = |sesion, pedido: &str| abre(&vincula(m.servidor(), sesion, pedido.as_bytes(), None));
    assert_eq!(pide(Some("pase-vincula"), r#"{"v":1,"codigo":"482137"}"#)["estado"], 200);
    assert_eq!(m.pidio(), vec![("POST /api/yo/relojes".into(), "Bearer pase-vincula".into())]);
    m.dice(410, json!({ "codigo": "codigo_vencido" }));
    assert_eq!(pide(Some("pase-vincula"), r#"{"v":1,"codigo":"482137"}"#), json!({ "v": 1, "estado": 410, "cuerpo": { "codigo": "codigo_vencido" } }));
    m.pidio();
    // Sin nadie dentro, o con algo que no es un código, no se manda nada.
    assert_eq!(pide(None, r#"{"v":1,"codigo":"482137"}"#)["estado"], 401);
    assert_eq!(pide(Some(""), r#"{"v":1,"codigo":"482137"}"#)["estado"], 0);
    for malo in [r#"{"v":1,"codigo":"48213"}"#, r#"{"v":1,"codigo":"48213a"}"#, r#"{"v":2,"codigo":"482137"}"#, r#"{"v":1,"ruta":"/yo"}"#, ""] {
        assert_eq!(pide(Some("pase-vincula"), malo)["estado"], 403, "{malo}");
    }
    assert!(m.pidio().is_empty());
}

#[test]
fn el_que_quitaron_no_vuelve_solo_y_el_nuevo_ocupa_el_puesto() {
    let (m, codigo) = (Mentira::arranca(), br#"{"v":1,"codigo":"482137"}"#);
    let pide = |misma| abre(&vincula(m.servidor(), Some("pase-otra-vez"), codigo, Some((ID, misma))));
    // Con la misma sesión y fuera de la lista: lo quitaron desde otro sitio.
    m.dice(200, "[]");
    assert_eq!(pide(true), json!({ "v": 1, "estado": 403, "cuerpo": { "codigo": "quitado" } }));
    assert_eq!(m.pidio().into_iter().map(|p| p.0).collect::<Vec<_>>(), ["GET /api/yo/relojes"]);
    // No se sabe: ni entra ni se da por quitado.
    m.dice(502, "");
    assert_eq!(pide(true)["estado"], 0);
    m.pidio();
    // Sigue en la cuenta (la app del reloj se volvió a instalar): entra y el de antes se va.
    m.dice(200, json!([{ "id": ID }]));
    assert_eq!(pide(true)["estado"], 200);
    let borra = format!("DELETE /api/yo/relojes/{ID}");
    assert_eq!(m.pidio().into_iter().map(|p| p.0).collect::<Vec<_>>(), ["GET /api/yo/relojes", "POST /api/yo/relojes", &borra]);
    // La sesión del teléfono es otra: que falte no dice nada.
    m.dice(200, "[]");
    assert_eq!(pide(false)["estado"], 200);
    assert_eq!(m.pidio().into_iter().map(|p| p.0).collect::<Vec<_>>(), ["POST /api/yo/relojes", &borra]);
}
