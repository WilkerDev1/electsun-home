//! Descomprime un paquete de pantallas (`.tar.gz`) sin salirse de su carpeta: ni enlaces, ni `..`, ni bombas.

use std::{
    fs,
    io::{self, Read, Write},
    path::{Component, Path, PathBuf},
};

use flate2::read::GzDecoder;

use crate::Fallo;

#[derive(Debug, Clone, Copy)]
pub struct Limites {
    /// Lo que puede ocupar todo descomprimido.
    pub total: u64,
    pub uno: u64,
    pub entradas: usize,
}

pub const LIMITES: Limites = Limites { total: 250 * 1024 * 1024, uno: 40 * 1024 * 1024, entradas: 4000 };

/// Corta el chorro descomprimido: también lo que el lector se saltaría cuenta.
struct Tope<R> {
    de: R,
    queda: u64,
}

impl<R: Read> Read for Tope<R> {
    fn read(&mut self, b: &mut [u8]) -> io::Result<usize> {
        let n = self.de.read(b)?;
        self.queda = self.queda.checked_sub(n as u64).ok_or_else(|| io::Error::other("demasiado grande"))?;
        Ok(n)
    }
}

/// La ruta de una entrada dentro de la carpeta. Vacía para la raíz («./»).
fn dentro(ruta: &Path) -> Result<PathBuf, Fallo> {
    let mut r = PathBuf::new();
    for c in ruta.components() {
        match c {
            Component::CurDir => {}
            Component::Normal(n) => {
                let n = n.to_str().ok_or(Fallo::Paquete("nombre"))?;
                if n.contains('\\') || n.contains('\0') || n.len() > 200 {
                    return Err(Fallo::Paquete("nombre"));
                }
                r.push(n);
            }
            _ => return Err(Fallo::Paquete("ruta que se sale")),
        }
    }
    if r.components().count() > 12 {
        return Err(Fallo::Paquete("demasiado hondo"));
    }
    Ok(r)
}

/// `destino` no debe existir. `paso` se llama entre archivo y archivo (las pruebas cortan ahí).
pub fn descomprime(
    archivo: &Path,
    destino: &Path,
    limites: Limites,
    paso: &mut dyn FnMut() -> Result<(), Fallo>,
) -> Result<(), Fallo> {
    let roto = |_: io::Error| Fallo::Paquete("no se puede leer");
    fs::create_dir(destino)?;
    // Las cabeceras y el relleno de tar también salen del mismo tope.
    let holgura = limites.entradas as u64 * 2048 + 64 * 1024;
    let chorro = Tope { de: GzDecoder::new(fs::File::open(archivo)?), queda: limites.total + holgura };
    let mut tar = tar::Archive::new(chorro);
    let (mut total, mut n) = (0u64, 0usize);
    for entrada in tar.entries().map_err(roto)? {
        let mut entrada = entrada.map_err(roto)?;
        n += 1;
        if n > limites.entradas {
            return Err(Fallo::Paquete("demasiados archivos"));
        }
        let tipo = entrada.header().entry_type();
        let ruta = dentro(&entrada.path().map_err(roto)?)?;
        if tipo.is_dir() {
            if !ruta.as_os_str().is_empty() {
                fs::create_dir_all(destino.join(&ruta))?;
            }
            continue;
        }
        // Enlaces simbólicos o duros, aparatos y tuberías: no.
        if !tipo.is_file() {
            return Err(Fallo::Paquete("no es un archivo"));
        }
        if ruta.as_os_str().is_empty() {
            return Err(Fallo::Paquete("sin nombre"));
        }
        let fin = destino.join(&ruta);
        fs::create_dir_all(fin.parent().ok_or(Fallo::Paquete("sin carpeta"))?)?;
        // `create_new`: una segunda entrada con el mismo nombre no pisa a la primera.
        let mut f = fs::OpenOptions::new().write(true).create_new(true).open(&fin).map_err(|_| Fallo::Paquete("repetido"))?;
        let mut bloque = [0u8; 64 * 1024];
        let mut suyo = 0u64;
        loop {
            let leido = entrada.read(&mut bloque).map_err(|_| Fallo::Paquete("cortado o demasiado grande"))?;
            if leido == 0 {
                break;
            }
            suyo += leido as u64;
            total += leido as u64;
            if suyo > limites.uno || total > limites.total {
                return Err(Fallo::Paquete("demasiado grande"));
            }
            f.write_all(&bloque[..leido])?;
        }
        if suyo != entrada.size() {
            return Err(Fallo::Paquete("cortado"));
        }
        f.sync_all()?;
        paso()?;
    }
    // Lo que quede tras el final de tar tiene que ser un gzip entero.
    let mut resto = tar.into_inner();
    io::copy(&mut resto, &mut io::sink()).map_err(|_| Fallo::Paquete("cortado o demasiado grande"))?;
    if !destino.join("index.html").is_file() {
        return Err(Fallo::Paquete("sin index.html"));
    }
    Ok(())
}
