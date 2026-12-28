//! Traer lo publicado. Las direcciones se prueban en orden: la del servidor y la de repuesto. De dónde venga no
//! importa: manda la firma del manifiesto, y el archivo, su tamaño y su `sha256`.

use std::{
    fs,
    io::{Read, Write},
    path::Path,
    sync::Arc,
    time::Duration,
};

use sha2::{Digest, Sha256};
use ureq::{Agent, config::ConfigBuilder, tls::TlsConfig, typestate::AgentScope};

use crate::{
    Fallo,
    almacen::hex,
    manifiesto::{MAX_FIRMA, MAX_MANIFIESTO},
};

/// Cómo se pide cualquier cosa desde el binario.
pub(crate) fn agente(solo_https: bool) -> ConfigBuilder<AgentScope> {
    // `ring`: el otro proveedor pide cmake para cruzar a Android.
    #[allow(deprecated)]
    let proveedor = rustls::crypto::ring::default_provider();
    let tls = TlsConfig::builder()
        .unversioned_rustls_crypto_provider(Arc::new(proveedor))
        .build();
    Agent::config_builder()
        .tls_config(tls)
        .https_only(solo_https)
        .timeout_connect(Some(Duration::from_secs(15)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
}

pub struct Red {
    agente: Agent,
    bases: Vec<String>,
}

impl Red {
    /// `solo_https`: fuera de la depuración, nada en claro.
    pub fn nueva(bases: Vec<String>, solo_https: bool) -> Self {
        let agente = agente(solo_https).timeout_global(Some(Duration::from_secs(20 * 60))).build().new_agent();
        let bases = bases.into_iter().map(|b| b.trim_end_matches('/').to_owned()).filter(|b| !b.is_empty()).collect();
        Self { agente, bases }
    }

    fn lector(&self, url: &str, max: u64) -> Result<impl Read, Fallo> {
        let r = self.agente.get(url).header("cache-control", "no-cache").call().map_err(|e| Fallo::Red(e.to_string()))?;
        Ok(r.into_body().into_with_config().limit(max).reader())
    }

    fn trae(&self, url: &str, max: u64) -> Result<Vec<u8>, Fallo> {
        let mut b = Vec::new();
        self.lector(url, max)?.read_to_end(&mut b).map_err(|e| Fallo::Red(e.to_string()))?;
        Ok(b)
    }

    /// El primer manifiesto que pase `lee`, y de qué dirección salió.
    pub fn manifiesto<T>(&self, nombre: &str, lee: impl Fn(&[u8], &str) -> Result<T, Fallo>) -> Result<(T, usize), Fallo> {
        let mut ultimo = Fallo::Red("sin direcciones".into());
        for (i, base) in self.bases.iter().enumerate() {
            let uno = || -> Result<T, Fallo> {
                let datos = self.trae(&format!("{base}/{nombre}"), MAX_MANIFIESTO)?;
                let firma = self.trae(&format!("{base}/{nombre}.minisig"), MAX_FIRMA)?;
                lee(&datos, std::str::from_utf8(&firma).map_err(|_| Fallo::Firma)?)
            };
            match uno() {
                Ok(m) => return Ok((m, i)),
                // Que la de repuesto no conteste no tapa lo que dijo la primera.
                Err(e) => {
                    if i == 0 || !matches!(e, Fallo::Red(_)) {
                        ultimo = e;
                    }
                }
            }
        }
        Err(ultimo)
    }

    /// Baja a `destino` comprobando tamaño y huella. Empieza por la dirección `desde`.
    pub fn archivo(&self, desde: usize, nombre: &str, destino: &Path, bytes: u64, sha256: &str) -> Result<(), Fallo> {
        let mut ultimo = Fallo::Red("sin direcciones".into());
        for i in 0..self.bases.len() {
            let base = &self.bases[(desde + i) % self.bases.len()];
            match self.baja(&format!("{base}/{nombre}"), destino, bytes, sha256) {
                Ok(()) => return Ok(()),
                Err(e) => {
                    let _ = fs::remove_file(destino);
                    ultimo = e;
                }
            }
        }
        Err(ultimo)
    }

    fn baja(&self, url: &str, destino: &Path, bytes: u64, sha256: &str) -> Result<(), Fallo> {
        if let Some(c) = destino.parent() {
            fs::create_dir_all(c)?;
        }
        // Uno de más: así se nota si el archivo es más largo de lo dicho.
        let mut de = self.lector(url, bytes + 1)?;
        let (mut f, mut h, mut n, mut b) = (fs::File::create(destino)?, Sha256::new(), 0u64, [0u8; 64 * 1024]);
        loop {
            let l = de.read(&mut b).map_err(|e| Fallo::Red(e.to_string()))?;
            if l == 0 {
                break;
            }
            n += l as u64;
            if n > bytes {
                return Err(Fallo::Grande);
            }
            h.update(&b[..l]);
            f.write_all(&b[..l])?;
        }
        if n != bytes || hex(h.finalize().as_slice()) != sha256 {
            return Err(Fallo::Huella);
        }
        f.sync_all()?;
        Ok(())
    }
}
