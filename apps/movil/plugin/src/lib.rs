//! Lo que el binario ofrece a las pantallas (`capa` 2) y las dos capas de actualización.

use std::{
    sync::{Arc, Mutex, PoisonError},
    thread,
    time::Duration,
};

use base64::{Engine, engine::general_purpose::STANDARD};
use electsun_nucleo::{
    actualiza::{Actualizador, Ajustes as AjustesNucleo},
    archivos::{Cajon, DURA, MAX_COMPARTIR},
    enlace,
};
use serde::Serialize;
use serde_json::{Value, json};
use tauri::{
    AppHandle, Context, Manager, Runtime, State, Url,
    plugin::{Builder, PluginHandle, TauriPlugin},
    utils::config::Csp,
};

/// A la salida estándar, que en Android va a logcat.
macro_rules! registra {
    ($($t:tt)*) => { println!("electsun: {}", format_args!($($t)*)) };
}

mod pantallas;
mod segundo;

use pantallas::{Pantallas, Sirviendo};
pub use segundo::Paginas;
/// Los avisos, para `Avisos.kt`: también corren sin Tauri ni ventana (`src-tauri/src/segundo.rs`).
pub use electsun_nucleo::avisos;
/// Lo del reloj, para `Reloj.kt`, igual.
pub use electsun_nucleo::reloj;

const PUENTE: &str = include_str!("puente.js");
/// Cada cuánto se mira si hay algo nuevo mientras la app sigue en memoria.
const CADA: Duration = Duration::from_secs(6 * 3600);
const AL_ABRIR: Duration = Duration::from_secs(4);

/// Lo que se decide al compilar.
pub struct Ajustes {
    /// La clave pública minisign. Vacía: no entra nada.
    pub clave: &'static str,
    pub canal: &'static str,
    /// El origen de la API y de `/movil`, sin barra al final.
    pub servidor: &'static str,
    /// Dirección de repuesto de lo publicado. Vacía: ninguna.
    pub repuesto: &'static str,
    pub capa: u32,
    /// El número de las pantallas que van dentro de este APK.
    pub numero: u64,
    /// La huella de los dibujos que van dentro de este APK.
    pub base: &'static str,
    /// Solo en depuración se permite pedir en claro.
    pub depurando: bool,
}

struct Electsun<R: Runtime> {
    actualizador: Arc<Actualizador>,
    sirviendo: Arc<Sirviendo>,
    android: PluginHandle<R>,
    capa: u32,
    version: String,
    /// Una tanda de mirar o instalar cada vez.
    tanda: Arc<Mutex<()>>,
    /// De dónde se bajan los documentos.
    servidor: &'static str,
    depurando: bool,
}

/// Envuelve las pantallas del contexto y devuelve el plugin.
pub fn monta<R: Runtime>(contexto: &mut Context<R>, ajustes: Ajustes) -> TauriPlugin<R> {
    let sirviendo = Arc::new(Sirviendo::default());
    // Se cambia el que sirve por uno que envuelve al de antes, que queda de último recurso.
    let hueco: Box<dyn tauri::Assets<R>> = Box::new(Nada);
    let del_apk = contexto.set_assets(hueco);
    contexto.set_assets(Box::new(Pantallas { del_apk, sirviendo: sirviendo.clone() }));
    contexto.config_mut().app.security.csp = Some(Csp::Policy(politica(ajustes.servidor)));

    let guion: &'static str = PUENTE;
    Builder::<R>::new("electsun")
        .js_init_script(guion)
        .invoke_handler(tauri::generate_handler![
            capa, listo, barras, tema, vibra, atras, bordes, secreto_lee, secreto_guarda, secreto_borra, actualiza_mira, actualiza_instala,
            archivo_abre, archivo_comparte, camara_estado, camara_ajustes, enlace_toma, subida_pendiente, avisos_estado, avisos_pide, avisos_ajustes,
            avisos_mira, reloj_estado, reloj_pon
        ])
        .on_navigation(|webview, url| {
            if de_la_app(url) {
                return true;
            }
            // Lo de fuera (WhatsApp, teléfono, mapas, correo) lo abre el teléfono. Aparte: aquí no se puede esperar a Kotlin.
            let (app, url) = (webview.app_handle().clone(), url.to_string());
            thread::spawn(move || {
                if let Some(e) = app.try_state::<Electsun<R>>() {
                    let _ = e.android.run_mobile_plugin::<Value>("abre", json!({ "url": url }));
                }
            });
            false
        })
        .setup(move |app, api| {
            #[cfg(target_os = "android")]
            let android = api.register_android_plugin("net.electsun.plugin", "ElectsunPlugin")?;
            #[cfg(not(target_os = "android"))]
            let android: PluginHandle<R> = {
                let _ = api;
                return Err("Solo Android.".into());
            };
            let mut bases = vec![format!("{}/movil", ajustes.servidor)];
            if !ajustes.repuesto.is_empty() {
                bases.push(ajustes.repuesto.to_owned());
            }
            let actualizador = Arc::new(Actualizador::nuevo(
                AjustesNucleo {
                    clave: ajustes.clave.to_owned(),
                    canal: ajustes.canal.to_owned(),
                    bases,
                    solo_https: !ajustes.depurando,
                    capa: ajustes.capa,
                    base: ajustes.base.to_owned(),
                },
                app.path().app_data_dir()?.join("pantallas"),
                ajustes.numero,
            ));
            // El APK con el que se actualizó ya no hace falta.
            let _ = std::fs::remove_dir_all(app.path().app_data_dir()?.join("apk"));
            // Antes de que exista la ventana: qué pantallas van.
            let e = actualizador.arranca();
            registra!("pantallas: {:?} (a prueba: {})", e.paquete.as_ref().map(|p| p.numero), e.prueba);
            sirviendo.pon(e);
            app.manage(Electsun {
                actualizador,
                sirviendo: sirviendo.clone(),
                android,
                capa: ajustes.capa,
                version: app.package_info().version.to_string(),
                tanda: Default::default(),
                servidor: ajustes.servidor,
                depurando: ajustes.depurando,
            });
            // Nada bajado sobrevive a cerrar la app.
            cajon(app)?.vacia();
            vigila(app.clone());
            Ok(())
        })
        .build()
}

/// El contexto no deja sacar sus pantallas sin poner otras: esto ocupa el sitio un momento.
struct Nada;
impl<R: Runtime> tauri::Assets<R> for Nada {
    fn get(&self, _: &tauri::utils::assets::AssetKey) -> Option<std::borrow::Cow<'_, [u8]>> {
        None
    }
    fn iter(&self) -> Box<tauri::utils::assets::AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }
    fn csp_hashes(&self, _: &tauri::utils::assets::AssetKey) -> Box<dyn Iterator<Item = tauri::utils::assets::CspHash<'_>> + '_> {
        Box::new(std::iter::empty())
    }
}

/// La política de la app: lo suyo y la API. Va en el binario, así que un paquete de pantallas no la puede abrir.
fn politica(servidor: &str) -> String {
    format!(
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: {servidor}; \
         connect-src 'self' ipc: http://ipc.localhost data: blob: {servidor}; font-src 'self' data:; media-src 'self' blob:; \
         worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    )
}

fn de_la_app(url: &Url) -> bool {
    match url.scheme() {
        "https" => url.host_str() == Some("tauri.localhost") && url.port().is_none(),
        "about" => true,
        _ => false,
    }
}

/// Mira al abrir y de vez en cuando, y baja sin molestar lo que haya. Entra al volver a abrir.
fn vigila<R: Runtime>(app: AppHandle<R>) {
    thread::spawn(move || {
        thread::sleep(AL_ABRIR);
        loop {
            if let Some(e) = app.try_state::<Electsun<R>>() {
                let _uno = e.tanda.lock().unwrap_or_else(PoisonError::into_inner);
                if let Err(f) = baja_pantallas(&e) {
                    registra!("pantallas nuevas: {f}");
                }
            }
            thread::sleep(CADA);
        }
    });
}

fn baja_pantallas<R: Runtime>(e: &Electsun<R>) -> Result<(), electsun_nucleo::Fallo> {
    if let Some(h) = e.actualizador.mira_pantallas()? {
        let m = &h.manifiesto;
        if e.actualizador.almacen().pendiente().is_none_or(|p| p.numero < m.numero) {
            e.actualizador.trae_pantallas(&h, e.sirviendo.eleccion().paquete.map(|p| p.numero))?;
            registra!("bajadas las pantallas {}", h.manifiesto.numero);
        }
    }
    Ok(())
}

fn android<R: Runtime>(e: &Electsun<R>, orden: &str, datos: Value) -> Result<Value, String> {
    e.android.run_mobile_plugin::<Value>(orden, datos).map_err(|f| f.to_string())
}

/// Todo lo que espera a Android o a la red va aparte: el hilo de la interfaz no se para.
async fn aparte<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

async fn en_android<R: Runtime>(app: AppHandle<R>, orden: &'static str, datos: Value) -> Result<Value, String> {
    aparte(move || android(&app.state::<Electsun<R>>(), orden, datos)).await
}

#[derive(Serialize)]
struct Capa {
    capa: u32,
    version: String,
    /// El número de las pantallas bajadas que se están usando; nulo con las del APK.
    paquete: Option<u64>,
    canal: String,
}

#[tauri::command]
fn capa<R: Runtime>(_app: AppHandle<R>, e: State<'_, Electsun<R>>) -> Capa {
    Capa {
        capa: e.capa,
        version: e.version.clone(),
        paquete: e.sirviendo.eleccion().paquete.map(|p| p.numero),
        canal: e.actualizador.canal().to_owned(),
    }
}

#[tauri::command]
fn listo<R: Runtime>(_app: AppHandle<R>, e: State<'_, Electsun<R>>) -> Result<(), String> {
    if let Some(p) = e.sirviendo.eleccion().paquete
        && e.sirviendo.servida()
        && e.actualizador.almacen().confirma(p.numero).map_err(|f| f.to_string())?
    {
        registra!("pantallas {} confirmadas", p.numero);
    }
    Ok(())
}

#[tauri::command]
async fn barras<R: Runtime>(app: AppHandle<R>, fondo: String) -> Result<(), String> {
    if fondo != "claro" && fondo != "oscuro" {
        return Err("fondo".into());
    }
    en_android(app, "barras", json!({ "fondo": fondo })).await.map(drop)
}

/// Con qué tema abre Android la ventana la próxima vez. Lo pide el puente, no las pantallas. Los minutos, del día; -1: no va según la hora.
#[tauri::command]
async fn tema<R: Runtime>(app: AppHandle<R>, noche: bool, amanece: i32, anochece: i32) -> Result<(), String> {
    if (amanece, anochece) != (-1, -1) && !(0 <= amanece && amanece < anochece && anochece < 1440) {
        return Err("horas".into());
    }
    en_android(app, "tema", json!({ "noche": noche, "amanece": amanece, "anochece": anochece })).await.map(drop)
}

#[tauri::command]
async fn vibra<R: Runtime>(app: AppHandle<R>, tipo: String) -> Result<(), String> {
    en_android(app, "vibra", json!({ "tipo": tipo })).await.map(drop)
}

#[tauri::command]
async fn atras<R: Runtime>(app: AppHandle<R>, atiende: bool) -> Result<(), String> {
    en_android(app, "atras", json!({ "atiende": atiende })).await.map(drop)
}

#[tauri::command]
async fn bordes<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    en_android(app, "bordes", json!({})).await
}

/// `dado`, `no` (Android todavía pregunta) o `nunca`.
#[tauri::command]
async fn camara_estado<R: Runtime>(app: AppHandle<R>) -> Result<String, String> {
    let r = en_android(app, "camaraEstado", json!({})).await?;
    r.get("estado").and_then(Value::as_str).map(str::to_owned).ok_or_else(|| "estado".into())
}

#[tauri::command]
async fn camara_ajustes<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    en_android(app, "camaraAjustes", json!({})).await.map(drop)
}

/// La ruta a la que lleva el enlace con el que se abrió o se llamó a la app, si es de nuestro servidor y de una pantalla.
/// Se da una vez. Ni la dirección ni la ruta se registran: pueden llevar un código de un solo uso.
#[tauri::command]
async fn enlace_toma<R: Runtime>(app: AppHandle<R>) -> Result<Option<String>, String> {
    let servidor = app.state::<Electsun<R>>().servidor;
    let r = en_android(app, "enlaceToma", json!({})).await?;
    Ok(r.get("url").and_then(Value::as_str).and_then(|u| enlace::ruta(u, servidor)))
}

/// Queda (o ya no) algo por subir de quien está dentro: con algo, se sube también con la app cerrada, en cuanto haya red.
#[tauri::command]
async fn subida_pendiente<R: Runtime>(app: AppHandle<R>, si: bool) -> Result<(), String> {
    en_android(app, "subidaPendiente", json!({ "si": si })).await.map(drop)
}

/// `{ permiso, canales, despierta }`.
#[tauri::command]
async fn avisos_estado<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    en_android(app, "avisosEstado", json!({})).await
}

/// Pide el permiso de Android 13. Solo cuando lo llaman las pantallas.
#[tauri::command]
async fn avisos_pide<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    en_android(app, "avisosPide", json!({})).await
}

/// Los ajustes de Android de la app, o de uno de sus canales.
#[tauri::command]
async fn avisos_ajustes<R: Runtime>(app: AppHandle<R>, canal: Option<String>) -> Result<(), String> {
    let canal = canal.unwrap_or_default();
    if !canal.is_empty() && !electsun_nucleo::avisos::CANALES.contains(&canal.as_str()) {
        return Err("canal".into());
    }
    en_android(app, "avisosAjustes", json!({ "clave": canal })).await.map(drop)
}

/// Pregunta ya por los avisos.
#[tauri::command]
async fn avisos_mira<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    en_android(app, "avisosMira", json!({})).await.map(drop)
}

/// Los relojes de este teléfono que tienen la app: `[{ id, nombre, conectado, vinculo, quitado }]`.
#[tauri::command]
async fn reloj_estado<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    let r = en_android(app, "relojEstado", json!({})).await?;
    r.get("relojes").cloned().ok_or_else(|| "reloj".into())
}

/// Quita un reloj de este teléfono, o lo vuelve a conectar.
#[tauri::command]
async fn reloj_pon<R: Runtime>(app: AppHandle<R>, id: String, si: bool) -> Result<(), String> {
    en_android(app, "relojPon", json!({ "clave": id, "si": si })).await.map(drop)
}

/// Nombres cortos y valores chicos: es para la sesión, no un almacén.
fn clave_vale(c: &str) -> Result<(), String> {
    (!c.is_empty() && c.len() <= 64 && c.chars().all(|x| x.is_ascii_alphanumeric() || "._-".contains(x))).then_some(()).ok_or_else(|| "clave".into())
}

#[tauri::command]
async fn secreto_lee<R: Runtime>(app: AppHandle<R>, clave: String) -> Result<Option<String>, String> {
    clave_vale(&clave)?;
    let r = en_android(app, "secretoLee", json!({ "clave": clave })).await?;
    Ok(r.get("valor").and_then(Value::as_str).map(str::to_owned))
}

#[tauri::command]
async fn secreto_guarda<R: Runtime>(app: AppHandle<R>, clave: String, valor: String) -> Result<(), String> {
    clave_vale(&clave)?;
    if valor.len() > 8192 {
        return Err("valor".into());
    }
    cambia_de_sesion(&app, &clave);
    en_android(app, "secretoGuarda", json!({ "clave": clave, "valor": valor })).await.map(drop)
}

#[tauri::command]
async fn secreto_borra<R: Runtime>(app: AppHandle<R>, clave: String) -> Result<(), String> {
    clave_vale(&clave)?;
    cambia_de_sesion(&app, &clave);
    en_android(app, "secretoBorra", json!({ "clave": clave })).await.map(drop)
}

/// Con esta clave guardan las pantallas la sesión (`apps/web/src/fuentes/real/sesion.ts`).
const SESION: &str = "electsun.sesion";

fn cajon<R: Runtime>(app: &AppHandle<R>) -> Result<Cajon, tauri::Error> {
    Ok(Cajon::en(app.path().app_cache_dir()?.join("archivos")))
}

/// Entra o sale alguien: lo bajado era de la cuenta anterior.
fn cambia_de_sesion<R: Runtime>(app: &AppHandle<R>, clave: &str) {
    if clave == SESION
        && let Ok(c) = cajon(app)
    {
        c.vacia();
    }
}

fn sesion<R: Runtime>(e: &Electsun<R>) -> Option<String> {
    let r = android(e, "secretoLee", json!({ "clave": SESION })).ok()?;
    r.get("valor").and_then(Value::as_str).filter(|v| !v.is_empty()).map(str::to_owned)
}

/// Se lo pasa a Android para que lo lea otra app, y deja dicho que se borre.
fn entrega<R: Runtime>(app: &AppHandle<R>, e: &Electsun<R>, archivo: &std::path::Path, tipo: &str, para: &str) -> Result<(), String> {
    let r = android(e, "entregaArchivo", json!({ "ruta": archivo, "tipo": tipo, "para": para }));
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(DURA);
        if let Ok(c) = cajon(&app) {
            c.purga(DURA);
        }
    });
    match r {
        Ok(v) => v.get("fallo").and_then(Value::as_str).map_or(Ok(()), |f| Err(f.to_owned())),
        Err(f) => {
            registra!("entregar un archivo: {f}");
            Err("otro".into())
        }
    }
}

/// Baja un documento de nuestro servidor con la sesión guardada y lo abre o lo comparte. Las pantallas solo dan su ruta.
#[tauri::command]
async fn archivo_abre<R: Runtime>(app: AppHandle<R>, ruta: String, para: String) -> Result<(), String> {
    if para != "abrir" && para != "compartir" {
        return Err("pedido".into());
    }
    aparte(move || {
        let e = app.state::<Electsun<R>>();
        let de = sesion(&e).ok_or("sesion")?;
        let c = cajon(&app).map_err(|_| "disco")?;
        c.purga(DURA);
        let (archivo, tipo) = c.baja(e.servidor, &ruta, &de, !e.depurando).map_err(|f| f.codigo())?;
        // Si mientras bajaba cambió la cuenta, ya no se le enseña a nadie.
        if sesion(&e).as_deref() != Some(de.as_str()) {
            c.quita(&archivo);
            return Err("sesion".into());
        }
        entrega(&app, &e, &archivo, tipo, &para)
    })
    .await
}

/// Lo hecho en las pantallas (un CSV, una imagen), a la hoja de compartir.
#[tauri::command]
async fn archivo_comparte<R: Runtime>(app: AppHandle<R>, nombre: String, tipo: String, datos: String) -> Result<(), String> {
    // En base64 cada tres bytes son cuatro letras.
    if datos.len() > MAX_COMPARTIR / 3 * 4 + 4 {
        return Err("grande".into());
    }
    aparte(move || {
        let e = app.state::<Electsun<R>>();
        let c = cajon(&app).map_err(|_| "disco")?;
        c.purga(DURA);
        let datos = STANDARD.decode(datos.as_bytes()).map_err(|_| "pedido")?;
        let archivo = c.guarda(&nombre, &tipo, &datos).map_err(|f| f.codigo())?;
        entrega(&app, &e, &archivo, &tipo, "compartir")
    })
    .await
}

/// El APK publicado, si es más nuevo que el puesto. Sin la característica `propia`, nunca hay.
#[cfg(feature = "propia")]
fn apk_nuevo<R: Runtime>(
    e: &Electsun<R>,
) -> Result<Option<(electsun_nucleo::actualiza::Hallazgo<electsun_nucleo::manifiesto::Apk>, electsun_nucleo::manifiesto::Archivo)>, String> {
    let puesto = android(e, "info", json!({}))?.get("versionCode").and_then(Value::as_u64).ok_or("sin versionCode")?;
    let arquitectura = match std::env::consts::ARCH {
        "aarch64" => "arm64-v8a",
        "x86_64" => "x86_64",
        "arm" => "armeabi-v7a",
        otra => otra,
    };
    match e.actualizador.mira_apk(puesto, &[arquitectura.to_owned()]) {
        Ok(h) => Ok(h),
        // Sin APK publicado en este canal no hay nada que decir.
        Err(electsun_nucleo::Fallo::Red(_)) => Ok(None),
        Err(f) => Err(f.codigo().into()),
    }
}

/// `{ pantallas, apk, fallo }`: lo que hay nuevo. Las pantallas se bajan aquí mismo.
#[tauri::command]
async fn actualiza_mira<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    aparte(move || {
        let e = app.state::<Electsun<R>>();
        let _uno = e.tanda.lock().unwrap_or_else(PoisonError::into_inner);
        let fallo = baja_pantallas(&e).err().map(|f| f.codigo());
        let pantallas = e.actualizador.almacen().pendiente().map(|p| json!({ "numero": p.numero, "version": p.version }));
        #[cfg(feature = "propia")]
        let (apk, fallo) = match apk_nuevo(&e) {
            Ok(h) => (h.map(|(h, a)| json!({ "version": h.manifiesto.version, "bytes": a.bytes })), fallo.map(str::to_owned)),
            Err(f) => (None, Some(f)),
        };
        #[cfg(not(feature = "propia"))]
        let apk: Option<Value> = None;
        Ok(json!({ "pantallas": pantallas, "apk": apk, "fallo": fallo }))
    })
    .await
}

/// Pone lo nuevo ahora. El APK primero: trae sus pantallas. `{ que: 'apk' | 'pantallas' | 'nada' }`.
#[tauri::command]
async fn actualiza_instala<R: Runtime>(app: AppHandle<R>) -> Result<Value, String> {
    let ventana = app.clone();
    let r = aparte(move || {
        let e = app.state::<Electsun<R>>();
        let _uno = e.tanda.lock().unwrap_or_else(PoisonError::into_inner);
        #[cfg(feature = "propia")]
        if let Some((h, a)) = apk_nuevo(&e)? {
            let carpeta = app.path().app_data_dir().map_err(|f| f.to_string())?.join("apk");
            let ruta = e.actualizador.trae_apk(&h, &a, carpeta).map_err(|f| f.codigo().to_owned())?;
            android(&e, "instalaApk", json!({ "ruta": ruta }))?;
            return Ok(json!({ "que": "apk" }));
        }
        if e.actualizador.almacen().pendiente().is_some() {
            e.sirviendo.pon(e.actualizador.arranca());
            return Ok(json!({ "que": "pantallas" }));
        }
        Ok(json!({ "que": "nada" }))
    })
    .await?;
    if r["que"] == "pantallas"
        && let Some(w) = ventana.get_webview_window("main")
    {
        // Desde el principio, con las pantallas nuevas.
        w.eval("location.replace('/')").map_err(|e| e.to_string())?;
    }
    Ok(r)
}
