//! Lo que llama `Paginas.kt` sin que la app esté abierta: Tauri no ha arrancado y no hace falta.

use std::{
    collections::HashMap,
    path::Path,
    sync::{
        Arc, Mutex, PoisonError,
        atomic::{AtomicI64, Ordering},
    },
};

use jni::{
    JNIEnv,
    objects::{JByteArray, JClass, JString},
    sys::{jboolean, jbyteArray, jlong, jstring},
};
use tauri_plugin_electsun::{Paginas, avisos, reloj};

type Abiertas = HashMap<i64, Arc<Paginas<tauri::Wry>>>;
/// Por número y no por puntero: el WebView puede pedir un archivo justo cuando se está cerrando.
static ABIERTAS: Mutex<Option<Abiertas>> = Mutex::new(None);
static SIGUE: AtomicI64 = AtomicI64::new(1);

fn con<T>(f: impl FnOnce(&mut Abiertas) -> T) -> T {
    f(ABIERTAS.lock().unwrap_or_else(PoisonError::into_inner).get_or_insert_default())
}

fn texto(env: &mut JNIEnv, t: &JString) -> Option<String> {
    env.get_string(t).ok().map(Into::into)
}

/// Cero: las pantallas confirmadas no saben hacerlo.
#[unsafe(no_mangle)]
pub extern "system" fn Java_net_electsun_plugin_Paginas_abre(mut env: JNIEnv, _: JClass, datos: JString) -> jlong {
    let Some(datos) = texto(&mut env, &datos) else { return 0 };
    let Some(p) = Paginas::abre(&mut crate::contexto(), &crate::ajustes(), Path::new(&datos)) else { return 0 };
    let n = SIGUE.fetch_add(1, Ordering::Relaxed);
    con(|a| a.insert(n, Arc::new(p)));
    n
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_net_electsun_plugin_Paginas_lee(mut env: JNIEnv, _: JClass, cual: jlong, ruta: JString) -> jbyteArray {
    let de = con(|a| a.get(&cual).cloned());
    let b = texto(&mut env, &ruta).and_then(|r| de?.lee(&r));
    b.and_then(|b| env.byte_array_from_slice(&b).ok()).map_or(std::ptr::null_mut(), |a| a.into_raw())
}

/// La dirección de la API en la primera línea y la política de la página en la segunda.
#[unsafe(no_mangle)]
pub extern "system" fn Java_net_electsun_plugin_Paginas_reglas(env: JNIEnv, _: JClass, cual: jlong) -> jstring {
    let r = con(|a| a.get(&cual).cloned()).map(|p| format!("{}\n{}", p.servidor(), p.politica())).unwrap_or_default();
    env.new_string(r).map_or(std::ptr::null_mut(), |s| s.into_raw())
}

#[unsafe(no_mangle)]
pub extern "system" fn Java_net_electsun_plugin_Paginas_suelta(_: JNIEnv, _: JClass, cual: jlong) {
    con(|a| a.remove(&cual));
}

/// Los avisos (`Avisos.kt`): una orden con sus datos en JSON, y la respuesta en JSON (`nucleo::avisos`). No registra nada.
#[unsafe(no_mangle)]
pub extern "system" fn Java_net_electsun_plugin_Nucleo_avisos(mut env: JNIEnv, _: JClass, orden: JString, datos: JString) -> jstring {
    let (Some(orden), Some(datos)) = (texto(&mut env, &orden), texto(&mut env, &datos)) else { return std::ptr::null_mut() };
    let a = crate::ajustes();
    let r = avisos::orden(avisos::Servidor { direccion: a.servidor, solo_https: !a.depurando }, &orden, &datos);
    env.new_string(r).map_or(std::ptr::null_mut(), |s| s.into_raw())
}

/// Lo que pide el reloj (`Reloj.kt`, `nucleo::reloj`): entra el pedido y sale el sobre comprimido. No registra nada.
#[unsafe(no_mangle)]
pub extern "system" fn Java_net_electsun_plugin_Nucleo_reloj(mut env: JNIEnv, _: JClass, pedido: JByteArray, sesion: JString) -> jbyteArray {
    let Ok(pedido) = env.convert_byte_array(pedido) else { return std::ptr::null_mut() };
    // Nula: en la app no hay nadie dentro.
    let sesion = if sesion.is_null() { None } else { Some(texto(&mut env, &sesion).unwrap_or_default()) };
    let a = crate::ajustes();
    let r = reloj::contesta(avisos::Servidor { direccion: a.servidor, solo_https: !a.depurando }, sesion.as_deref(), &pedido);
    env.byte_array_from_slice(&r).map_or(std::ptr::null_mut(), |a| a.into_raw())
}

/// El reloj pide entrar con su propia sesión (`nucleo::reloj::vincula`): el pedido lleva su código. `anterior` nulo: es la primera
/// vez. No registra nada.
#[unsafe(no_mangle)]
pub extern "system" fn Java_net_electsun_plugin_Nucleo_relojVincula(
    mut env: JNIEnv,
    _: JClass,
    pedido: JByteArray,
    sesion: JString,
    anterior: JString,
    misma: jboolean,
) -> jbyteArray {
    let Ok(pedido) = env.convert_byte_array(pedido) else { return std::ptr::null_mut() };
    let sesion = if sesion.is_null() { None } else { Some(texto(&mut env, &sesion).unwrap_or_default()) };
    let a = crate::ajustes();
    let anterior = if anterior.is_null() { None } else { texto(&mut env, &anterior) };
    let s = avisos::Servidor { direccion: a.servidor, solo_https: !a.depurando };
    let r = reloj::vincula(s, sesion.as_deref(), &pedido, anterior.as_deref().map(|id| (id, misma != 0)));
    env.byte_array_from_slice(&r).map_or(std::ptr::null_mut(), |a| a.into_raw())
}

/// El sobre para un reloj que quitaron en Ajustes.
#[unsafe(no_mangle)]
pub extern "system" fn Java_net_electsun_plugin_Nucleo_relojQuitado(env: JNIEnv, _: JClass) -> jbyteArray {
    env.byte_array_from_slice(&reloj::quitado()).map_or(std::ptr::null_mut(), |a| a.into_raw())
}

/// Quién está dentro, para dejárselo dicho al reloj. Vacío: lo que ya tiene sigue valiendo.
#[unsafe(no_mangle)]
pub extern "system" fn Java_net_electsun_plugin_Nucleo_relojSesion(mut env: JNIEnv, _: JClass, carpeta: JString, sesion: JString) -> jstring {
    let Some(carpeta) = texto(&mut env, &carpeta) else { return std::ptr::null_mut() };
    let sesion = if sesion.is_null() { None } else { texto(&mut env, &sesion) };
    let a = crate::ajustes();
    let r = reloj::sesion(avisos::Servidor { direccion: a.servidor, solo_https: !a.depurando }, Path::new(&carpeta), sesion.as_deref());
    env.new_string(r.unwrap_or_default()).map_or(std::ptr::null_mut(), |s| s.into_raw())
}
