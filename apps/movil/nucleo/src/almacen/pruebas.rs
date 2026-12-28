use std::{
    io::{Cursor, Read, Write},
    net::TcpListener,
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
};

use flate2::{Compression, write::GzEncoder};

use super::*;
use crate::{
    actualiza::{Actualizador, Ajustes},
    manifiesto,
    paquete::{LIMITES, Limites, descomprime},
};

struct Carpeta(PathBuf);

impl Carpeta {
    fn nueva() -> Self {
        static N: AtomicUsize = AtomicUsize::new(0);
        let r = std::env::temp_dir().join(format!("electsun-{}-{}", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
        let _ = fs::remove_dir_all(&r);
        fs::create_dir_all(&r).unwrap();
        Carpeta(r)
    }
}

impl Drop for Carpeta {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn gz(b: &[u8]) -> Vec<u8> {
    let mut g = GzEncoder::new(Vec::new(), Compression::fast());
    g.write_all(b).unwrap();
    g.finish().unwrap()
}

/// Un tar con entradas escritas a mano: así caben nombres que la biblioteca no dejaría poner.
fn tar_de(entradas: &[(&str, tar::EntryType, &[u8], &str)]) -> Vec<u8> {
    let mut t = tar::Builder::new(Vec::new());
    for (nombre, tipo, datos, enlace) in entradas {
        let mut h = tar::Header::new_gnu();
        h.as_old_mut().name[..nombre.len()].copy_from_slice(nombre.as_bytes());
        h.as_old_mut().linkname[..enlace.len()].copy_from_slice(enlace.as_bytes());
        h.set_entry_type(*tipo);
        h.set_size(datos.len() as u64);
        h.set_mode(0o644);
        h.set_cksum();
        t.append(&h, *datos).unwrap();
    }
    t.into_inner().unwrap()
}

fn bueno(texto: &str) -> Vec<u8> {
    let f = tar::EntryType::Regular;
    gz(&tar_de(&[
        ("./", tar::EntryType::Directory, b"", ""),
        ("./index.html", f, texto.as_bytes(), ""),
        ("./assets/a.js", f, b"1", ""),
        ("./assets/b.css", f, b"2", ""),
    ]))
}

fn manifiesto_de(numero: u64, paquete: &[u8]) -> Pantallas {
    Pantallas {
        tipo: "pantallas".into(),
        canal: "pruebas".into(),
        numero,
        capa: 1,
        version: format!("v{numero}"),
        archivo: format!("pantallas-{numero}.tar.gz"),
        bytes: paquete.len() as u64,
        sha256: hex(&Sha256::digest(paquete)),
        ligeros: vec![],
    }
}

/// Deja el paquete bajado y lo pone a prueba.
fn pon(a: &Almacen, numero: u64, sirviendo: Option<u64>) -> Result<(), Fallo> {
    let p = bueno(&format!("pantallas {numero}"));
    let m = manifiesto_de(numero, &p);
    fs::create_dir_all(a.raiz()).unwrap();
    fs::write(a.bajada(&m), &p).unwrap();
    a.coloca(&m, &a.bajada(&m), sirviendo)
}

fn texto(e: &Eleccion) -> String {
    e.carpeta.as_ref().map_or_else(|| "apk".into(), |c| fs::read_to_string(c.join("index.html")).unwrap())
}

fn carpetas(a: &Almacen) -> Vec<String> {
    let mut v: Vec<String> = fs::read_dir(a.raiz()).unwrap().map(|f| f.unwrap().file_name().into_string().unwrap()).collect();
    v.sort();
    v
}

// ── A prueba, confirmar y volver atrás ─────────────────────────────────────

#[test]
fn entra_a_prueba_y_con_listo_se_queda() {
    let c = Carpeta::nueva();
    let a = Almacen::nuevo(c.0.join("p"), 1, 10, String::new());
    assert_eq!(texto(&a.arranca()), "apk");
    pon(&a, 11, None).unwrap();
    assert_eq!(a.pendiente().map(|p| p.numero), Some(11));
    let e = a.arranca();
    assert!(e.prueba);
    assert_eq!(texto(&e), "pantallas 11");
    assert!(a.confirma(11).unwrap());
    let e = a.arranca();
    assert!(!e.prueba);
    assert_eq!(texto(&e), "pantallas 11");
    // Repetir «listo» no hace nada.
    assert!(!a.confirma(11).unwrap());
}

#[test]
fn sin_listo_vuelve_el_de_antes_y_no_se_reintenta() {
    let c = Carpeta::nueva();
    let a = Almacen::nuevo(c.0.join("p"), 1, 10, String::new());
    pon(&a, 11, None).unwrap();
    a.arranca();
    a.confirma(11).unwrap();
    pon(&a, 12, Some(11)).unwrap();
    assert_eq!(texto(&a.arranca()), "pantallas 12");
    // No dijo «listo»: al abrir otra vez, el 11.
    let e = a.arranca();
    assert_eq!(texto(&e), "pantallas 11");
    assert!(!e.prueba);
    assert_eq!(a.admite(&manifiesto_de(12, b"x")), Err(Fallo::Vieja));
    assert_eq!(carpetas(&a), ["estado.json", "p11"]);
    // Uno nuevo sí entra.
    pon(&a, 13, Some(11)).unwrap();
    assert_eq!(texto(&a.arranca()), "pantallas 13");
}

#[test]
fn sin_listo_y_sin_ninguno_antes_vuelve_el_del_apk() {
    let c = Carpeta::nueva();
    let a = Almacen::nuevo(c.0.join("p"), 1, 10, String::new());
    pon(&a, 11, None).unwrap();
    a.arranca();
    assert_eq!(texto(&a.arranca()), "apk");
    assert_eq!(carpetas(&a), ["estado.json"]);
}

#[test]
fn nunca_mas_de_dos_y_mientras_hay_uno_a_prueba_no_entra_otro() {
    let c = Carpeta::nueva();
    let a = Almacen::nuevo(c.0.join("p"), 1, 0, String::new());
    pon(&a, 1, None).unwrap();
    a.arranca();
    a.confirma(1).unwrap();
    pon(&a, 2, Some(1)).unwrap();
    // Bajado y sin probar: uno más nuevo lo sustituye.
    pon(&a, 3, Some(1)).unwrap();
    assert_eq!(carpetas(&a), ["estado.json", "p1", "p3"]);
    a.arranca();
    assert_eq!(pon(&a, 4, Some(3)), Err(Fallo::EnPrueba));
    a.confirma(3).unwrap();
    assert_eq!(carpetas(&a), ["estado.json", "p3"]);
}

#[test]
fn solo_sube_y_solo_de_su_capa() {
    let c = Carpeta::nueva();
    let a = Almacen::nuevo(c.0.join("p"), 1, 10, String::new());
    assert_eq!(a.admite(&manifiesto_de(10, b"x")), Err(Fallo::Vieja), "lo del APK ya es eso");
    assert_eq!(a.admite(&manifiesto_de(9, b"x")), Err(Fallo::Vieja));
    let mut m = manifiesto_de(11, b"x");
    m.capa = 2;
    assert_eq!(a.admite(&m), Err(Fallo::Capa));
    pon(&a, 20, None).unwrap();
    assert_eq!(a.admite(&manifiesto_de(19, b"x")), Err(Fallo::Vieja));
    assert_eq!(a.admite(&manifiesto_de(20, b"x")), Err(Fallo::Vieja));
}

#[test]
fn un_apk_mas_nuevo_o_de_otra_capa_deja_lo_bajado() {
    let c = Carpeta::nueva();
    let raiz = c.0.join("p");
    let a = Almacen::nuevo(raiz.clone(), 1, 10, String::new());
    pon(&a, 11, None).unwrap();
    a.arranca();
    a.confirma(11).unwrap();
    let e = Almacen::nuevo(raiz.clone(), 1, 12, String::new()).arranca();
    assert_eq!(e, Eleccion::default());
    assert_eq!(carpetas(&a), ["estado.json"]);
    // Lo que ya se vio sigue sin poder volver.
    assert_eq!(Almacen::nuevo(raiz.clone(), 1, 5, String::new()).admite(&manifiesto_de(11, b"x")), Err(Fallo::Vieja));
    pon(&a, 13, None).unwrap();
    assert_eq!(Almacen::nuevo(raiz, 2, 10, String::new()).arranca(), Eleccion::default());
}

#[test]
fn con_la_carpeta_rota_vale_lo_del_apk() {
    let c = Carpeta::nueva();
    let a = Almacen::nuevo(c.0.join("p"), 1, 0, String::new());
    pon(&a, 1, None).unwrap();
    a.arranca();
    a.confirma(1).unwrap();
    fs::remove_file(a.carpeta(1).join("index.html")).unwrap();
    assert_eq!(a.arranca(), Eleccion::default());
    fs::write(a.raiz().join("estado.json"), "{roto").unwrap();
    assert_eq!(a.arranca(), Eleccion::default());
}

#[test]
fn la_huella_que_no_cuadra_no_entra() {
    let c = Carpeta::nueva();
    let a = Almacen::nuevo(c.0.join("p"), 1, 0, String::new());
    let p = bueno("x");
    let m = manifiesto_de(1, &p);
    fs::create_dir_all(a.raiz()).unwrap();
    fs::write(a.bajada(&m), &p[..p.len() - 1]).unwrap();
    assert_eq!(a.coloca(&m, &a.bajada(&m), None), Err(Fallo::Huella));
    assert!(!a.bajada(&m).exists());
    assert_eq!(a.arranca(), Eleccion::default());
}

// ── Cortar en cada paso ────────────────────────────────────────────────────

/// Con el 1 confirmado se pone el 2, se abre y dice «listo», apagando el teléfono en el paso `n`. Devuelve si llegó al final.
fn cortando(n: u32) -> bool {
    let c = Carpeta::nueva();
    let a = Almacen::nuevo(c.0.join("p"), 1, 0, String::new());
    pon(&a, 1, None).unwrap();
    a.arranca();
    a.confirma(1).unwrap();
    a.corte.set(Some(n));
    let puesto = pon(&a, 2, Some(1));
    let abierto = puesto.is_ok().then(|| a.arranca());
    let confirmado = abierto.as_ref().is_some_and(|e| e.prueba).then(|| a.confirma(2));
    let entero = matches!(confirmado, Some(Ok(true))) && a.corte.get().is_some_and(|q| q > 0);
    a.corte.set(None);

    // Se vuelve a encender: hay unas pantallas enteras, el 1 o el 2.
    let e = a.arranca();
    let t = texto(&e);
    assert!(t == "pantallas 1" || t == "pantallas 2", "paso {n}: {t}");
    assert!(e.carpeta.as_ref().unwrap().join("assets/a.js").is_file(), "paso {n}");
    assert!(carpetas(&a).iter().all(|f| !f.contains("tmp") && !f.starts_with("bajando")), "paso {n}: {:?}", carpetas(&a));
    assert!(carpetas(&a).len() <= 3, "paso {n}: {:?}", carpetas(&a));
    // Si se quedó a prueba, con su «listo» se confirma; y después siempre se puede poner otro.
    if e.prueba {
        a.confirma(e.paquete.unwrap().numero).unwrap();
    }
    pon(&a, 3, e_numero(&a)).unwrap_or_else(|f| panic!("paso {n}: {f}"));
    assert_eq!(texto(&a.arranca()), "pantallas 3", "paso {n}");
    entero
}

fn e_numero(a: &Almacen) -> Option<u64> {
    a.lee().activo.map(|p| p.numero)
}

#[test]
fn un_corte_en_cualquier_paso_no_la_deja_rota() {
    let mut n = 0;
    while !cortando(n) {
        n += 1;
        assert!(n < 200, "no termina");
    }
    assert!(n > 12, "se cortó en pocos sitios: {n}");
}

// ── Descomprimir sin salirse ───────────────────────────────────────────────

fn abre(b: &[u8], l: Limites) -> Result<(), Fallo> {
    let c = Carpeta::nueva();
    let f = c.0.join("p.tar.gz");
    fs::write(&f, b).unwrap();
    let r = descomprime(&f, &c.0.join("dentro/x"), l, &mut || Ok(()));
    let r = match r {
        Err(Fallo::Disco(_)) => {
            fs::create_dir_all(c.0.join("dentro")).unwrap();
            descomprime(&f, &c.0.join("dentro/x"), l, &mut || Ok(()))
        }
        otro => otro,
    };
    // Pase lo que pase, nada fuera de la carpeta.
    let fuera: Vec<_> = fs::read_dir(&c.0).unwrap().map(|f| f.unwrap().file_name()).collect();
    assert!(fuera.iter().all(|f| f == "dentro" || f == "p.tar.gz"), "{fuera:?}");
    let dentro: Vec<_> = fs::read_dir(c.0.join("dentro")).map(|l| l.map(|f| f.unwrap().file_name()).collect()).unwrap_or_default();
    assert!(dentro.iter().all(|f| f == "x"), "{dentro:?}");
    r
}

#[test]
fn no_se_sale_ni_con_enlaces_ni_con_bombas() {
    use tar::EntryType as T;
    let ok = ("index.html", T::Regular, b"a".as_slice(), "");
    let con = |x| gz(&tar_de(&[ok, x]));
    assert_eq!(abre(&con(("b.js", T::Regular, b"b", "")), LIMITES), Ok(()));
    for mala in [
        ("../fuera", T::Regular, b"b".as_slice(), ""),
        ("a/../../fuera", T::Regular, b"b", ""),
        ("/etc/fuera", T::Regular, b"b", ""),
        ("s", T::Symlink, b"", "/etc/passwd"),
        ("s", T::Symlink, b"", ".."),
        ("h", T::Link, b"", "index.html"),
        ("d", T::Char, b"", ""),
        ("f", T::Fifo, b"", ""),
        ("index.html", T::Regular, b"otra", ""),
        ("a\\..\\b", T::Regular, b"b", ""),
    ] {
        assert!(matches!(abre(&con(mala), LIMITES), Err(Fallo::Paquete(_))), "{mala:?}");
    }
    assert_eq!(abre(&gz(&tar_de(&[("otro.html", T::Regular, b"a", "")])), LIMITES), Err(Fallo::Paquete("sin index.html")));

    // Bombas: poco comprimido, mucho dentro.
    let ceros = vec![0u8; 4 * 1024 * 1024];
    let l = Limites { total: 1024 * 1024, uno: 512 * 1024, entradas: 10 };
    let bomba = con(("grande", T::Regular, &ceros[..], ""));
    assert!(bomba.len() < 64 * 1024);
    assert!(matches!(abre(&bomba, l), Err(Fallo::Paquete(_))));
    let tres = vec![0u8; 400 * 1024];
    let suma = gz(&tar_de(&[ok, ("a", T::Regular, &tres, ""), ("b", T::Regular, &tres, ""), ("c", T::Regular, &tres, "")]));
    assert!(matches!(abre(&suma, l), Err(Fallo::Paquete(_))));
    let muchos: Vec<String> = (0..20).map(|i| format!("m{i}")).collect();
    let mut v = vec![ok];
    v.extend(muchos.iter().map(|n| (n.as_str(), T::Regular, b"".as_slice(), "")));
    assert_eq!(abre(&gz(&tar_de(&v)), l), Err(Fallo::Paquete("demasiados archivos")));

    // Cortado o que no es un paquete.
    let entero = bueno("x");
    for n in [0, 10, entero.len() / 2, entero.len() - 4] {
        assert!(matches!(abre(&entero[..n], LIMITES), Err(Fallo::Paquete(_))), "{n}");
    }
    assert!(matches!(abre(b"no es gzip", LIMITES), Err(Fallo::Paquete(_))));
}

// ── La firma y el manifiesto ───────────────────────────────────────────────

struct Firmante {
    par: minisign::KeyPair,
}

impl Firmante {
    fn nuevo() -> Self {
        Firmante { par: minisign::KeyPair::generate_unencrypted_keypair(minisign::KeyAlgorithm::Ed25519).unwrap() }
    }
    fn clave(&self) -> String {
        self.par.pk.to_base64()
    }
    fn firma(&self, datos: &[u8]) -> String {
        minisign::sign(Some(&self.par.pk), &self.par.sk, Cursor::new(datos), Some("electsun"), None).unwrap().into_string()
    }
}

#[test]
fn sin_firma_o_con_otra_no_entra() {
    let (f, otro) = (Firmante::nuevo(), Firmante::nuevo());
    let datos = serde_json::to_vec(&manifiesto_de(5, b"x")).unwrap();
    let lee = |d: &[u8], s: &str, canal: &str| manifiesto::pantallas(&f.clave(), d, s, canal).map(|m| m.numero);
    let firma = f.firma(&datos);
    assert_eq!(lee(&datos, &firma, "pruebas"), Ok(5));
    assert_eq!(lee(&datos, "", "pruebas"), Err(Fallo::Firma));
    assert_eq!(lee(&datos, &otro.firma(&datos), "pruebas"), Err(Fallo::Firma));
    let cambiado = String::from_utf8(datos.clone()).unwrap().replace("\"numero\":5", "\"numero\":9");
    assert_eq!(lee(cambiado.as_bytes(), &firma, "pruebas"), Err(Fallo::Firma));
    assert_eq!(lee(&datos, &firma, "estable"), Err(Fallo::Canal));
    assert_eq!(manifiesto::pantallas("", &datos, &firma, "pruebas").unwrap_err(), Fallo::SinClave);
    // El manifiesto del APK no vale por el de pantallas, ni al revés.
    assert_eq!(manifiesto::apk(&f.clave(), &datos, &firma, "pruebas").unwrap_err(), Fallo::Formato);
    for (de, a) in [("pantallas-5.tar.gz", "../x"), ("\"bytes\":1", "\"bytes\":999999999999")] {
        let mal = String::from_utf8(datos.clone()).unwrap().replace(de, a);
        assert!(lee(mal.as_bytes(), &f.firma(mal.as_bytes()), "pruebas").is_err(), "{a}");
    }
}

// ── De punta a punta contra un servidor ────────────────────────────────────

/// Sirve lo que hay en `carpeta`, hasta que acaba la prueba.
fn servidor(carpeta: PathBuf) -> (String, Arc<AtomicUsize>) {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/movil", l.local_addr().unwrap());
    let visitas = Arc::new(AtomicUsize::new(0));
    let cuenta = visitas.clone();
    std::thread::spawn(move || {
        for s in l.incoming() {
            let Ok(mut s) = s else { continue };
            let mut b = [0u8; 2048];
            let n = s.read(&mut b).unwrap_or(0);
            cuenta.fetch_add(1, Ordering::Relaxed);
            let pedido = String::from_utf8_lossy(&b[..n]);
            let nombre = pedido.split_whitespace().nth(1).unwrap_or("").trim_start_matches("/movil/").to_owned();
            let cuerpo = fs::read(carpeta.join(Path::new(&nombre)));
            let (estado, cuerpo) = match cuerpo {
                Ok(c) => ("200 OK", c),
                Err(_) => ("404 Not Found", Vec::new()),
            };
            let _ = write!(s, "HTTP/1.1 {estado}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n", cuerpo.len());
            let _ = s.write_all(&cuerpo);
        }
    });
    (url, visitas)
}

fn publica(en: &Path, f: &Firmante, numero: u64, paquete: &[u8]) {
    let m = manifiesto_de(numero, paquete);
    let datos = serde_json::to_vec(&m).unwrap();
    fs::write(en.join(&m.archivo), paquete).unwrap();
    fs::write(en.join("pruebas-pantallas-1.json"), &datos).unwrap();
    fs::write(en.join("pruebas-pantallas-1.json.minisig"), f.firma(&datos)).unwrap();
}

fn ajustes(f: &Firmante, bases: Vec<String>) -> Ajustes {
    Ajustes { clave: f.clave(), canal: "pruebas".into(), bases, solo_https: false, capa: 1, base: String::new() }
}

#[test]
fn baja_comprueba_y_pone_a_prueba() {
    let (web, c) = (Carpeta::nueva(), Carpeta::nueva());
    let f = Firmante::nuevo();
    let (url, _) = servidor(web.0.clone());
    publica(&web.0, &f, 7, &bueno("siete"));
    let a = Actualizador::nuevo(ajustes(&f, vec![url.clone()]), c.0.join("p"), 1);
    let h = a.mira_pantallas().unwrap().unwrap();
    a.trae_pantallas(&h, None).unwrap();
    assert_eq!(texto(&a.arranca()), "siete");
    a.almacen().confirma(7).unwrap();
    // El mismo otra vez ya no es nuevo.
    assert!(a.mira_pantallas().unwrap().is_none());
    // Uno más viejo con su firma buena, tampoco.
    publica(&web.0, &f, 6, &bueno("seis"));
    assert!(a.mira_pantallas().unwrap().is_none());
    // Con la firma de otro, no.
    publica(&web.0, &Firmante::nuevo(), 8, &bueno("ocho"));
    assert_eq!(a.mira_pantallas().map(|_| ()), Err(Fallo::Firma));
    // Sin firma, tampoco.
    publica(&web.0, &f, 8, &bueno("ocho"));
    fs::remove_file(web.0.join("pruebas-pantallas-1.json.minisig")).unwrap();
    assert!(matches!(a.mira_pantallas(), Err(Fallo::Red(_))));
}

#[test]
fn cada_capa_pide_su_manifiesto() {
    let (web, f) = (Carpeta::nueva(), Firmante::nuevo());
    let (url, _) = servidor(web.0.clone());
    for (capa, numero, que) in [(2, 20, "dos"), (3, 30, "tres")] {
        let paquete = bueno(que);
        let m = Pantallas { capa, ..manifiesto_de(numero, &paquete) };
        let datos = serde_json::to_vec(&m).unwrap();
        fs::write(web.0.join(&m.archivo), &paquete).unwrap();
        fs::write(web.0.join(format!("pruebas-pantallas-{capa}.json")), &datos).unwrap();
        fs::write(web.0.join(format!("pruebas-pantallas-{capa}.json.minisig")), f.firma(&datos)).unwrap();
    }
    for (capa, que) in [(2, "dos"), (3, "tres")] {
        let c = Carpeta::nueva();
        let a = Actualizador::nuevo(Ajustes { capa, ..ajustes(&f, vec![url.clone()]) }, c.0.join("p"), 1);
        a.trae_pantallas(&a.mira_pantallas().unwrap().unwrap(), None).unwrap();
        assert_eq!(texto(&a.arranca()), que);
    }
    // Si bajo el nombre de una llega el de otra, no entra.
    for x in ["", ".minisig"] {
        fs::copy(web.0.join(format!("pruebas-pantallas-3.json{x}")), web.0.join(format!("pruebas-pantallas-2.json{x}"))).unwrap();
    }
    let c = Carpeta::nueva();
    let a = Actualizador::nuevo(Ajustes { capa: 2, ..ajustes(&f, vec![url]) }, c.0.join("p"), 1);
    assert!(a.mira_pantallas().unwrap().is_none());
}

/// Publica `numero` entero y sin dibujos para el APK que lleva `base`.
fn publica_ligero(en: &Path, f: &Firmante, numero: u64, base: &str) {
    let (entero, ligero) = (bueno("entero"), bueno("ligero"));
    let mut m = manifiesto_de(numero, &entero);
    let l = manifiesto_de(numero, &ligero);
    let archivo = manifiesto::Archivo { archivo: format!("ligero-{numero}.tar.gz"), bytes: l.bytes, sha256: l.sha256 };
    fs::write(en.join(&m.archivo), &entero).unwrap();
    fs::write(en.join(&archivo.archivo), &ligero).unwrap();
    m.ligeros = vec![manifiesto::Ligero { base: base.into(), archivo }];
    let datos = serde_json::to_vec(&m).unwrap();
    fs::write(en.join("pruebas-pantallas-1.json"), &datos).unwrap();
    fs::write(en.join("pruebas-pantallas-1.json.minisig"), f.firma(&datos)).unwrap();
}

#[test]
fn quien_ya_tiene_los_dibujos_baja_el_ligero_y_los_demas_el_entero() {
    let f = Firmante::nuevo();
    let (mia, otra) = ("a".repeat(64), "b".repeat(64));
    for (llevo, texto_, ligero) in [(mia.as_str(), "ligero", true), (otra.as_str(), "entero", false), ("", "entero", false)] {
        let (web, c) = (Carpeta::nueva(), Carpeta::nueva());
        let (url, _) = servidor(web.0.clone());
        publica_ligero(&web.0, &f, 7, &mia);
        let a = Actualizador::nuevo(Ajustes { base: llevo.into(), ..ajustes(&f, vec![url]) }, c.0.join("p"), 1);
        a.trae_pantallas(&a.mira_pantallas().unwrap().unwrap(), None).unwrap();
        let e = a.arranca();
        assert_eq!(texto(&e), texto_);
        assert_eq!(e.paquete.unwrap().base.is_some(), ligero);
    }
    // Una base que no es una huella no pasa, aunque venga firmada.
    let (web, c) = (Carpeta::nueva(), Carpeta::nueva());
    let (url, _) = servidor(web.0.clone());
    publica_ligero(&web.0, &f, 7, "../x");
    let a = Actualizador::nuevo(ajustes(&f, vec![url]), c.0.join("p"), 1);
    assert_eq!(a.mira_pantallas().map(|_| ()), Err(Fallo::Formato));
}

#[test]
fn un_ligero_deja_de_valer_si_cambian_los_dibujos_del_apk() {
    let c = Carpeta::nueva();
    let (mia, otra) = ("a".repeat(64), "b".repeat(64));
    let con = |base: &str| Almacen::nuevo(c.0.join("p"), 1, 0, base.into());
    let p = bueno("ligero");
    let mut m = manifiesto_de(7, b"el entero");
    let l = manifiesto_de(7, &p);
    m.ligeros = vec![manifiesto::Ligero { base: mia.clone(), archivo: manifiesto::Archivo { archivo: l.archivo, bytes: l.bytes, sha256: l.sha256 } }];
    let a = con(&mia);
    fs::create_dir_all(a.raiz()).unwrap();
    fs::write(a.bajada(&m), &p).unwrap();
    a.coloca(&m, &a.bajada(&m), None).unwrap();
    assert_eq!(texto(&a.arranca()), "ligero");
    a.confirma(7).unwrap();
    // Otro APK con los mismos dibujos lo sigue usando; con otros, no: vuelven las suyas.
    assert_eq!(texto(&con(&mia).arranca()), "ligero");
    assert_eq!(con(&otra).arranca(), Eleccion::default());
}

#[test]
fn lo_cortado_o_cambiado_en_el_camino_no_entra() {
    let (web, c) = (Carpeta::nueva(), Carpeta::nueva());
    let f = Firmante::nuevo();
    let (url, _) = servidor(web.0.clone());
    let p = bueno("siete");
    publica(&web.0, &f, 7, &p);
    let a = Actualizador::nuevo(ajustes(&f, vec![url]), c.0.join("p"), 1);
    let h = a.mira_pantallas().unwrap().unwrap();
    let archivo = web.0.join("pantallas-7.tar.gz");
    let mut otro = p.clone();
    otro[20] ^= 1;
    for (mal, esperado) in [(p[..p.len() / 2].to_vec(), Fallo::Huella), ([p.clone(), vec![0]].concat(), Fallo::Grande), (otro, Fallo::Huella)] {
        fs::write(&archivo, mal).unwrap();
        let r = a.trae_pantallas(&h, None).unwrap_err();
        assert!(r == esperado || matches!(r, Fallo::Red(_)), "{r:?}");
        assert_eq!(a.arranca(), Eleccion::default());
    }
    // Con el archivo bueno, el mismo entra: un corte no lo quema.
    fs::write(&archivo, &p).unwrap();
    a.trae_pantallas(&h, None).unwrap();
    assert_eq!(texto(&a.arranca()), "siete");
}

#[test]
fn si_el_servidor_no_contesta_o_no_firma_vale_el_repuesto() {
    let (mal, web, c) = (Carpeta::nueva(), Carpeta::nueva(), Carpeta::nueva());
    let f = Firmante::nuevo();
    let (roto, _) = servidor(mal.0.clone());
    let (url, visitas) = servidor(web.0.clone());
    publica(&mal.0, &Firmante::nuevo(), 9, &bueno("de otro"));
    publica(&web.0, &f, 7, &bueno("siete"));
    for primera in ["http://127.0.0.1:1/movil".to_string(), roto] {
        let a = Actualizador::nuevo(ajustes(&f, vec![primera, url.clone()]), c.0.join("p"), 1);
        let h = a.mira_pantallas().unwrap().unwrap();
        a.trae_pantallas(&h, None).unwrap();
        assert_eq!(texto(&a.arranca()), "siete");
        fs::remove_dir_all(c.0.join("p")).unwrap();
    }
    assert!(visitas.load(Ordering::Relaxed) >= 6);
}

#[test]
fn fuera_de_la_depuracion_nada_en_claro() {
    let c = Carpeta::nueva();
    let f = Firmante::nuevo();
    let (url, visitas) = servidor(c.0.clone());
    let mut aj = ajustes(&f, vec![url]);
    aj.solo_https = true;
    assert!(matches!(Actualizador::nuevo(aj, c.0.join("p"), 1).mira_pantallas(), Err(Fallo::Red(_))));
    assert_eq!(visitas.load(Ordering::Relaxed), 0);
}

#[test]
fn el_apk_solo_si_sube_y_hay_de_su_arquitectura() {
    let (web, c) = (Carpeta::nueva(), Carpeta::nueva());
    let f = Firmante::nuevo();
    let (url, _) = servidor(web.0.clone());
    let apk = b"apk de mentira";
    let m = manifiesto::Apk {
        tipo: "apk".into(),
        canal: "pruebas".into(),
        numero: 1002,
        capa: 1,
        version: "0.1.2".into(),
        apks: [("x86_64".to_string(), manifiesto::Archivo { archivo: "e.apk".into(), bytes: apk.len() as u64, sha256: hex(&Sha256::digest(apk)) })].into(),
    };
    let datos = serde_json::to_vec(&m).unwrap();
    fs::write(web.0.join("e.apk"), apk).unwrap();
    fs::write(web.0.join("pruebas-apk.json"), &datos).unwrap();
    fs::write(web.0.join("pruebas-apk.json.minisig"), f.firma(&datos)).unwrap();
    let a = Actualizador::nuevo(ajustes(&f, vec![url]), c.0.join("p"), 1);
    let x86 = vec!["x86_64".to_string()];
    assert!(a.mira_apk(1002, &x86).unwrap().is_none());
    assert!(a.mira_apk(1001, &["armeabi-v7a".to_string()]).unwrap().is_none());
    let (h, archivo) = a.mira_apk(1001, &x86).unwrap().unwrap();
    let ruta = a.trae_apk(&h, &archivo, c.0.join("apk")).unwrap();
    assert_eq!(fs::read(ruta).unwrap(), apk);
}

// ── Sin la app delante ─────────────────────────────────────────────────────

#[test]
fn en_segundo_plano_solo_valen_las_confirmadas_y_no_se_borran_mientras_se_usan() {
    let c = Carpeta::nueva();
    let a = Almacen::nuevo(c.0.join("p"), 1, 10, String::new());
    assert!(a.confirmado().carpeta().is_none(), "sin nada bajado, las del APK");
    pon(&a, 11, None).unwrap();
    assert!(a.confirmado().carpeta().is_none(), "bajadas y sin abrir");
    a.arranca();
    assert!(a.confirmado().carpeta().is_none(), "a prueba");
    assert!(a.confirma(11).unwrap());
    let usa = a.confirmado();
    let de = usa.carpeta().unwrap().to_owned();
    assert!(de.ends_with("p11"));
    // La app se abre, prueba otras y las confirma: las de antes siguen mientras alguien las lee.
    pon(&a, 12, None).unwrap();
    a.arranca();
    assert_eq!(a.confirmado().carpeta(), Some(de.as_path()));
    assert!(a.confirma(12).unwrap());
    assert!(de.join("index.html").is_file());
    drop(usa);
    a.arranca();
    assert!(!de.exists());
    // Y no apunta intentos: eso es de la app.
    assert!(a.confirmado().carpeta().unwrap().ends_with("p12"));
}

#[test]
fn en_segundo_plano_solo_se_da_la_pagina_de_subir() {
    for si in ["/subir.html", "/assets/subir-Ab12.js"] {
        assert!(es_de_subir(si), "{si}");
    }
    for no in ["/index.html", "/", "", "/assets/", "/assets/a.css", "/assets/../index.js", "/assets/x/y.js", "/escenas/casa.json", "subir.html"] {
        assert!(!es_de_subir(no), "{no}");
    }
}
