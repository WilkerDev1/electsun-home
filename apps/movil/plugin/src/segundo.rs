//! Lo que hace falta para subir lo pendiente con la app cerrada: una página mínima, sin Tauri ni ventana.
//! La abre `Subida.kt` en un WebView propio; aquí solo se elige de qué paquete sale y se le dan sus archivos.

use std::{fs, path::Path};

use electsun_nucleo::almacen::{Almacen, EnUso, es_de_subir};
use tauri::{Assets, Context, Runtime, utils::assets::AssetKey};

use crate::{Ajustes, Nada, pantallas::archivo};

pub struct Paginas<R: Runtime> {
    del_apk: Box<dyn Assets<R>>,
    uso: EnUso,
    servidor: &'static str,
}

impl<R: Runtime> Paginas<R> {
    /// `datos`: la carpeta de datos de la app. Nulo si las pantallas confirmadas no traen `subir.html`.
    pub fn abre(contexto: &mut Context<R>, ajustes: &Ajustes, datos: &Path) -> Option<Self> {
        let almacen = Almacen::nuevo(datos.join("pantallas"), ajustes.capa, ajustes.numero, ajustes.base.to_owned());
        let p = Self { del_apk: contexto.set_assets(Box::new(Nada)), uso: almacen.confirmado(), servidor: ajustes.servidor };
        p.lee("/subir.html").is_some().then_some(p)
    }

    pub fn lee(&self, ruta: &str) -> Option<Vec<u8>> {
        if !es_de_subir(ruta) {
            return None;
        }
        match self.uso.carpeta() {
            Some(c) => archivo(c, ruta).and_then(|f| fs::read(f).ok()),
            None => self.del_apk.get(&AssetKey::from(ruta)).map(|b| b.into_owned()),
        }
    }

    /// Más estrecha que la de la app: sus guiones y la API.
    pub fn politica(&self) -> String {
        let s = self.servidor;
        format!("default-src 'none'; script-src 'self'; connect-src blob: {s}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
    }

    pub fn servidor(&self) -> &'static str {
        self.servidor
    }
}
