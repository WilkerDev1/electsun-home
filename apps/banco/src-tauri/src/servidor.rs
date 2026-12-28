//! El servidor de la app (`apps/banco/src/index.ts`): se arranca con ella y se para con ella. Mientras su entrada siga abierta, vive; al
//! cerrarse, se para solo. Así tampoco queda suelto si la app muere de golpe.
use std::{
    io::{BufRead, BufReader},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    thread::sleep,
    time::{Duration, Instant},
};

/// Lo que dice al arrancar, en una línea.
#[derive(Debug, PartialEq)]
pub enum Dicho {
    Puerto(u16),
    Fallo(String),
}

/// Las líneas que no son suyas se saltan.
pub fn entender(linea: &str) -> Option<Dicho> {
    let x: serde_json::Value = serde_json::from_str(linea).ok()?;
    if let Some(p) = x.get("puerto").and_then(|p| p.as_u64()) {
        return u16::try_from(p).ok().filter(|p| *p > 0).map(Dicho::Puerto);
    }
    x.get("fallo").and_then(|f| f.as_str()).map(|f| Dicho::Fallo(f.to_owned()))
}

pub struct Servidor {
    hijo: Child,
    entrada: Option<ChildStdin>,
}

impl Servidor {
    /// `avisa` recibe lo que diga y, al final, `None`: se acabó.
    pub fn arrancar(node: &Path, guion: &Path, datos: &Path, avisa: impl Fn(Option<Dicho>) + Send + 'static) -> Result<Self, String> {
        let mut orden = Command::new(node);
        orden.args(["--max-semi-space-size=2", "--max-old-space-size=96"]).arg(guion).arg("--de-la-app");
        orden.env("BANCO_DATOS", datos).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::inherit());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            orden.creation_flags(0x0800_0000); // sin ventana de consola
        }
        let mut hijo = orden.spawn().map_err(|e| format!("No se pudo arrancar Node ({}): {e}", node.display()))?;
        let entrada = hijo.stdin.take();
        let salida = hijo.stdout.take().ok_or("Sin salida del servidor")?;
        std::thread::spawn(move || {
            for linea in BufReader::new(salida).lines().map_while(Result::ok) {
                if let Some(d) = entender(&linea) {
                    avisa(Some(d));
                }
            }
            avisa(None);
        });
        Ok(Self { hijo, entrada })
    }

    /// Le cierra la entrada y le da tiempo a guardar. Si no se va, se le echa.
    pub fn parar(&mut self, espera: Duration) {
        drop(self.entrada.take());
        let desde = Instant::now();
        while desde.elapsed() < espera {
            if !matches!(self.hijo.try_wait(), Ok(None)) {
                return;
            }
            sleep(Duration::from_millis(50));
        }
        let _ = self.hijo.kill();
        let _ = self.hijo.wait();
    }
}

/// Node 24 o más nuevo: es el que ejecuta TypeScript tal cual. `ELECTSUN_NODE`, el del PATH o los sitios de costumbre, por ese orden.
pub fn buscar_node() -> Result<PathBuf, String> {
    let nombre = if cfg!(windows) { "node.exe" } else { "node" };
    let path = std::env::var_os("PATH").unwrap_or_default();
    let sitios = std::env::var_os("ELECTSUN_NODE").map(PathBuf::from).into_iter().chain(std::env::split_paths(&path).map(|d| d.join(nombre))).chain(["/usr/local/bin/node", "/usr/bin/node"].map(PathBuf::from));
    sitios.filter(|p| p.is_file()).find(|p| Command::new(p).arg("--version").output().is_ok_and(|o| version(&String::from_utf8_lossy(&o.stdout)) >= 24)).ok_or_else(|| "Hace falta Node 24 o más nuevo.".to_owned())
}

/// «v26.15.0» es 26. Lo que no se entienda, 0.
pub fn version(t: &str) -> u32 {
    t.trim().trim_start_matches('v').split('.').next().and_then(|n| n.parse().ok()).unwrap_or(0)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::sync::mpsc;

    #[test]
    fn entiende_lo_que_dice() {
        assert_eq!(entender(r#"{"puerto":8471}"#), Some(Dicho::Puerto(8471)));
        assert_eq!(entender(r#"{"fallo":"Falta socat"}"#), Some(Dicho::Fallo("Falta socat".into())));
        for nada in ["", "Abre http://…", r#"{"puerto":0}"#, r#"{"puerto":70000}"#, "[1]"] {
            assert_eq!(entender(nada), None, "{nada}");
        }
        assert_eq!((version("v26.15.0\n"), version("v9.1"), version("nada")), (26, 9, 0));
    }

    fn guion(nombre: &str, texto: &str) -> PathBuf {
        let f = std::env::temp_dir().join(format!("electsun-{}-{nombre}.mjs", std::process::id()));
        std::fs::write(&f, texto).unwrap();
        f
    }

    #[test]
    fn se_para_al_cerrarle_la_entrada_y_si_no_se_le_echa() {
        let node = buscar_node().unwrap();
        for (nombre, texto, tope) in [
            ("bueno", "console.log('{\"puerto\":1234}'); process.stdin.resume().on('end', () => process.exit(0))", 5),
            ("terco", "console.log('{\"puerto\":1234}'); setInterval(() => {}, 1000)", 1),
        ] {
            let (di, oye) = mpsc::channel();
            let f = guion(nombre, texto);
            let mut s = Servidor::arrancar(&node, &f, &std::env::temp_dir(), move |d| { let _ = di.send(d); }).unwrap();
            assert_eq!(oye.recv_timeout(Duration::from_secs(10)).unwrap(), Some(Dicho::Puerto(1234)));
            let desde = Instant::now();
            s.parar(Duration::from_secs(tope));
            assert!(desde.elapsed() < Duration::from_secs(4), "{nombre}");
            assert_eq!(oye.recv_timeout(Duration::from_secs(5)).unwrap(), None);
            let _ = std::fs::remove_file(f);
        }
    }
}
