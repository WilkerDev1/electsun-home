//! Lo de la app que no depende de Android ni de Tauri, sobre todo las actualizaciones: se prueba en cualquier máquina.
//!
//! Nada entra sin la firma de la clave que lleva el binario. Lo que se baja se comprueba entero antes de usarlo, y un
//! paquete nuevo arranca a prueba: si las pantallas no dicen «listo», al abrir otra vez vuelve el de antes.

pub mod actualiza;
pub mod almacen;
pub mod archivos;
pub mod avisos;
pub mod enlace;
pub mod manifiesto;
pub mod paquete;
pub mod red;
pub mod reloj;

use std::fmt;

/// Por qué no se pudo. El texto va a los registros; a las pantallas llega la clave corta de `codigo`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Fallo {
    /// No hay clave pública en el binario: no se acepta nada.
    SinClave,
    Firma,
    Formato,
    Canal,
    /// Su número no sube.
    Vieja,
    /// Pide un binario de otra `capa`.
    Capa,
    Grande,
    Huella,
    Paquete(&'static str),
    /// Hay un paquete arrancando a prueba: hasta que se confirme no se pone otro.
    EnPrueba,
    Red(String),
    Disco(String),
    /// Solo en las pruebas: se cortó a propósito.
    Corte,
}

impl Fallo {
    pub fn codigo(&self) -> &'static str {
        match self {
            Fallo::SinClave => "sin_clave",
            Fallo::Firma => "firma",
            Fallo::Formato => "formato",
            Fallo::Canal => "canal",
            Fallo::Vieja => "vieja",
            Fallo::Capa => "capa",
            Fallo::Grande => "grande",
            Fallo::Huella => "huella",
            Fallo::Paquete(_) => "paquete",
            Fallo::EnPrueba => "en_prueba",
            Fallo::Red(_) => "red",
            Fallo::Disco(_) => "disco",
            Fallo::Corte => "corte",
        }
    }
}

impl fmt::Display for Fallo {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Fallo::Paquete(q) => write!(f, "paquete mal hecho: {q}"),
            Fallo::Red(q) => write!(f, "red: {q}"),
            Fallo::Disco(q) => write!(f, "disco: {q}"),
            otro => f.write_str(otro.codigo()),
        }
    }
}

impl std::error::Error for Fallo {}

impl From<std::io::Error> for Fallo {
    fn from(e: std::io::Error) -> Self {
        Fallo::Disco(e.to_string())
    }
}
