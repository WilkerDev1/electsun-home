//! Lo que firma y empaqueta `scripts/movil-publica.ts` es lo que la app acepta. La clave era de usar y tirar.
//! Se rehace con el guion si cambia el formato.

use electsun_nucleo::{almacen::Almacen, manifiesto};

#[test]
fn entra_lo_publicado_por_el_guion() {
    let en = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/firmado");
    let lee = |n: &str| std::fs::read(format!("{en}/{n}")).unwrap();
    let texto = |n: &str| String::from_utf8(lee(n)).unwrap();
    let m = manifiesto::pantallas(&texto("clave.pub"), &lee("pruebas-pantallas.json"), &texto("pruebas-pantallas.json.minisig"), "pruebas").unwrap();
    let raiz = std::env::temp_dir().join(format!("electsun-publicado-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&raiz);
    std::fs::create_dir_all(&raiz).unwrap();
    let a = Almacen::nuevo(raiz.clone(), m.capa, 0, String::new());
    std::fs::write(a.bajada(&m), lee(&m.archivo)).unwrap();
    a.coloca(&m, &a.bajada(&m), None).unwrap();
    let e = a.arranca();
    assert_eq!(std::fs::read_to_string(e.carpeta.unwrap().join("index.html")).unwrap(), "<p>hola</p>\n");
    std::fs::remove_dir_all(raiz).unwrap();
}
