//! Lo que se publica: un JSON y su firma minisign (`.minisig`). La firma se comprueba sobre los bytes tal cual,
//! antes de leer nada de ellos.

use std::collections::BTreeMap;

use minisign_verify::{PublicKey, Signature};
use serde::{Deserialize, Serialize};

use crate::Fallo;

pub const MAX_MANIFIESTO: u64 = 64 * 1024;
pub const MAX_FIRMA: u64 = 4 * 1024;
/// El paquete de pantallas, comprimido.
pub const MAX_PANTALLAS: u64 = 150 * 1024 * 1024;
pub const MAX_APK: u64 = 250 * 1024 * 1024;

/// El paquete de pantallas de un canal.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Pantallas {
    /// «pantallas»: así un manifiesto del APK no vale por este.
    pub tipo: String,
    pub canal: String,
    /// Solo sube.
    pub numero: u64,
    pub capa: u32,
    pub version: String,
    pub archivo: String,
    pub bytes: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Archivo {
    pub archivo: String,
    pub bytes: u64,
    pub sha256: String,
}

/// El APK de un canal, uno por arquitectura. `numero` es su `versionCode`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Apk {
    pub tipo: String,
    pub canal: String,
    pub numero: u64,
    pub capa: u32,
    pub version: String,
    pub apks: BTreeMap<String, Archivo>,
}

/// Comprueba la firma minisign (prehash, la de ahora) de `datos`.
pub fn verifica(clave: &str, datos: &[u8], firma: &str) -> Result<(), Fallo> {
    if clave.trim().is_empty() {
        return Err(Fallo::SinClave);
    }
    let clave = PublicKey::from_base64(clave.trim()).map_err(|_| Fallo::SinClave)?;
    let firma = Signature::decode(firma).map_err(|_| Fallo::Firma)?;
    clave.verify(datos, &firma, false).map_err(|_| Fallo::Firma)
}

/// Un nombre de archivo suelto: sin carpetas, sin puntos delante, sin nada que cambie una dirección.
pub fn nombre_suelto(n: &str) -> bool {
    !n.is_empty()
        && n.len() <= 100
        && n.starts_with(|c: char| c.is_ascii_alphanumeric())
        && n.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
}

fn archivo_vale(archivo: &str, bytes: u64, sha256: &str, max: u64) -> Result<(), Fallo> {
    if !nombre_suelto(archivo) || sha256.len() != 64 || !sha256.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
        return Err(Fallo::Formato);
    }
    if bytes == 0 || bytes > max {
        return Err(Fallo::Grande);
    }
    Ok(())
}

fn comun(tipo: &str, es: &str, canal: &str, suyo: &str, version: &str) -> Result<(), Fallo> {
    if tipo != es || version.is_empty() || version.len() > 40 {
        return Err(Fallo::Formato);
    }
    if canal != suyo {
        return Err(Fallo::Canal);
    }
    Ok(())
}

pub fn pantallas(clave: &str, datos: &[u8], firma: &str, canal: &str) -> Result<Pantallas, Fallo> {
    verifica(clave, datos, firma)?;
    let m: Pantallas = serde_json::from_slice(datos).map_err(|_| Fallo::Formato)?;
    comun(&m.tipo, "pantallas", &m.canal, canal, &m.version)?;
    archivo_vale(&m.archivo, m.bytes, &m.sha256, MAX_PANTALLAS)?;
    Ok(m)
}

pub fn apk(clave: &str, datos: &[u8], firma: &str, canal: &str) -> Result<Apk, Fallo> {
    verifica(clave, datos, firma)?;
    let m: Apk = serde_json::from_slice(datos).map_err(|_| Fallo::Formato)?;
    comun(&m.tipo, "apk", &m.canal, canal, &m.version)?;
    for a in m.apks.values() {
        archivo_vale(&a.archivo, a.bytes, &a.sha256, MAX_APK)?;
    }
    Ok(m)
}
