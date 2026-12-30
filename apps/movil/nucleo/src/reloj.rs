//! Lo que el teléfono le contesta a nuestro reloj (capa de datos de Wear OS): qué rutas puede pedir, el sobre de la respuesta y lo
//! que se dice de la sesión. La sesión no sale del teléfono. Nada de Android aquí: `Reloj.kt` lo lleva y esto se prueba en
//! cualquier máquina.

use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    path::Path,
    sync::{Arc, LazyLock, Mutex, PoisonError},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use flate2::{Compression, write::GzEncoder};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::{almacen::hex, avisos::Servidor, red::agente};

/// Todo lo que el reloj puede pedir, siempre con GET. `:id` es un UUID. Nada más, aunque lo pida nuestro propio reloj.
pub const RUTAS: [&str; 15] = [
    "/yo",
    "/sistemas",
    "/flota",
    "/sistemas/:id",
    "/sistemas/:id/ahora",
    "/sistemas/:id/historia",
    "/sistemas/:id/bateria",
    "/sistemas/:id/calle",
    "/sistemas/:id/strings",
    "/sistemas/:id/calor",
    "/sistemas/:id/pronostico",
    "/sistemas/:id/ahorro",
    "/sistemas/:id/rendimiento",
    "/sistemas/:id/alertas",
    "/sistemas/:id/reloj",
];
const MAX_RUTA: usize = 256;
const MAX_PEDIDO: usize = 1024;
/// La respuesta de `sendRequest` tiene un tope de unos 100 KB: con esto ya comprimido se contesta 413.
const MAX_SOBRE: usize = 90_000;
/// Lo que se lee del servidor. Comprimido tendría que quedar en menos de `MAX_SOBRE`.
const MAX_CUERPO: u64 = 2 * 1024 * 1024;
const PLAZO: Duration = Duration::from_secs(15);
/// Lo que vale la última respuesta buena de una ruta: abrir el reloj no lanza diez veces la misma.
const VALE: Duration = Duration::from_secs(5);

fn es_uuid(t: &str) -> bool {
    t.len() == 36 && t.bytes().enumerate().all(|(i, b)| if [8, 13, 18, 23].contains(&i) { b == b'-' } else { b.is_ascii_hexdigit() })
}

/// Comparada tramo a tramo: sin `..`, `//`, barra al final ni codificaciones.
pub fn ruta_vale(ruta: &str) -> bool {
    if ruta.len() > MAX_RUTA {
        return false;
    }
    let (camino, consulta) = ruta.split_once('?').unwrap_or((ruta, ""));
    if !consulta.bytes().all(|b| b.is_ascii_alphanumeric() || b"=&_.,-".contains(&b)) {
        return false;
    }
    let tramos: Vec<&str> = camino.split('/').collect();
    RUTAS.iter().any(|r| {
        let suyos: Vec<&str> = r.split('/').collect();
        suyos.len() == tramos.len() && suyos.iter().zip(&tramos).all(|(s, t)| if *s == ":id" { es_uuid(t) } else { s == t })
    })
}

#[derive(Deserialize)]
struct Pedido {
    v: u32,
    ruta: String,
}

/// La ruta que pide el reloj, si el pedido se entiende y se permite.
fn ruta_de(pedido: &[u8]) -> Option<String> {
    let p: Pedido = serde_json::from_slice(Some(pedido).filter(|p| p.len() <= MAX_PEDIDO)?).ok()?;
    (p.v == 1 && ruta_vale(&p.ruta)).then_some(p.ruta)
}

/// `{"v":1,"estado":n,"cuerpo":…}` comprimido. El cuerpo va tal cual llegó del servidor, o nulo si no es JSON.
fn comprime(estado: u16, cuerpo: Option<&str>) -> Vec<u8> {
    let mut z = GzEncoder::new(Vec::new(), Compression::default());
    // Escribir en memoria no falla.
    let _ = write!(z, r#"{{"v":1,"estado":{estado},"cuerpo":{}}}"#, cuerpo.unwrap_or("null"));
    z.finish().unwrap_or_default()
}

fn sobre(estado: u16, cuerpo: Option<&str>) -> Vec<u8> {
    let s = comprime(estado, cuerpo);
    if s.len() < MAX_SOBRE { s } else { comprime(413, None) }
}

enum Que {
    Lee,
    Manda(String),
    Borra,
}

/// `/api…` con la sesión: leer, mandar ese JSON o borrar. No sigue desvíos: la sesión no sale a ningún otro sitio.
/// `Err`: sin red o sin respuesta.
fn llama(s: Servidor, sesion: &str, ruta: &str, que: Que) -> Result<(u16, Vec<u8>), ()> {
    let agente =
        agente(s.solo_https).max_redirects(0).http_status_as_error(false).proxy(None).timeout_global(Some(PLAZO)).build().new_agent();
    let (url, pase) = (format!("{}/api{ruta}", s.direccion), format!("Bearer {sesion}"));
    // `para-reloj`: lo verá el reloj, que no enseña cotizaciones: el servidor no las da por entregadas.
    let r = match que {
        Que::Lee => agente.get(url).header("authorization", pase).header("para-reloj", "1").call(),
        Que::Borra => agente.delete(url).header("authorization", pase).header("para-reloj", "1").call(),
        Que::Manda(j) => {
            agente.post(url).header("authorization", pase).header("para-reloj", "1").header("content-type", "application/json").send(j)
        }
    }
    .map_err(drop)?;
    let estado = r.status().as_u16();
    let mut b = Vec::new();
    // Uno de más: así se nota si es más largo.
    r.into_body().into_reader().take(MAX_CUERPO + 1).read_to_end(&mut b).map_err(drop)?;
    Ok((estado, b))
}

/// Del servidor al sobre. Con el estado que va dentro.
fn trae(s: Servidor, sesion: &str, ruta: &str, que: Que) -> (u16, Vec<u8>) {
    let Ok((estado, cuerpo)) = llama(s, sesion, ruta, que) else { return (0, sobre(0, None)) };
    if cuerpo.len() as u64 > MAX_CUERPO {
        return (413, sobre(413, None));
    }
    let json = std::str::from_utf8(&cuerpo).ok().filter(|t| serde_json::from_str::<serde::de::IgnoredAny>(t).is_ok());
    // Un «bien» que no es JSON (el portal de una red, por ejemplo) no es nuestro servidor.
    let estado = if (200..300).contains(&estado) && json.is_none() && !cuerpo.is_empty() { 0 } else { estado };
    (estado, sobre(estado, if estado == 0 { None } else { json }))
}

/// La última respuesta de una ruta. Quien pide la misma mientras se trae, espera y se lleva esa.
#[derive(Default)]
struct Hueco(Mutex<Option<(Instant, u16, Vec<u8>)>>);

/// Por servidor, resumen de la sesión y ruta.
type Huecos = HashMap<(String, String, String), Arc<Hueco>>;
/// En memoria y por sesión: lo de una cuenta nunca se le da a otra.
static HUECOS: LazyLock<Mutex<Huecos>> = LazyLock::new(Default::default);

fn huecos() -> std::sync::MutexGuard<'static, Huecos> {
    HUECOS.lock().unwrap_or_else(PoisonError::into_inner)
}

fn resumen(t: &str) -> String {
    hex(&Sha256::digest(t.as_bytes())[..16])
}

/// La respuesta a lo que pide el reloj, ya en su sobre. `sesion`: nula, en la app no hay nadie dentro; vacía, la hay y el
/// teléfono no la pudo leer ahora.
pub fn contesta(s: Servidor, sesion: Option<&str>, pedido: &[u8]) -> Vec<u8> {
    let Some(ruta) = ruta_de(pedido) else { return sobre(403, None) };
    let sesion = match sesion {
        None => return sobre(401, None),
        Some("") => return sobre(0, None),
        Some(t) => t,
    };
    let llego = Instant::now();
    let hueco = {
        let mut h = huecos();
        // Fuera lo caducado que nadie está esperando.
        h.retain(|_, x| Arc::strong_count(x) > 1 || x.0.try_lock().is_ok_and(|u| u.as_ref().is_some_and(|(a, ..)| a.elapsed() < VALE)));
        h.entry((s.direccion.to_owned(), resumen(sesion), ruta.clone())).or_default().clone()
    };
    let mut ultima = hueco.0.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some((a, estado, sobre)) = ultima.as_ref() {
        // Se trajo mientras esta esperaba: vale sea cual sea. De antes, solo si fue bien y es de hace nada.
        if *a >= llego || (*estado == 200 && a.elapsed() < VALE) {
            return sobre.clone();
        }
    }
    let (estado, sobre) = trae(s, sesion, &ruta, Que::Lee);
    *ultima = Some((Instant::now(), estado, sobre.clone()));
    sobre
}

/// El reloj quiere su propia sesión y enseña aquí el código que le dio el servidor: se confirma con la de este teléfono, como si
/// la persona lo hubiera escrito en Ajustes. Es lo único que no es leer. La sesión del teléfono tampoco sale así: el reloj recoge
/// la suya, que solo lee.
///
/// `anterior`: con qué número entró la última vez este mismo reloj, y si fue con esta misma sesión. Si entonces ya no está en la
/// cuenta, es que lo quitaron desde otro sitio y no vuelve solo (403, `quitado`). Si está, el nuevo ocupa su puesto.
pub fn vincula(s: Servidor, sesion: Option<&str>, pedido: &[u8], anterior: Option<(&str, bool)>) -> Vec<u8> {
    #[derive(Deserialize)]
    struct Codigo {
        v: u32,
        codigo: String,
    }
    let codigo = Some(pedido).filter(|p| p.len() <= MAX_PEDIDO).and_then(|p| serde_json::from_slice::<Codigo>(p).ok());
    let Some(c) = codigo.filter(|c| c.v == 1 && c.codigo.len() == 6 && c.codigo.bytes().all(|b| b.is_ascii_digit())) else {
        return sobre(403, None);
    };
    match sesion {
        None => sobre(401, None),
        Some("") => sobre(0, None),
        Some(t) => {
            let anterior = anterior.filter(|(id, _)| es_uuid(id));
            if let Some((id, true)) = anterior {
                match esta(s, t, id) {
                    Some(true) => {}
                    Some(false) => return quitado(),
                    None => return sobre(0, None),
                }
            }
            let (estado, sobre) = trae(s, t, "/yo/relojes", Que::Manda(json!({ "codigo": c.codigo }).to_string()));
            if let (200, Some((id, _))) = (estado, anterior) {
                // Si ya no estaba o no hay red, no pasa nada: el servidor también jubila los que sobran.
                let _ = llama(s, t, &format!("/yo/relojes/{id}"), Que::Borra);
            }
            sobre
        }
    }
}

/// Lo que se le contesta a un reloj que quitaron en Ajustes: que olvide lo que tenga.
pub fn quitado() -> Vec<u8> {
    sobre(403, Some(r#"{"codigo":"quitado"}"#))
}

/// Si ese reloj sigue en la cuenta. `None`: no se pudo saber.
fn esta(s: Servidor, sesion: &str, id: &str) -> Option<bool> {
    #[derive(Deserialize)]
    struct Fila {
        id: String,
    }
    let (200, b) = llama(s, sesion, "/yo/relojes", Que::Lee).ok()? else { return None };
    Some(serde_json::from_slice::<Vec<Fila>>(&b).ok()?.iter().any(|f| f.id == id))
}

#[derive(Deserialize)]
struct Yo {
    id: String,
    nombre: String,
    rol: String,
}

fn ahora() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

fn dice(dentro: bool, usuario: Option<Value>) -> String {
    json!({ "v": 1, "dentro": dentro, "usuario": usuario, "cuando": ahora() }).to_string()
}

/// Lo que se le deja dicho al reloj sobre quién está dentro (`/electsun/sesion`). `None`: lo que ya tiene sigue valiendo.
/// `sesion`: nula si en la app no hay nadie. No cierra nada en el teléfono.
pub fn sesion(s: Servidor, carpeta: &Path, sesion: Option<&str>) -> Option<String> {
    // De qué sesión es lo último que se dijo con nombre: un resumen y nada más.
    let marca = carpeta.join("reloj-sesion");
    let olvida = || {
        let _ = fs::remove_file(&marca);
        huecos().retain(|(de, ..), _| de != s.direccion);
    };
    let Some(t) = sesion else {
        olvida();
        return Some(dice(false, None));
    };
    let mia = resumen(t);
    let misma = fs::read_to_string(&marca).is_ok_and(|m| m == mia);
    if !misma {
        olvida();
    }
    match llama(s, t, "/yo", Que::Lee) {
        Ok((200, b)) if let Ok(yo) = serde_json::from_slice::<Yo>(&b) => {
            let _ = fs::write(&marca, mia);
            Some(dice(true, Some(json!({ "id": yo.id, "nombre": yo.nombre, "rol": yo.rol }))))
        }
        Ok((401, _)) => {
            olvida();
            Some(dice(false, None))
        }
        // Sin red: si es la de antes no se toca; si es otra, hay alguien y aún no se sabe quién.
        _ => (!misma).then(|| dice(true, None)),
    }
}

#[cfg(test)]
#[path = "reloj/pruebas.rs"]
mod pruebas;
