import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "net.electsun.plugin"
    compileSdk = 36

    defaultConfig {
        minSdk = 29
        consumerProguardFiles("consumer-rules.pro")
        // Firebase sin `google-services.json`: el repositorio es público. Sin las cuatro variables, la app va sin Firebase.
        for (nombre in listOf("FIREBASE_PROYECTO", "FIREBASE_APP", "FIREBASE_CLAVE", "FIREBASE_REMITENTE")) {
            val valor = providers.environmentVariable(nombre).orNull?.trim().orEmpty()
            // Va escrito dentro de un archivo de código: solo lo que puede llevar uno de estos valores.
            require(valor.all { it.isLetterOrDigit() || it in "-_:." }) { "$nombre lleva letras que no tocan" }
            buildConfigField("String", nombre, "\"$valor\"")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.11.0")
    // Subir lo pendiente con la app cerrada. AndroidX, Apache-2.0; no usa los servicios de Google Play.
    implementation("androidx.work:work-runtime:2.11.2")
    implementation("androidx.webkit:webkit:1.14.0")
    // Despertar la app con un aviso. Apache-2.0; por debajo usa los servicios de Google Play. Sin Analytics.
    implementation("com.google.firebase:firebase-messaging:26.0.3")
    // Contestar a nuestro reloj (capa de datos de Wear OS). Es de los servicios de Google Play (licencia del SDK de Android).
    implementation("com.google.android.gms:play-services-wearable:20.0.1")
    implementation(project(":tauri-android"))
}
