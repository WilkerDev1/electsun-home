//! Las pantallas que se sirven: las de un paquete bajado, desde el disco, o las que van dentro del APK.

use std::{
    borrow::Cow,
    fs,
    path::{Component, Path, PathBuf},
    sync::{
        Arc, PoisonError, RwLock,
        atomic::{AtomicBool, Ordering},
    },
};

use electsun_nucleo::almacen::Eleccion;
use tauri::{
    Assets, Runtime,
    utils::assets::{AssetKey, AssetsIter, CspHash},
};

#[derive(Default)]
pub struct Sirviendo {
    eleccion: RwLock<Eleccion>,
    /// Ya se pidió la página de esta elección: un «listo» de la página de antes no vale.
    servida: AtomicBool,
}

impl Sirviendo {
    pub fn eleccion(&self) -> Eleccion {
        self.eleccion.read().unwrap_or_else(PoisonError::into_inner).clone()
    }

    pub fn pon(&self, e: Eleccion) {
        let mut actual = self.eleccion.write().unwrap_or_else(PoisonError::into_inner);
        self.servida.store(false, Ordering::SeqCst);
        *actual = e;
    }

    pub fn servida(&self) -> bool {
        self.servida.load(Ordering::SeqCst)
    }
}

pub struct Pantallas<R: Runtime> {
    pub del_apk: Box<dyn Assets<R>>,
    pub sirviendo: Arc<Sirviendo>,
}

/// Dentro de la carpeta y nada más. Las claves llegan con `/` delante.
pub(crate) fn archivo(carpeta: &Path, clave: &str) -> Option<PathBuf> {
    let resto = Path::new(clave.trim_start_matches('/'));
    resto.components().all(|c| matches!(c, Component::Normal(_))).then(|| carpeta.join(resto))
}

impl<R: Runtime> Assets<R> for Pantallas<R> {
    fn get(&self, clave: &AssetKey) -> Option<Cow<'_, [u8]>> {
        let e = self.sirviendo.eleccion();
        let dado = match &e.carpeta {
            Some(c) => {
                let suyo = archivo(c, clave.as_ref()).and_then(|f| fs::read(f).ok()).map(Cow::Owned);
                // Un paquete ligero viene sin los dibujos que este APK ya trae. Lo demás no se mezcla: lo que falte, falta.
                let ligero = e.paquete.as_ref().is_some_and(|p| p.base.is_some());
                if suyo.is_none() && ligero && clave.as_ref().starts_with("/escenas/") { self.del_apk.get(clave) } else { suyo }
            }
            None => self.del_apk.get(clave),
        };
        if dado.is_some() && clave.as_ref() == "/index.html" {
            self.sirviendo.servida.store(true, Ordering::SeqCst);
        }
        dado
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.del_apk.iter()
    }

    fn csp_hashes(&self, html: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        match self.sirviendo.eleccion().carpeta {
            // La página de la app no lleva guiones escritos dentro.
            Some(_) => Box::new(std::iter::empty()),
            None => self.del_apk.csp_hashes(html),
        }
    }
}
