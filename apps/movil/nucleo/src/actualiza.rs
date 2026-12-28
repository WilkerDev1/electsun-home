//! Junta la firma, la red y lo guardado: mirar si hay algo nuevo, traerlo y ponerlo a prueba.

use std::{
    fs,
    path::PathBuf,
    sync::{Mutex, MutexGuard, PoisonError},
};

use crate::{
    Fallo,
    almacen::{Almacen, Eleccion},
    manifiesto::{self, Apk, Archivo, Pantallas},
    red::Red,
};

pub struct Ajustes {
    /// La clave pública minisign. Vacía: no se acepta nada.
    pub clave: String,
    pub canal: String,
    /// Direcciones donde está lo publicado, en orden.
    pub bases: Vec<String>,
    pub solo_https: bool,
    pub capa: u32,
    /// La huella de los dibujos del APK, para bajar solo lo demás. Vacía: siempre el paquete entero.
    pub base: String,
}

pub struct Hallazgo<T> {
    pub manifiesto: T,
    base: usize,
}

pub struct Actualizador {
    ajustes: Ajustes,
    red: Red,
    /// Todo cambio de lo guardado pasa por aquí de uno en uno. La red queda fuera.
    almacen: Mutex<Almacen>,
}

impl Actualizador {
    pub fn nuevo(ajustes: Ajustes, raiz: PathBuf, numero_apk: u64) -> Self {
        let red = Red::nueva(ajustes.bases.clone(), ajustes.solo_https);
        let almacen = Mutex::new(Almacen::nuevo(raiz, ajustes.capa, numero_apk, ajustes.base.clone()));
        Self { ajustes, red, almacen }
    }

    pub fn almacen(&self) -> MutexGuard<'_, Almacen> {
        self.almacen.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn canal(&self) -> &str {
        &self.ajustes.canal
    }

    pub fn arranca(&self) -> Eleccion {
        self.almacen().arranca()
    }

    /// El paquete publicado si puede entrar aquí. `Ok(None)`: no hay nada más nuevo.
    pub fn mira_pantallas(&self) -> Result<Option<Hallazgo<Pantallas>>, Fallo> {
        if self.ajustes.clave.is_empty() {
            return Err(Fallo::SinClave);
        }
        let nombre = manifiesto::nombre_pantallas(&self.ajustes.canal, self.ajustes.capa);
        let (m, base) = self.red.manifiesto(&nombre, |d, f| manifiesto::pantallas(&self.ajustes.clave, d, f, &self.ajustes.canal))?;
        match self.almacen().admite(&m) {
            Ok(()) => Ok(Some(Hallazgo { manifiesto: m, base })),
            // Lo de otra `capa` entra cuando llegue su APK.
            Err(Fallo::Vieja | Fallo::Capa) => Ok(None),
            Err(e) => Err(e),
        }
    }

    /// Baja el paquete y lo deja a prueba para la próxima vez que se abra.
    pub fn trae_pantallas(&self, h: &Hallazgo<Pantallas>, sirviendo: Option<u64>) -> Result<(), Fallo> {
        let m = &h.manifiesto;
        let (destino, (toca, _)) = {
            let a = self.almacen();
            fs::create_dir_all(a.raiz())?;
            (a.bajada(m), a.toca(m))
        };
        self.red.archivo(h.base, &toca.archivo, &destino, toca.bytes, &toca.sha256)?;
        self.almacen().coloca(m, &destino, sirviendo)
    }

    /// Un APK con `versionCode` mayor que el puesto, para alguna de las arquitecturas del teléfono.
    pub fn mira_apk(&self, puesto: u64, arquitecturas: &[String]) -> Result<Option<(Hallazgo<Apk>, Archivo)>, Fallo> {
        if self.ajustes.clave.is_empty() {
            return Err(Fallo::SinClave);
        }
        let nombre = format!("{}-apk.json", self.ajustes.canal);
        let (m, base) = self.red.manifiesto(&nombre, |d, f| manifiesto::apk(&self.ajustes.clave, d, f, &self.ajustes.canal))?;
        // El `versionCode` de Android solo sube: con eso basta para no volver atrás.
        if m.numero <= puesto {
            return Ok(None);
        }
        Ok(arquitecturas.iter().find_map(|a| m.apks.get(a).cloned()).map(|a| (Hallazgo { manifiesto: m, base }, a)))
    }

    /// Baja el APK a la carpeta de al lado de las pantallas y devuelve dónde quedó, ya comprobado.
    pub fn trae_apk(&self, h: &Hallazgo<Apk>, a: &Archivo, carpeta: PathBuf) -> Result<PathBuf, Fallo> {
        let _ = fs::remove_dir_all(&carpeta);
        fs::create_dir_all(&carpeta)?;
        let destino = carpeta.join("electsun.apk");
        self.red.archivo(h.base, &a.archivo, &destino, a.bytes, &a.sha256)?;
        Ok(destino)
    }
}
