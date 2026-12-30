//! Los avisos del teléfono (`docs/avisos.md`): pedirlos con la sesión guardada y decidir cuáles se ponen y cuáles se quitan.
//! Aquí no hay nada de Android: `Avisos.kt` los pinta y esto se prueba en cualquier máquina.
//!
//! `pide` va por la red y se llama sin candado. Lo demás solo toca el archivo de estado, y quien llama lo hace de uno en uno.

use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    io::Read,
    path::{Path, PathBuf},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::{almacen::hex, red::agente};

/// Los canales de Android. El primero que no se conozca es `aviso`.
pub const CANALES: [&str; 5] = ["mio", "grave", "aviso", "trabajo", "silencio"];
const OTRO_CANAL: &str = "aviso";
/// El servidor da hasta 100: con esto sobra, y una respuesta rara no llena la memoria.
const MAX_CUERPO: u64 = 1024 * 1024;
/// Los números que admite `POST /yo/avisos/vistos` de una vez.
const MAX_VISTOS: usize = 200;

/// Con qué servidor se compiló.
#[derive(Clone, Copy)]
pub struct Servidor<'a> {
    /// Sin barra al final.
    pub direccion: &'a str,
    pub solo_https: bool,
}

/// Lo que se recuerda entre una vez y otra. Números y resúmenes: ni textos, ni nombres.
#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Estado {
    /// Resumen de la sesión con la que se preguntó quién es.
    sesion: String,
    usuario: String,
    rol: String,
    /// Los que están puestos, con el resumen de lo que decían.
    puestos: BTreeMap<i64, String>,
    /// Tocados o descartados, mientras el servidor los siga dando: no se vuelven a poner.
    vistos: BTreeMap<i64, String>,
    /// De esos, los que aún no se le han dicho.
    por_decir: BTreeSet<i64>,
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
struct Yo {
    id: String,
    rol: String,
}

#[derive(Deserialize)]
struct Destino {
    #[serde(default)]
    pantalla: String,
    #[serde(default, rename = "sistemaId")]
    sistema: Option<String>,
    #[serde(default)]
    id: Option<String>,
}

#[derive(Deserialize)]
struct Llega {
    numero: i64,
    #[serde(default)]
    canal: String,
    titulo: String,
    #[serde(default)]
    texto: String,
    #[serde(default)]
    hora: String,
    #[serde(default)]
    destino: Option<Destino>,
}

/// Lo que contestó el servidor. `fallo`: `sesion`, `red` u `otro`.
#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Respuesta {
    fallo: Option<String>,
    yo: Option<Yo>,
    /// Los vistos que ya se le dijeron.
    dichos: Vec<i64>,
    avisos: Vec<Value>,
}

fn resumen(t: &str) -> String {
    hex(&Sha256::digest(t.as_bytes())[..16])
}

fn ruta_estado(carpeta: &Path) -> PathBuf {
    carpeta.join("avisos.json")
}

fn lee(carpeta: &Path) -> Estado {
    fs::read(ruta_estado(carpeta)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

/// Entero o nada: un corte a mitad no deja un estado a medias.
fn guarda(carpeta: &Path, e: &Estado) {
    let nuevo = carpeta.join("avisos.json.nuevo");
    if serde_json::to_vec(e).ok().is_some_and(|b| fs::write(&nuevo, b).is_ok()) {
        let _ = fs::rename(&nuevo, ruta_estado(carpeta));
    }
}

enum Falla {
    Sesion,
    Red,
    Otro,
}

impl Falla {
    fn codigo(&self) -> &'static str {
        match self {
            Falla::Sesion => "sesion",
            Falla::Red => "red",
            Falla::Otro => "otro",
        }
    }
}

/// Una llamada a la API con la sesión. No sigue desvíos: la sesión no sale a ningún otro sitio.
fn llama(s: Servidor, sesion: &str, ruta: &str, cuerpo: Option<Value>) -> Result<Vec<u8>, Falla> {
    let agente = agente(s.solo_https)
        .max_redirects(0)
        .http_status_as_error(false)
        .proxy(None)
        .timeout_global(Some(Duration::from_secs(30)))
        .build()
        .new_agent();
    let url = format!("{}/api{ruta}", s.direccion);
    let pase = format!("Bearer {sesion}");
    let r = match cuerpo {
        Some(c) => agente.post(&url).header("authorization", &pase).header("content-type", "application/json").send(c.to_string()),
        None => agente.get(&url).header("authorization", &pase).call(),
    }
    .map_err(|_| Falla::Red)?;
    match r.status().as_u16() {
        200..=299 => {}
        401 => return Err(Falla::Sesion),
        408 | 429 | 500..=599 => return Err(Falla::Red),
        _ => return Err(Falla::Otro),
    }
    let mut b = Vec::new();
    r.into_body().into_with_config().limit(MAX_CUERPO).reader().read_to_end(&mut b).map_err(|_| Falla::Red)?;
    Ok(b)
}

fn pide(s: Servidor, carpeta: &Path, sesion: &str) -> Respuesta {
    let mut r = Respuesta::default();
    r.fallo = pregunta(s, &lee(carpeta), sesion, &mut r).err().map(|f| f.codigo().to_owned());
    r
}

fn pregunta(s: Servidor, e: &Estado, sesion: &str, r: &mut Respuesta) -> Result<(), Falla> {
    #[derive(Deserialize)]
    struct Nuevos {
        avisos: Vec<Value>,
    }
    // El rol decide a qué pantalla lleva cada aviso. Se pregunta una vez por sesión.
    if e.sesion != resumen(sesion) {
        r.yo = Some(serde_json::from_slice(&llama(s, sesion, "/yo", None)?).map_err(|_| Falla::Otro)?);
    }
    // Si mientras tanto entró otro, lo que quedaba por decir no es suyo.
    let mismo = r.yo.as_ref().is_none_or(|yo| yo.id == e.usuario);
    let faltan: Vec<i64> = e.por_decir.iter().copied().take(MAX_VISTOS).collect();
    if mismo && !faltan.is_empty() {
        match llama(s, sesion, "/yo/avisos/vistos", Some(json!({ "numeros": faltan }))) {
            // Lo que no admita nunca se olvida: no se insiste.
            Ok(_) | Err(Falla::Otro) => r.dichos = faltan,
            Err(f) => return Err(f),
        }
    }
    // Lo que no tenga esta forma (un portal de la red, por ejemplo) no quita nada.
    r.avisos = serde_json::from_slice::<Nuevos>(&llama(s, sesion, "/yo/avisos/nuevos", None)?).map_err(|_| Falla::Otro)?.avisos;
    Ok(())
}

/// Un trozo de dirección y nada más.
fn trozo(x: &Option<String>) -> Option<&str> {
    x.as_deref().filter(|v| !v.is_empty() && v.len() <= 64 && v.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
}

/// La pantalla de la app a la que lleva cada aviso, según quién lo lee (`apps/web/src/ui/Navegacion.tsx`, `RUTAS`).
fn pantalla(d: Option<&Destino>, rol: &str) -> String {
    let Some(d) = d else { return "/".into() };
    let (sistema, id, cliente) = (trozo(&d.sistema), trozo(&d.id), rol == "cliente");
    let con = |base: &str| id.map_or_else(|| base.to_owned(), |i| format!("{base}/{i}"));
    let ficha = || sistema.map(|s| format!("/sistemas/{s}"));
    match d.pantalla.as_str() {
        "alerta" => match (sistema, id) {
            (Some(s), Some(i)) => format!("/alerta/{s}/{i}"),
            _ => ficha().unwrap_or_else(|| "/".into()),
        },
        "sistema" => ficha().unwrap_or_else(|| "/".into()),
        // El cliente no tiene lista de alertas: las suyas están en su inicio.
        "alertas" if !cliente => "/alertas".into(),
        "agenda" => if cliente { "/visitas" } else { "/agenda" }.into(),
        "visita" if cliente => con("/visitas"),
        "visita" => id.map_or_else(|| "/agenda".into(), |i| format!("/visita/{i}")),
        "cotizacion" => con("/cotizaciones"),
        "solicitud" => con("/solicitudes"),
        _ => "/".into(),
    }
}

/// Lo que hay que hacer con la barra de avisos.
#[derive(Serialize, Default, Debug, PartialEq)]
struct Plan {
    /// Todos los que siguen sin ver. `nuevo`: no estaba, o dice otra cosa; es el que suena.
    pon: Vec<Pon>,
    quita: Vec<i64>,
}

#[derive(Serialize, Debug, PartialEq)]
struct Pon {
    numero: i64,
    canal: &'static str,
    titulo: String,
    texto: String,
    /// Cuándo pasó, en ISO.
    hora: String,
    /// La dirección que abre la app, en el servidor de la app.
    enlace: String,
    nuevo: bool,
}

/// `se_ve`: el teléfono deja poner avisos. Si no, no se apunta ninguno como puesto y sonarán cuando deje.
fn aplica(s: Servidor, carpeta: &Path, sesion: &str, r: Respuesta, se_ve: bool) -> Plan {
    let mut plan = Plan::default();
    // Sin respuesta entera no se toca nada: ni se pone ni se quita.
    if r.fallo.is_some() {
        return plan;
    }
    let mut e = lee(carpeta);
    if let Some(yo) = r.yo {
        // Otra persona en este teléfono: fuera todo lo de la anterior.
        if e.usuario != yo.id {
            plan.quita = e.puestos.keys().copied().collect();
            e = Estado::default();
        }
        (e.sesion, e.usuario, e.rol) = (resumen(sesion), yo.id, yo.rol);
    }
    for n in &r.dichos {
        e.por_decir.remove(n);
    }
    let antes = std::mem::take(&mut e.puestos);
    let (mut van, mut siguen) = (BTreeSet::new(), BTreeSet::new());
    for a in r.avisos.into_iter().filter_map(|v| serde_json::from_value::<Llega>(v).ok()) {
        if van.contains(&a.numero) {
            continue;
        }
        let canal = CANALES.into_iter().find(|c| *c == a.canal).unwrap_or(OTRO_CANAL);
        // Sin el canal: con la pausa o la noche cambia solo él, y eso no es un aviso nuevo.
        let dice = resumen(&json!([a.titulo, a.texto, a.hora]).to_string());
        match e.vistos.get(&a.numero) {
            // Ya se quitó aquí.
            Some(v) if *v == dice || v.is_empty() => {
                siguen.insert(a.numero);
                continue;
            }
            // Dice otra cosa: es un aviso nuevo con el mismo número.
            Some(_) => {
                e.vistos.remove(&a.numero);
                e.por_decir.remove(&a.numero);
            }
            None => {}
        }
        van.insert(a.numero);
        let nuevo = antes.get(&a.numero) != Some(&dice);
        if se_ve {
            e.puestos.insert(a.numero, dice);
        }
        plan.pon.push(Pon {
            numero: a.numero,
            canal,
            enlace: format!("{}{}", s.direccion, pantalla(a.destino.as_ref(), &e.rol)),
            titulo: a.titulo,
            texto: a.texto,
            hora: a.hora,
            nuevo,
        });
    }
    plan.quita.extend(antes.keys().filter(|n| !van.contains(n)));
    // Lo que el servidor ya no da no hace falta recordarlo.
    e.vistos.retain(|n, _| siguen.contains(n));
    e.por_decir.retain(|n| siguen.contains(n));
    guarda(carpeta, &e);
    plan
}

/// Tocados o descartados: se apuntan para decirlo. Sin números, todos los puestos. Devuelve cuántos quedan.
fn visto(carpeta: &Path, numeros: Option<Vec<i64>>) -> usize {
    let mut e = lee(carpeta);
    for n in numeros.unwrap_or_else(|| e.puestos.keys().copied().collect()) {
        let dice = e.puestos.remove(&n);
        e.por_decir.insert(n);
        // Sin resumen (no constaba como puesto) vale para cualquiera con ese número, hasta que el servidor lo sepa.
        let entrada = e.vistos.entry(n).or_default();
        if let Some(d) = dice {
            *entrada = d;
        }
    }
    let quedan = e.puestos.len();
    guarda(carpeta, &e);
    quedan
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Datos {
    carpeta: PathBuf,
    sesion: String,
    ficha: Option<String>,
    respuesta: Respuesta,
    se_ve: bool,
    numeros: Option<Vec<i64>>,
}

/// La única puerta desde Kotlin: una orden con sus datos en JSON, y la respuesta en JSON. No registra nada.
///
/// | Orden | Datos | Contesta |
/// | --- | --- | --- |
/// | `pide` | `carpeta`, `sesion` | lo que se le pasa a `aplica` |
/// | `aplica` | `carpeta`, `sesion`, `respuesta`, `se_ve` | `{ pon, quita }` |
/// | `apunta` | `sesion`, `ficha` (o nula) | `{ fallo }` |
/// | `visto` | `carpeta`, `numeros` (o nulo: todos) | `{ quedan }` |
/// | `olvida` | `carpeta` | `{}` |
pub fn orden(s: Servidor, nombre: &str, datos: &str) -> String {
    let Ok(d) = serde_json::from_str::<Datos>(datos) else { return json!({ "fallo": "otro" }).to_string() };
    match nombre {
        "pide" => json!(pide(s, &d.carpeta, &d.sesion)),
        "aplica" => json!(aplica(s, &d.carpeta, &d.sesion, d.respuesta, d.se_ve)),
        "apunta" => {
            let fallo = llama(s, &d.sesion, "/yo/aparatos", Some(json!({ "ficha": d.ficha, "plataforma": "android" }))).err();
            json!({ "fallo": fallo.map(|f| f.codigo()) })
        }
        "visto" => json!({ "quedan": visto(&d.carpeta, d.numeros) }),
        "olvida" => {
            let _ = fs::remove_file(ruta_estado(&d.carpeta));
            json!({})
        }
        _ => json!({ "fallo": "otro" }),
    }
    .to_string()
}

#[cfg(test)]
#[path = "avisos/pruebas.rs"]
mod pruebas;
