use std::{
    collections::BTreeMap,
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    thread,
};

use serde_json::{Value, json};

use super::*;

/// Un servidor de mentira que contesta lo que diga cada prueba y apunta lo que le piden.
#[derive(Default)]
struct Mentira {
    /// Por «GET /api/yo»: código y cuerpo.
    contesta: Mutex<BTreeMap<&'static str, (u16, String)>>,
    pedido: Mutex<Vec<(String, String, String)>>,
}

impl Mentira {
    fn arranca() -> (Arc<Self>, String) {
        let m = Arc::new(Self::default());
        let oye = TcpListener::bind("127.0.0.1:0").unwrap();
        let direccion = format!("http://{}", oye.local_addr().unwrap());
        let suyo = m.clone();
        thread::spawn(move || {
            for c in oye.incoming() {
                let mut c = c.unwrap();
                let mut lee = BufReader::new(c.try_clone().unwrap());
                let mut primera = String::new();
                lee.read_line(&mut primera).unwrap();
                let que = primera.split(' ').take(2).collect::<Vec<_>>().join(" ");
                let (mut pase, mut largo) = (String::new(), 0);
                loop {
                    let mut l = String::new();
                    lee.read_line(&mut l).unwrap();
                    if l.trim().is_empty() {
                        break;
                    }
                    let (n, v) = l.split_once(':').unwrap();
                    match n.to_ascii_lowercase().as_str() {
                        "authorization" => pase = v.trim().to_owned(),
                        "content-length" => largo = v.trim().parse().unwrap(),
                        _ => {}
                    }
                }
                let mut cuerpo = vec![0; largo];
                lee.read_exact(&mut cuerpo).unwrap();
                suyo.pedido.lock().unwrap().push((que.clone(), pase, String::from_utf8(cuerpo).unwrap()));
                let (codigo, dice) = suyo.contesta.lock().unwrap().get(que.as_str()).cloned().unwrap_or((404, "{}".into()));
                let _ = write!(c, "HTTP/1.1 {codigo} x\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{dice}", dice.len());
            }
        });
        (m, direccion)
    }

    fn dice(&self, que: &'static str, codigo: u16, cuerpo: Value) {
        self.contesta.lock().unwrap().insert(que, (codigo, cuerpo.to_string()));
    }

    fn soy(&self, id: &str, rol: &str) {
        self.dice("GET /api/yo", 200, json!({ "id": id, "rol": rol, "nombre": "Prueba" }));
    }

    fn hay(&self, avisos: Vec<Value>) {
        self.dice("GET /api/yo/avisos/nuevos", 200, json!({ "avisos": avisos }));
    }

    fn pidio(&self) -> Vec<(String, String, String)> {
        std::mem::take(&mut *self.pedido.lock().unwrap())
    }
}

fn aviso(numero: i64, titulo: &str) -> Value {
    json!({
        "numero": numero, "que": "apagon", "tema": "apagones", "canal": "grave", "gravedad": "critica", "titulo": titulo, "texto": "Casa de prueba",
        "hora": "2026-12-29T14:00:00.000Z", "destino": { "pantalla": "alerta", "sistemaId": "s-1", "id": "a-1" },
    })
}

struct Caso {
    m: Arc<Mentira>,
    direccion: String,
    carpeta: PathBuf,
}

impl Caso {
    fn nuevo() -> Self {
        static VAN: AtomicUsize = AtomicUsize::new(0);
        let carpeta = std::env::temp_dir().join(format!("electsun-avisos-{}-{}", std::process::id(), VAN.fetch_add(1, Ordering::Relaxed)));
        let _ = fs::remove_dir_all(&carpeta);
        fs::create_dir_all(&carpeta).unwrap();
        let (m, direccion) = Mentira::arranca();
        m.soy("u-1", "cliente");
        m.dice("POST /api/yo/avisos/vistos", 200, json!({ "marcados": 1 }));
        Self { m, direccion, carpeta }
    }

    fn orden(&self, nombre: &str, mas: Value) -> Value {
        let s = Servidor { direccion: &self.direccion, solo_https: false };
        let mut datos = json!({ "carpeta": self.carpeta, "sesion": "pase-de-prueba" });
        for (k, v) in mas.as_object().unwrap() {
            datos[k] = v.clone();
        }
        serde_json::from_str(&orden(s, nombre, &datos.to_string())).unwrap()
    }

    /// Lo que hace Kotlin: pedir y, si fue bien, aplicar.
    fn mira(&self, se_ve: bool) -> Value {
        let respuesta = self.orden("pide", json!({}));
        assert_eq!(respuesta["fallo"], Value::Null, "{respuesta}");
        self.orden("aplica", json!({ "respuesta": respuesta, "se_ve": se_ve }))
    }
}

impl Drop for Caso {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.carpeta);
    }
}

fn suenan(plan: &Value) -> Vec<i64> {
    plan["pon"].as_array().unwrap().iter().filter(|p| p["nuevo"] == true).map(|p| p["numero"].as_i64().unwrap()).collect()
}

#[test]
fn pone_los_nuevos_y_quita_los_que_ya_no_vienen() {
    let c = Caso::nuevo();
    c.m.hay(vec![aviso(7, "Sin red eléctrica"), aviso(9, "Falla")]);
    let p = c.mira(true);
    assert_eq!(suenan(&p), [7, 9]);
    assert_eq!(p["pon"][0]["canal"], "grave");
    assert_eq!(p["pon"][0]["enlace"], format!("{}/alerta/s-1/a-1", c.direccion));
    let pidio = c.m.pidio();
    assert_eq!(pidio.iter().map(|x| x.0.as_str()).collect::<Vec<_>>(), ["GET /api/yo", "GET /api/yo/avisos/nuevos"]);
    assert!(pidio.iter().all(|x| x.1 == "Bearer pase-de-prueba"));

    // Igual que antes: sigue puesto y no vuelve a sonar. Ya no se pregunta quién es.
    let p = c.mira(true);
    assert_eq!((suenan(&p), p["pon"].as_array().unwrap().len()), (vec![], 2));
    assert_eq!(c.m.pidio().len(), 1);

    // Uno dice otra cosa y el otro ya no está.
    c.m.hay(vec![aviso(7, "Volvió la luz")]);
    let p = c.mira(true);
    assert_eq!(suenan(&p), [7]);
    assert_eq!(p["quita"], json!([9]));
}

#[test]
fn lo_descartado_no_vuelve_y_se_le_dice_al_servidor() {
    let c = Caso::nuevo();
    c.m.hay(vec![aviso(7, "Sin red eléctrica"), aviso(9, "Falla")]);
    c.mira(true);
    assert_eq!(c.orden("visto", json!({ "numeros": [7] }))["quedan"], 1);
    c.m.pidio();

    // Sin señal para decirlo, el que sigue viniendo no se vuelve a poner.
    c.m.dice("POST /api/yo/avisos/vistos", 503, json!({}));
    assert_eq!(c.orden("pide", json!({}))["fallo"], "red");

    c.m.dice("POST /api/yo/avisos/vistos", 200, json!({ "marcados": 1 }));
    c.m.pidio();
    let p = c.mira(true);
    assert_eq!(p["pon"].as_array().unwrap().len(), 1);
    assert_eq!(p["quita"], json!([]));
    let pidio = c.m.pidio();
    assert_eq!((pidio[0].0.as_str(), pidio[0].2.as_str()), ("POST /api/yo/avisos/vistos", r#"{"numeros":[7]}"#));
    // Dicho una vez, no se repite.
    c.mira(true);
    assert_eq!(c.m.pidio().len(), 1);
}

#[test]
fn el_que_cambia_despues_de_descartarlo_vuelve_a_sonar() {
    let c = Caso::nuevo();
    c.m.hay(vec![aviso(7, "Sin red eléctrica")]);
    c.mira(true);
    c.orden("visto", json!({ "numeros": null }));
    let respuesta = json!({ "avisos": [aviso(7, "Sin red eléctrica")] });
    assert_eq!(c.orden("aplica", json!({ "respuesta": respuesta, "se_ve": true }))["pon"], json!([]));
    let respuesta = json!({ "avisos": [aviso(7, "Cambió tu visita")] });
    assert_eq!(suenan(&c.orden("aplica", json!({ "respuesta": respuesta, "se_ve": true }))), [7]);
}

#[test]
fn si_solo_cambia_el_canal_no_vuelve_a_sonar() {
    let c = Caso::nuevo();
    let en = |canal: &str| {
        let mut a = aviso(7, "Sin red eléctrica");
        a["canal"] = json!(canal);
        a
    };
    let suena = |canal: &str| suenan(&c.orden("aplica", json!({ "respuesta": { "avisos": [en(canal)] }, "se_ve": true })));
    assert_eq!(suena("mio"), [7]);
    // Empieza la pausa y acaba.
    assert!(suena("silencio").is_empty());
    assert!(suena("mio").is_empty());
    // Descartado mientras tanto, tampoco vuelve.
    c.orden("visto", json!({ "numeros": [7] }));
    assert!(suena("silencio").is_empty());
}

#[test]
fn sin_permiso_no_se_da_por_puesto() {
    let c = Caso::nuevo();
    c.m.hay(vec![aviso(7, "Sin red eléctrica")]);
    c.mira(false);
    assert_eq!(suenan(&c.mira(true)), [7]);
}

#[test]
fn un_fallo_no_quita_nada() {
    let c = Caso::nuevo();
    c.m.hay(vec![aviso(7, "Sin red eléctrica")]);
    c.mira(true);
    for (codigo, cuerpo, fallo) in [(401, json!({}), "sesion"), (502, json!({}), "red"), (404, json!({}), "otro"), (200, json!({ "portal": "de la red" }), "otro"), (302, json!({}), "otro")] {
        c.m.dice("GET /api/yo/avisos/nuevos", codigo, cuerpo);
        let r = c.orden("pide", json!({}));
        assert_eq!(r["fallo"], fallo, "{codigo}");
        assert_eq!(c.orden("aplica", json!({ "respuesta": r, "se_ve": true })), json!({ "pon": [], "quita": [] }));
    }
    let sin_red = Servidor { direccion: "http://127.0.0.1:1", solo_https: false };
    let r: Value = serde_json::from_str(&orden(sin_red, "pide", &json!({ "carpeta": c.carpeta, "sesion": "x" }).to_string())).unwrap();
    assert_eq!(r["fallo"], "red");
    // Fuera de la depuración la sesión no sale en claro.
    let estricto = Servidor { direccion: &c.direccion, solo_https: true };
    c.m.pidio();
    orden(estricto, "pide", &json!({ "carpeta": c.carpeta, "sesion": "x" }).to_string());
    assert!(c.m.pidio().is_empty());
}

#[test]
fn otra_persona_no_hereda_nada() {
    let c = Caso::nuevo();
    c.m.hay(vec![aviso(7, "Sin red eléctrica")]);
    c.mira(true);
    c.orden("visto", json!({ "numeros": [7] }));
    c.m.soy("u-2", "tecnico");
    c.m.hay(vec![aviso(11, "Visita asignada")]);
    c.m.pidio();
    let p = c.orden("aplica", json!({ "sesion": "otro-pase", "respuesta": c.orden("pide", json!({ "sesion": "otro-pase" })), "se_ve": true }));
    assert_eq!(suenan(&p), [11]);
    // Lo que quedaba por decir era del anterior: no se manda con la sesión del nuevo.
    assert!(!c.m.pidio().iter().any(|x| x.0.starts_with("POST")));
}

#[test]
fn olvidar_lo_deja_como_al_principio() {
    let c = Caso::nuevo();
    c.m.hay(vec![aviso(7, "Sin red eléctrica")]);
    c.mira(true);
    c.orden("olvida", json!({}));
    assert_eq!(suenan(&c.mira(true)), [7]);
}

#[test]
fn lo_que_no_se_conoce_no_rompe_la_lista() {
    let c = Caso::nuevo();
    let mut raro = aviso(3, "De un servidor más nuevo");
    raro["canal"] = json!("fallas");
    raro["destino"] = json!({ "pantalla": "otra_cosa", "sistemaId": null, "id": null });
    c.m.hay(vec![json!({ "numero": "tres" }), raro, aviso(3, "Repetido")]);
    let p = c.mira(true);
    assert_eq!(p["pon"].as_array().unwrap().len(), 1);
    assert_eq!((p["pon"][0]["canal"].as_str(), p["pon"][0]["enlace"].as_str()), (Some("aviso"), Some(format!("{}/", c.direccion).as_str())));
}

#[test]
fn apuntar_el_telefono() {
    let c = Caso::nuevo();
    c.m.dice("POST /api/yo/aparatos", 204, json!({}));
    assert_eq!(c.orden("apunta", json!({ "ficha": "ficha-de-mentira-0001" }))["fallo"], Value::Null);
    assert_eq!(c.orden("apunta", json!({ "ficha": null }))["fallo"], Value::Null);
    let cuerpos: Vec<Value> = c.m.pidio().iter().map(|x| serde_json::from_str(&x.2).unwrap()).collect();
    assert_eq!(cuerpos, [json!({ "ficha": "ficha-de-mentira-0001", "plataforma": "android" }), json!({ "ficha": null, "plataforma": "android" })]);
}

#[test]
fn cada_quien_llega_a_su_pantalla() {
    let d = |pantalla: &str, sistema: Option<&str>, id: Option<&str>| Destino { pantalla: pantalla.into(), sistema: sistema.map(Into::into), id: id.map(Into::into) };
    for (destino, rol, ruta) in [
        (d("alerta", Some("s"), Some("a")), "tecnico", "/alerta/s/a"),
        (d("alerta", Some("s"), None), "cliente", "/sistemas/s"),
        (d("sistema", Some("s"), None), "cliente", "/sistemas/s"),
        (d("sistema", None, None), "cliente", "/"),
        (d("alertas", None, None), "administrador", "/alertas"),
        (d("alertas", None, None), "cliente", "/"),
        (d("agenda", None, None), "tecnico", "/agenda"),
        (d("agenda", None, None), "cliente", "/visitas"),
        (d("visita", Some("s"), Some("v")), "tecnico", "/visita/v"),
        (d("visita", Some("s"), Some("v")), "cliente", "/visitas/v"),
        (d("cotizacion", Some("s"), Some("c")), "cliente", "/cotizaciones/c"),
        (d("solicitud", Some("s"), Some("p")), "administrador", "/solicitudes/p"),
        // Un identificador que no es un trozo de dirección no se pega.
        (d("visita", None, Some("../api")), "tecnico", "/agenda"),
        (d("alerta", Some("a/b"), Some("x?y")), "cliente", "/"),
    ] {
        let dado = pantalla(Some(&destino), rol);
        assert_eq!(dado, ruta, "{} {rol}", destino.pantalla);
        // Todas las que salen de aquí las admite la puerta de los enlaces.
        assert_eq!(crate::enlace::ruta(&format!("https://app.electsun.test{dado}"), "https://app.electsun.test").as_deref(), Some(ruta));
    }
}
