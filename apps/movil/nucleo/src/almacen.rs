//! Las pantallas guardadas en el teléfono y cuál se sirve.
//!
//! En la carpeta hay `estado.json` y, como mucho, dos paquetes (`p<numero>`): el confirmado y el que espera o está a
//! prueba. Cada cambio de estado se escribe entero y de una vez; lo que quede a medias se borra al arrancar.

use std::{
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, PoisonError},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::{
    Fallo,
    manifiesto::{Archivo, Pantallas},
    paquete,
};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Paquete {
    pub numero: u64,
    pub capa: u32,
    pub version: String,
    /// Vino sin los dibujos: los pone el APK, y solo vale con uno que lleve estos.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Prueba {
    #[serde(flatten)]
    paquete: Paquete,
    /// Ya se sirvió una vez. Si al arrancar sigue a prueba, es que no dijo «listo».
    intentado: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct Estado {
    /// El número más alto que se aceptó, haya salido bien o no: por debajo nada entra.
    visto: u64,
    activo: Option<Paquete>,
    prueba: Option<Prueba>,
}

/// Lo que se sirve. `paquete` vacío: lo que va dentro del APK.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Eleccion {
    pub paquete: Option<Paquete>,
    pub carpeta: Option<PathBuf>,
    /// Arranca a prueba: hace falta que las pantallas digan «listo».
    pub prueba: bool,
}

/// Las carpetas que se están leyendo sin la app delante. La app y el trabajo de fondo son el mismo proceso: con esto basta.
static EN_USO: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
fn en_uso() -> MutexGuard<'static, Vec<PathBuf>> {
    EN_USO.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Unas pantallas elegidas que no se borran mientras esto viva. Sin carpeta: las que van dentro del APK.
pub struct EnUso {
    carpeta: Option<PathBuf>,
}

impl EnUso {
    pub fn carpeta(&self) -> Option<&Path> {
        self.carpeta.as_deref()
    }
}

impl Drop for EnUso {
    fn drop(&mut self) {
        if let Some(c) = &self.carpeta {
            let mut u = en_uso();
            if let Some(i) = u.iter().position(|x| x == c) {
                u.swap_remove(i);
            }
        }
    }
}

/// Lo único que se da sin la app delante: la página de subir y sus guiones. Ni la app ni sus dibujos se abren desde ahí.
pub fn es_de_subir(ruta: &str) -> bool {
    ruta == "/subir.html" || ruta.strip_prefix("/assets/").is_some_and(|r| r.ends_with(".js") && !r.contains('/'))
}

pub struct Almacen {
    raiz: PathBuf,
    capa: u32,
    /// El número de las pantallas que van dentro del APK.
    numero_apk: u64,
    /// La huella de los dibujos que van dentro del APK. Vacía: no se sabe, y solo entran paquetes enteros.
    base: String,
    #[cfg(test)]
    corte: std::cell::Cell<Option<u32>>,
}

/// La huella y el tamaño de un archivo, en hexadecimal.
pub fn huella(ruta: &Path) -> io::Result<(String, u64)> {
    let (mut f, mut h, mut n, mut b) = (fs::File::open(ruta)?, Sha256::new(), 0u64, [0u8; 64 * 1024]);
    loop {
        let l = f.read(&mut b)?;
        if l == 0 {
            break;
        }
        h.update(&b[..l]);
        n += l as u64;
    }
    Ok((hex(h.finalize().as_slice()), n))
}

pub(crate) fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

impl Almacen {
    pub fn nuevo(raiz: PathBuf, capa: u32, numero_apk: u64, base: String) -> Self {
        Self {
            raiz,
            capa,
            numero_apk,
            base,
            #[cfg(test)]
            corte: Default::default(),
        }
    }

    pub fn raiz(&self) -> &Path {
        &self.raiz
    }

    /// Aquí se podría apagar el teléfono. En las pruebas se corta a propósito en el que toque.
    fn paso(&self) -> Result<(), Fallo> {
        #[cfg(test)]
        if let Some(n) = self.corte.get() {
            if n == 0 {
                return Err(Fallo::Corte);
            }
            self.corte.set(Some(n - 1));
        }
        Ok(())
    }

    fn carpeta(&self, numero: u64) -> PathBuf {
        self.raiz.join(format!("p{numero}"))
    }

    fn lee(&self) -> Estado {
        fs::read(self.raiz.join("estado.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    }

    /// Entero y de una vez: se escribe aparte y se cambia por el de antes.
    fn guarda(&self, e: &Estado) -> Result<(), Fallo> {
        fs::create_dir_all(&self.raiz)?;
        let nuevo = self.raiz.join("estado.json.tmp");
        let mut f = fs::File::create(&nuevo)?;
        f.write_all(&serde_json::to_vec(e).map_err(|e| Fallo::Disco(e.to_string()))?)?;
        f.sync_all()?;
        self.paso()?;
        fs::rename(&nuevo, self.raiz.join("estado.json"))?;
        // La carpeta, para que el cambio de nombre quede en el disco.
        fs::File::open(&self.raiz)?.sync_all()?;
        Ok(())
    }

    /// Lo que sigue valiendo con este binario.
    fn vale(&self, p: &Paquete) -> bool {
        p.capa == self.capa
            && p.numero > self.numero_apk
            && p.base.as_ref().is_none_or(|b| *b == self.base)
            && self.carpeta(p.numero).join("index.html").is_file()
    }

    /// Borra todo lo que no sea el estado ni las carpetas de `quedan`.
    fn limpia(&self, quedan: &[u64]) -> Result<(), Fallo> {
        let quedan: Vec<PathBuf> = quedan.iter().map(|n| self.carpeta(*n)).collect();
        let Ok(lista) = fs::read_dir(&self.raiz) else { return Ok(()) };
        let usadas = en_uso();
        for f in lista.flatten() {
            let r = f.path();
            if f.file_name() == "estado.json" || quedan.contains(&r) || usadas.contains(&r) {
                continue;
            }
            self.paso()?;
            let _ = if r.is_dir() { fs::remove_dir_all(&r) } else { fs::remove_file(&r) };
        }
        Ok(())
    }

    fn eleccion(&self, p: Option<&Paquete>, prueba: bool) -> Eleccion {
        Eleccion { paquete: p.cloned(), carpeta: p.map(|p| self.carpeta(p.numero)), prueba }
    }

    /// Al abrir la app (o al poner ahora lo bajado): decide qué se sirve y apunta el intento antes de servirlo.
    pub fn arranca(&self) -> Eleccion {
        let mut e = self.lee();
        if e.activo.as_ref().is_some_and(|p| !self.vale(p)) {
            e.activo = None;
        }
        // Lo que ya se intentó y no dijo «listo» no se reintenta: `visto` se queda con su número.
        if e.prueba.as_ref().is_some_and(|p| p.intentado || !self.vale(&p.paquete)) {
            e.prueba = None;
        }
        if let Some(p) = &mut e.prueba {
            p.intentado = true;
        }
        let elegido = match self.guarda(&e) {
            Ok(()) => match &e.prueba {
                Some(p) => self.eleccion(Some(&p.paquete), true),
                None => self.eleccion(e.activo.as_ref(), false),
            },
            // Sin poder apuntar el intento no se prueba: se volvería a probar para siempre.
            Err(_) => self.eleccion(e.activo.as_ref(), false),
        };
        let quedan: Vec<u64> = e.activo.iter().chain(e.prueba.iter().map(|p| &p.paquete)).map(|p| p.numero).collect();
        let _ = self.limpia(&quedan);
        elegido
    }

    /// Las pantallas para trabajar sin la app delante: las confirmadas, nunca unas a prueba. No cambia nada de lo guardado.
    pub fn confirmado(&self) -> EnUso {
        // Con la lista cogida nadie borra entre elegir y apuntar.
        let mut usadas = en_uso();
        let carpeta = self.lee().activo.filter(|p| self.vale(p)).map(|p| self.carpeta(p.numero));
        usadas.extend(carpeta.clone());
        EnUso { carpeta }
    }

    /// Las pantallas de `numero` arrancaron bien. Devuelve si eso confirmó algo.
    pub fn confirma(&self, numero: u64) -> Result<bool, Fallo> {
        let mut e = self.lee();
        if e.prueba.as_ref().is_none_or(|p| !p.intentado || p.paquete.numero != numero) {
            return Ok(false);
        }
        e.activo = e.prueba.take().map(|p| p.paquete);
        self.guarda(&e)?;
        self.limpia(&[numero])?;
        Ok(true)
    }

    /// Bajado y esperando a que se vuelva a abrir.
    pub fn pendiente(&self) -> Option<Paquete> {
        self.lee().prueba.filter(|p| !p.intentado).map(|p| p.paquete)
    }

    /// Si este manifiesto puede entrar: de la misma `capa` y con un número que sube.
    pub fn admite(&self, m: &Pantallas) -> Result<(), Fallo> {
        let e = self.lee();
        if m.numero <= self.numero_apk || m.numero <= e.visto {
            return Err(Fallo::Vieja);
        }
        if m.capa != self.capa {
            return Err(Fallo::Capa);
        }
        if e.prueba.is_some_and(|p| p.intentado) {
            return Err(Fallo::EnPrueba);
        }
        Ok(())
    }

    /// Lo que hay que bajar aquí, y si es sin los dibujos.
    pub fn toca(&self, m: &Pantallas) -> (Archivo, bool) {
        m.para(&self.base)
    }

    /// Dónde se va bajando.
    pub fn bajada(&self, m: &Pantallas) -> PathBuf {
        self.raiz.join(format!("bajando-{}", m.numero))
    }

    /// Pone a prueba un paquete ya bajado y con su manifiesto comprobado. `sirviendo`: el número que se está usando
    /// ahora mismo, que no se borra.
    pub fn coloca(&self, m: &Pantallas, bajado: &Path, sirviendo: Option<u64>) -> Result<(), Fallo> {
        self.admite(m)?;
        let (toca, ligero) = self.toca(m);
        let (sha, bytes) = huella(bajado)?;
        if bytes != toca.bytes || sha != toca.sha256 {
            let _ = fs::remove_file(bajado);
            return Err(Fallo::Huella);
        }
        self.paso()?;
        let tmp = self.raiz.join(format!("p{}.tmp", m.numero));
        let _ = fs::remove_dir_all(&tmp);
        if let Err(e) = paquete::descomprime(bajado, &tmp, paquete::LIMITES, &mut || self.paso()) {
            // Cortado a propósito se queda como quedaría al apagarse.
            if e != Fallo::Corte {
                let _ = fs::remove_dir_all(&tmp);
                let _ = fs::remove_file(bajado);
            }
            return Err(e);
        }
        self.paso()?;
        // Nunca más de dos: fuera todo menos el confirmado y el que se está usando.
        let mut e = self.lee();
        e.prueba = None;
        self.guarda(&e)?;
        let usadas = en_uso();
        for f in fs::read_dir(&self.raiz)?.flatten() {
            let r = f.path();
            let es_paquete = f.file_name().to_string_lossy().strip_prefix('p').is_some_and(|n| n.parse::<u64>().is_ok());
            let queda = e.activo.iter().map(|p| p.numero).chain(sirviendo).any(|n| r == self.carpeta(n));
            if es_paquete && !queda && !usadas.contains(&r) {
                self.paso()?;
                fs::remove_dir_all(&r)?;
            }
        }
        drop(usadas);
        self.paso()?;
        fs::rename(&tmp, self.carpeta(m.numero))?;
        self.paso()?;
        e.visto = m.numero;
        e.prueba = Some(Prueba {
            paquete: Paquete { numero: m.numero, capa: m.capa, version: m.version.clone(), base: ligero.then(|| self.base.clone()) },
            intentado: false,
        });
        self.guarda(&e)?;
        let _ = fs::remove_file(bajado);
        Ok(())
    }
}

#[cfg(test)]
mod pruebas;
